// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The editor's gestures: what a connection made or removed, a node dragged or picked, and a
// pan or zoom do. Each is a rete pipe, installed once.

import * as l10n from "@vscode/l10n";
import { battleKeyOfNode } from "../../../storyBattles";
import { readOnlyMessage } from "../dependencyEdit";
import { portalPickAction } from "../simModel";
import { sendCommand } from "./commands";
import { type EditorCore } from "./core";
import { type LodWindow } from "./lodWindow";
import { type Model } from "./model";
import { StoryConnection, overviewToken } from "./node";
import { type NodeOps } from "./nodeOps";
import { REWARD_OUTPUT } from "./rewardWiring";

export function installPipes(
    core: EditorCore,
    nodeOps: NodeOps,
    model: Model,
    lodWindow: LodWindow,
): void {
    const { area, bus, editor, graphModel, pendingJunctionPositions, session } =
        core;
    const { junctionOwner, removeNodeWithConnections, stagingSources } =
        nodeOps;
    const { saveAllPositions } = model;
    const { scheduleReconcile } = lodWindow;

    // Edge gestures. Creating: event→event becomes a new OR-line prereq, event→AND-junction joins
    // that AND-line, event→staging-junction (a local-only AND/OR node the user dropped from the
    // palette) just wires up locally with no server command yet, staging-junction→event is the
    // commit gesture (AND: every accumulated source becomes one new AND-line via addPrereqGroup;
    // OR: one new prereq line per source via addPrereqAlternatives - atomically either way, then
    // the staging node is discarded and the real server-synthesized junction arrives with the
    // next graph push). Every case except the two
    // local-only staging ones blocks local materialisation - the real edge arrives with the
    // server's re-render. Removing (the connection plugin lets you pick an existing connection off
    // a socket): prereq edges become removePrereq commands; a wire into a still-unattached staging
    // node is removed locally with no server round trip (nothing was ever sent for it); anything
    // else (control/flag/tactical edges are derived data, junction plumbing is structural) is not
    // removable - the local removal is allowed to play out and a re-fetch restores it.
    editor.addPipe((context) => {
        if (context.type === "connectioncreate" && !core.applyingServerGraph) {
            if (session.mode !== "edit") {
                return undefined;
            }
            // The reward's dot carries the edges the reward's parameters make, never a requirement:
            // its wire writes the parameter (rewardWiring) and never becomes a connection here.
            if (context.data.sourceOutput === REWARD_OUTPUT) {
                return undefined;
            }
            const source = editor.getNode(context.data.source);
            const target = editor.getNode(context.data.target);
            if (
                source?.dto.kind === "Event" &&
                (target?.dto.kind === "StagingAnd" ||
                    target?.dto.kind === "StagingOr")
            ) {
                return context; // local bookkeeping only - nothing to send yet
            }
            if (
                (source?.dto.kind === "StagingAnd" ||
                    source?.dto.kind === "StagingOr") &&
                target?.dto.kind === "Event" &&
                target.dto.threadUri
            ) {
                const tokens = stagingSources(source.id);
                if (tokens.length) {
                    sendCommand(session, {
                        // AND: all tokens on one new prereq line; OR: one new line per token.
                        kind:
                            source.dto.kind === "StagingAnd"
                                ? "addPrereqGroup"
                                : "addPrereqAlternatives",
                        threadUri: target.dto.threadUri,
                        eventName: target.dto.label,
                        tokens,
                    });
                    // The server-synthesized junction should appear where the staging node stood.
                    const position = area.nodeViews.get(source.id)?.position;
                    if (position) {
                        pendingJunctionPositions.set(target.id, {
                            kind:
                                source.dto.kind === "StagingAnd"
                                    ? "AndJunction"
                                    : "OrJunction",
                            x: position.x,
                            y: position.y,
                        });
                    }
                    // consumed - the real junction arrives via push
                    void removeNodeWithConnections(source.id);
                }
                return undefined;
            }
            if (
                source?.dto.kind === "Event" &&
                target?.dto.kind === "Event" &&
                target.dto.threadUri
            ) {
                sendCommand(session, {
                    kind: "addPrereq",
                    threadUri: target.dto.threadUri,
                    eventName: target.dto.label,
                    token: source.dto.label,
                });
            } else if (
                source?.dto.kind === "Event" &&
                target?.dto.kind === "AndJunction"
            ) {
                const junction = junctionOwner(target);
                if (junction) {
                    sendCommand(session, {
                        kind: "addPrereq",
                        threadUri: junction.owner.dto.threadUri,
                        eventName: junction.owner.dto.label,
                        groupIndex: junction.groupIndex,
                        token: source.dto.label,
                    });
                }
            }
            return undefined; // never materialise gesture connections locally
        }
        if (context.type === "connectionremove" && !core.applyingServerGraph) {
            if (session.mode !== "edit") {
                return undefined;
            } // freeze: block the local removal too
            const removed = context.data as StoryConnection;
            // A reward's edge is its parameter: it changes on the card, never by pulling it off.
            if (removed.sourceOutput === REWARD_OUTPUT) {
                bus.emit(
                    "status",
                    l10n.t(
                        "A reward edge changes through the reward's parameter",
                    ),
                );
                return undefined;
            }
            const source = editor.getNode(removed.source);
            const target = editor.getNode(removed.target);
            if (
                target?.dto.kind === "StagingAnd" ||
                target?.dto.kind === "StagingOr"
            ) {
                return context; // discarding one accumulated source - nothing was ever sent for it
            }
            // The prereq lives in the TARGET's file (or, through a junction, in its owner's), so
            // that is the thread this gesture would write. When a referenced project owns it, the
            // removal is blocked here rather than in sendCommand - a local removal that plays out
            // would take the edge off the canvas until the next refresh put it back.
            const writeTarget =
                target?.dto.kind === "AndJunction"
                    ? junctionOwner(target)?.owner
                    : target;
            const blockedBy = session.threadReadOnlyOwner(
                writeTarget?.dto.threadUri,
            );
            if (blockedBy) {
                bus.emit("status", readOnlyMessage(blockedBy));
                return undefined;
            }
            const isPrereq = (removed.kind ?? "Prereq") === "Prereq";
            if (
                isPrereq &&
                source?.dto.kind === "Event" &&
                target?.dto.kind === "Event" &&
                target.dto.threadUri
            ) {
                sendCommand(session, {
                    kind: "removePrereq",
                    threadUri: target.dto.threadUri,
                    eventName: target.dto.label,
                    token: source.dto.label,
                });
            } else if (
                isPrereq &&
                source?.dto.kind === "Event" &&
                target?.dto.kind === "AndJunction"
            ) {
                const junction = junctionOwner(target);
                if (junction) {
                    sendCommand(session, {
                        kind: "removePrereq",
                        threadUri: junction.owner.dto.threadUri,
                        eventName: junction.owner.dto.label,
                        groupIndex: junction.groupIndex,
                        token: source.dto.label,
                    });
                } else {
                    bus.emit("graphDesynced");
                }
            } else {
                bus.emit("graphDesynced");
            }
            return context; // allow the local removal; the server round-trip reconciles
        }
        return context;
    });

    area.addPipe((context) => {
        if (
            context.type === "nodetranslate" &&
            session.mode !== "edit" &&
            !core.applyingServerGraph
        ) {
            return undefined; // freeze user-driven dragging outside Edit mode; auto-layout and
            // stored-position restores (during setGraph) still go through
        }
        if (context.type === "nodedragged" && session.mode === "edit") {
            saveAllPositions();
        }
        // In Simulation a pick opens the event's detail beside the dock - or, on a battle's
        // portal, the battle's own decision: fight, auto-resolve, won or lost live there.
        if (context.type === "nodepicked" && session.mode === "simulate") {
            bus.emit("simNodePicked", (context.data as { id: string }).id);
        }
        // In View a portal is a doorway: picking it goes through. Not in Edit, where a pick is the
        // start of a drag and opening another panel under the pointer would steal the gesture.
        if (
            context.type === "nodepicked" &&
            portalPickAction(session.mode) === "open"
        ) {
            const dto = editor.getNode(
                (context.data as { id: string }).id,
            )?.dto;
            const battleKey = dto ? battleKeyOfNode(dto.id) : undefined;
            if (dto?.kind === "TacticalPlot" && battleKey) {
                bus.emit("openBattleRequested", battleKey, dto.label, false);
            } else if (dto?.kind === "GalacticPortal" && dto.portalTarget) {
                bus.emit("revealGalacticRequested", dto.portalTarget);
            }
        }
        // Keep the dock minimap in sync with pan/zoom and node moves (rAF-throttled).
        if (
            context.type === "translated" ||
            context.type === "zoomed" ||
            context.type === "nodetranslated"
        ) {
            session.areaChanged.schedule();
        }
        // Zoom always reconciles - crossing K_DETAIL swaps between the overview and real nodes for
        // every graph, however small. Panning only matters when windowed, where it changes which
        // screenful is mounted; an unwindowed graph already has everything mounted.
        if (
            context.type === "zoomed" ||
            (context.type === "translated" && core.windowed)
        ) {
            scheduleReconcile();
        }
        // Swimlane bounds only depend on where the nodes are, not on the viewport.
        if (context.type === "nodetranslated") {
            // Keep the model's position for this node current (drags, and build-time translates).
            const id = (context.data as { id: string }).id;
            const node = editor.getNode(id);
            const view = area.nodeViews.get(id);
            if (node && view) {
                graphModel.set(id, {
                    dto: node.dto,
                    w: node.width,
                    h: node.height,
                    x: view.position.x,
                    y: view.position.y,
                    colorToken: overviewToken(
                        session,
                        node.dto,
                        node.branchGlow,
                    ),
                });
            }
            session.geometryChanged.schedule();
        }
        return context;
    });
}

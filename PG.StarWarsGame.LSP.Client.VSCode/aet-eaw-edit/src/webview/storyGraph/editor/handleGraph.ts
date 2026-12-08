// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The handle's part that applies and edits the graph itself.

import * as l10n from "@vscode/l10n";
import { AreaExtensions } from "rete-area-plugin";
import {
    StoryGraphEdgeDto,
    StoryGraphNodeDto,
    StoryLayoutEntryDto,
} from "../../../protocol";
import { ARRANGE_OPTIONS } from "../arrangeOptions";
import { battleOrderEdges } from "../battleOrder";
import { readOnlyThreadIndex } from "../dependencyEdit";
import { newEventLayoutKey } from "../layoutReuse";
import { needsFullMountForLayout } from "../lodPolicy";
import { battleOrderConnections } from "../modelArrange";
import { type Branches } from "./branches";
import { type Build } from "./build";
import { type EditorCore } from "./core";
import { type EditorHandle } from "./handle";
import { type LodWindow } from "./lodWindow";
import { type Model } from "./model";
import { StoryNode, overviewToken } from "./node";
import { type NodeOps } from "./nodeOps";

export function graphHandle(
    core: EditorCore,
    branches: Branches,
    nodeOps: NodeOps,
    model: Model,
    lodWindow: LodWindow,
    build: Build,
): Pick<
    EditorHandle,
    | "setGraph"
    | "autoArrange"
    | "presetPosition"
    | "carryPosition"
    | "getEventNode"
    | "nearestEventThread"
    | "eventLabels"
    | "createStagingJunction"
    | "discardStagingJunction"
    | "refreshMode"
    | "refreshNode"
    | "patchEventNode"
    | "repaintNodes"
    | "repaintAllNodes"
    | "repaintBranchColours"
    | "destroy"
> {
    const {
        area,
        arrange,
        editor,
        graphModel,
        mountedConnKeys,
        mountedIds,
        pendingDropPositions,
        session,
        staticLifecycles,
    } = core;
    const { branchIndex, branchOfNodeId } = branches;
    const { remeasure, removeNodeWithConnections } = nodeOps;
    const { rebuildModel, saveAllPositions } = model;
    const { fitModel, mountAllFromModel, reconcileWindow, unmountNodes } =
        lodWindow;
    const { buildFull, patch, windowedUpdate } = build;

    // Serializes setGraph calls: buildFull/patch mutate shared rete state step by step across many
    // awaits, so two overlapping calls (e.g. a rapid pair of server pushes) interleave their
    // mutations and corrupt the model - nodes misjudged as new, connections dropped, etc.
    let graphQueue: Promise<unknown> = Promise.resolve();

    /** Numbers `local:and:N` staging-junction ids - unique for this session, never sent to the server. */
    let stagingCounter = 0;

    return {
        setGraph(
            nodes: StoryGraphNodeDto[],
            edges: StoryGraphEdgeDto[],
            layout: StoryLayoutEntryDto[],
            full: boolean,
        ): Promise<void> {
            const run = async (): Promise<void> => {
                staticLifecycles.clear();
                for (const dto of nodes) {
                    staticLifecycles.set(dto.id, dto.lifecycle);
                }
                session.setReadOnlyThreads(readOnlyThreadIndex(nodes));
                core.applyingServerGraph = true;
                try {
                    // patch() reconciles the FULL server graph against the mounted nodes - it assumes
                    // everything is mounted, so it must never run while windowed. A windowed update
                    // rebuilds the model and reconciles the visible window instead (no refit).
                    if (full || editor.getNodes().length === 0) {
                        await buildFull(nodes, edges, layout);
                    } else if (core.windowed) {
                        await windowedUpdate(nodes, edges, layout);
                    } else {
                        await patch(nodes, edges, layout);
                    }
                } finally {
                    core.applyingServerGraph = false;
                    // Node *removals* emit no 'nodetranslated', so the pipe alone would leave a
                    // lane for a thread whose last event just vanished.
                    session.geometryChanged.schedule();
                }
            };
            // Chain onto the queue regardless of whether the previous run succeeded or threw, so
            // one failed application doesn't wedge every graph update after it.
            const result = graphQueue.then(run, run);
            graphQueue = result.catch(() => undefined);
            return result;
        },
        autoArrange(): Promise<void> {
            const run = async (): Promise<void> => {
                // nodetranslate is frozen outside Edit mode for USER gestures - the arrange
                // plugin's translations must pass, same as during setGraph.
                core.applyingServerGraph = true;
                const wasWindowed = core.windowed;
                // Keyed on the MOUNTED set, never on `windowed` - see needsFullMountForLayout.
                // Zooming out past K_DETAIL unmounts every graph, small ones included, so this was
                // also true of an unwindowed graph showing the overview: elk arranged an empty
                // editor, rebuildModel read that same empty editor, and the model - which is what
                // the overview, the minimap and the lanes all draw - was cleared. The graph
                // vanished until the next full rebuild put it back.
                const needsMount = needsFullMountForLayout(
                    mountedIds.size,
                    graphModel.size,
                );
                try {
                    if (wasWindowed) {
                        // A windowed mount deliberately carries NO rete connections - the LOD canvas
                        // draws the edges instead - and elk lays out a graph, not a bag of boxes.
                        // Dropping the window first is what makes the re-mount add them: mountNodes
                        // skips ids it already holds, so a window that happened to cover the whole
                        // graph would otherwise re-enter with nothing fresh, and elk would flow
                        // sixty unconnected nodes into a grid and persist that as the layout.
                        await unmountNodes([...mountedIds]);
                        mountedConnKeys.clear();
                        core.windowed = false;
                        await mountAllFromModel();
                    } else if (needsMount) {
                        // elk lays out MOUNTED nodes + their connections, so mount the whole graph
                        // first (windowed is already false here, so mountNodes adds them).
                        await mountAllFromModel();
                    }
                    // Everything is mounted here, so the editor's connections are the whole
                    // graph. The order of play rides along as connections nothing draws: the
                    // plugin lays out what it is handed, not what the editor holds.
                    const connections = editor.getConnections();
                    const order = battleOrderConnections(
                        battleOrderEdges(
                            [...graphModel.values()].map((m) => m.dto),
                            connections.map((c) => ({
                                fromId: c.source,
                                toId: c.target,
                            })),
                        ),
                    );
                    await arrange.layout({
                        options: ARRANGE_OPTIONS,
                        connections: [
                            ...connections,
                            ...(order as unknown as typeof connections),
                        ],
                    });
                    rebuildModel(); // capture the recomputed layout into the model
                    saveAllPositions(); // ...and persist it (replaces the saved one)
                } finally {
                    core.applyingServerGraph = false;
                }
                if (wasWindowed) {
                    // Back to windowed: drop the full mount and re-window to the re-fit viewport.
                    core.windowed = true;
                    await unmountNodes([...mountedIds]);
                    mountedConnKeys.clear();
                    await fitModel();
                    await reconcileWindow();
                } else {
                    await AreaExtensions.zoomAt(area, editor.getNodes());
                    // A graph mounted only for the layout is still carrying whatever the zoom says
                    // it should not: settle it here rather than waiting on the 'zoomed' pipe, so
                    // the overview and the mounted nodes are never both up when this returns.
                    if (needsMount) {
                        await reconcileWindow();
                    }
                }
            };
            // Same serialization as setGraph - arranging mid-patch would interleave mutations.
            const result = graphQueue.then(run, run);
            graphQueue = result.catch(() => undefined);
            return result;
        },
        // Both of these RESERVE a position for a node that does not exist yet, and patch() consumes
        // it by nodeLayoutKey. They keyed on the thread's BASE NAME while that key moved onto the
        // full threadUri, so nothing ever matched: every reservation was dropped and the node
        // landed wherever placeNewNode guessed. Nothing failed loudly, because the fallback is a
        // perfectly good position - just not the one asked for. Same function on both sides now.
        presetPosition(
            threadUri: string,
            eventName: string,
            position: { x: number; y: number },
        ): void {
            pendingDropPositions.set(
                newEventLayoutKey(threadUri, eventName),
                position,
            );
        },
        carryPosition(
            oldNodeId: string,
            threadUri: string | null | undefined,
            newName: string,
        ): void {
            const view = area.nodeViews.get(oldNodeId);
            if (!view) {
                return;
            }
            pendingDropPositions.set(newEventLayoutKey(threadUri, newName), {
                x: view.position.x,
                y: view.position.y,
            });
        },
        getEventNode(nodeId: string): {
            threadUri: string | null;
            eventName: string;
            eventType: string | null;
            rewardType: string | null;
        } | null {
            const node = editor.getNode(nodeId);
            if (!node || node.dto.kind !== "Event") {
                return null;
            }
            return {
                threadUri: node.dto.threadUri ?? null,
                eventName: node.dto.label,
                eventType: node.dto.eventType ?? null,
                rewardType: node.dto.rewardType ?? null,
            };
        },
        nearestEventThread(
            position: { x: number; y: number },
            threads: string[],
        ): string | null {
            let best: string | null = null;
            let bestDist = Infinity;
            for (const node of editor.getNodes()) {
                if (node.dto.kind !== "Event" || !node.dto.threadUri) {
                    continue;
                }
                const view = area.nodeViews.get(node.id);
                if (!view) {
                    continue;
                }
                const dx = view.position.x + node.width / 2 - position.x;
                const dy = view.position.y + node.height / 2 - position.y;
                const dist = dx * dx + dy * dy;
                if (dist < bestDist) {
                    bestDist = dist;
                    best = node.dto.threadUri;
                }
            }
            return best ?? threads[0] ?? null;
        },
        eventLabels(): string[] {
            return editor
                .getNodes()
                .filter((n) => n.dto.kind === "Event")
                .map((n) => n.dto.label);
        },
        createStagingJunction(
            position: { x: number; y: number },
            kind: "and" | "or",
        ): void {
            stagingCounter += 1;
            const dto: StoryGraphNodeDto = {
                id: `local:${kind}:${stagingCounter}`,
                kind: kind === "and" ? "StagingAnd" : "StagingOr",
                label: kind === "and" ? l10n.t("AND") : l10n.t("OR"),
                threadUri: null,
                line: null,
                eventType: null,
                rewardType: null,
                branch: null,
                lifecycle: null,
                reachable: true,
            };
            const node = new StoryNode(session, dto, true, true);
            void editor
                .addNode(node)
                .then(() => area.translate(node.id, position));
        },
        discardStagingJunction(nodeId: string): void {
            void removeNodeWithConnections(nodeId);
        },
        refreshMode(): void {
            for (const node of editor.getNodes()) {
                if (node.dto.kind !== "Event") {
                    continue;
                }
                void remeasure(node); // recomputes height (readOnly changes row count)
            }
        },
        refreshNode(nodeId: string): void {
            const node = editor.getNode(nodeId);
            if (!node) {
                return;
            }
            void remeasure(node);
        },
        patchEventNode(
            nodeId: string,
            update: (dto: StoryGraphNodeDto) => StoryGraphNodeDto,
        ): void {
            const node = editor.getNode(nodeId);
            let newDto: StoryGraphNodeDto | undefined;
            if (node && node.dto.kind === "Event") {
                newDto = update(node.dto);
                node.applyDto(newDto);
                void remeasure(node);
            }
            // Mirror into the model so an unmounted (windowed) node keeps the staged edit + overview
            // colour, and re-mounts with it applied.
            const m = graphModel.get(nodeId);
            if (m && m.dto.kind === "Event") {
                m.dto = newDto ?? update(m.dto);
                m.colorToken = overviewToken(
                    session,
                    m.dto,
                    m.dto.branch ?? null,
                );
            }
        },
        repaintNodes(nodeIds: Iterable<string>): void {
            for (const id of nodeIds) {
                if (editor.getNode(id)) {
                    void area.update("node", id);
                }
            }
        },
        repaintAllNodes(): void {
            for (const node of editor.getNodes()) {
                void area.update("node", node.id);
            }
        },
        repaintBranchColours(): void {
            const branches = branchIndex(
                [...graphModel.values()].map((m) => m.dto),
            );
            for (const m of graphModel.values()) {
                m.colorToken = overviewToken(
                    session,
                    m.dto,
                    branchOfNodeId(m.dto.id, branches),
                );
            }
            for (const node of editor.getNodes()) {
                if (node.branchGlow) {
                    void area.update("node", node.id);
                }
            }
            for (const connection of editor.getConnections()) {
                if (connection.branch) {
                    void area.update("connection", connection.id);
                }
            }
            // The overview reads colorToken in its draw pass.
            session.areaChanged.schedule();
        },
        destroy(): void {
            area.destroy();
        },
    };
}

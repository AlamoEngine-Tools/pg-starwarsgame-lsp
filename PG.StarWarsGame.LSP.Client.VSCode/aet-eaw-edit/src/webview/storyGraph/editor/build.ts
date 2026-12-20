// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Putting a server graph on the canvas: a full build, an update of a windowed graph, and a
// patch that keeps the nodes that stay.

import {
    StoryGraphEdgeDto,
    StoryGraphNodeDto,
    StoryLayoutEntryDto,
} from "../../../protocol";
import { battleOrderEdges } from "../battleOrder";
import { layoutEntryKey, nodeLayoutKey } from "../layoutReuse";
import { shouldWindow } from "../lodPolicy";
import { arrangePositions } from "../modelArrange";
import { rewardLinkedIds } from "../rewardDot";
import { edgeMerges, mergingTargets, samePoints } from "../edgeRoute";
import { type Branches } from "./branches";
import { andJunctionId } from "./constants";
import { type EditorCore } from "./core";
import { type LodWindow } from "./lodWindow";
import { type Model } from "./model";
import {
    StoryConnection,
    StoryNode,
    overviewToken,
    sourceOutputOf,
} from "./node";
import { type NodeOps } from "./nodeOps";

export function createBuild(
    core: EditorCore,
    branches: Branches,
    nodeOps: NodeOps,
    model: Model,
    lodWindow: LodWindow,
) {
    const {
        area,
        editor,
        graphModel,
        mountedConnKeys,
        mountedIds,
        pendingDropPositions,
        pendingJunctionPositions,
        session,
    } = core;
    const { branchIndex, branchOfNodeId, edgeBranchFrom, stampBranchGlow } =
        branches;
    const { connectionKey, decorateFromSim, modelSizeFor, remeasure } = nodeOps;
    const {
        buildModelFromLayout,
        placeNewNode,
        rebuildModel,
        rebuildModelFromGraph,
        saveAllPositions,
    } = model;
    const { fitModel, reconcileWindow } = lodWindow;

    const windowedUpdate = async (
        nodes: StoryGraphNodeDto[],
        edges: StoryGraphEdgeDto[],
        layout: StoryLayoutEntryDto[],
    ): Promise<void> => {
        rebuildModelFromGraph(nodes, edges, layout);
        core.lastEdges = edges;
        await reconcileWindow(); // mounts/unmounts to the viewport; drops nodes no longer in the model
        session.reapplyStaged(); // keep optimistic Edit-mode edits, exactly as patch() does
        session.geometryChanged.schedule();
        session.areaChanged.schedule();
    };

    const buildFull = async (
        nodes: StoryGraphNodeDto[],
        edges: StoryGraphEdgeDto[],
        layout: StoryLayoutEntryDto[],
    ): Promise<void> => {
        await editor.clear();
        graphModel.clear();
        mountedIds.clear();
        mountedConnKeys.clear();
        pendingJunctionPositions.clear();
        core.lastEdges = edges;

        if (buildModelFromLayout(nodes, edges, layout)) {
            // Stored layout exists -> no elk. Fit it, then let cost decide whether to window and
            // zoom decide whether to draw the overview. A failed fit only means the viewport was
            // never measured; `reconcileWindow` reads the zoom itself, so nothing here depends on
            // a fabricated one.
            await fitModel();
            core.windowed = shouldWindow(graphModel.size);
            await reconcileWindow();
            if (!core.windowed && !core.lodActive) {
                rebuildModel();
            }
            session.geometryChanged.schedule();
            session.areaChanged.schedule();
            return;
        }

        // First-ever open (no stored layout): lay the whole campaign out ON THE MODEL, then persist so
        // every later open takes the fast path above.
        //
        // Nothing mounts to be measured. It used to: every node was added to the editor purely so elk
        // could read the DOM, and unmounted again straight after. Measured on the shipped Underworld
        // campaign (2860 nodes) that was about 18 s of a 28 s open (#131), and the sizes it produced
        // were thrown away - `modelSizeFor` recomputes them on every later open anyway.
        core.lodActive = false;
        const branches = branchIndex(nodes);
        const hasIn = new Set(edges.map((e) => e.toId));
        const hasOut = new Set(edges.map((e) => e.fromId));

        graphModel.clear();
        for (const dto of nodes) {
            const { w, h } = modelSizeFor(dto);
            graphModel.set(dto.id, {
                dto,
                x: 0,
                y: 0,
                w,
                h,
                colorToken: overviewToken(
                    session,
                    dto,
                    branchOfNodeId(dto.id, branches),
                ),
            });
        }

        // The sockets the mounted node would carry, so the elk graph is the one the plugin built when
        // it was handed real nodes.
        const positions = await arrangePositions(
            nodes.map((dto) => {
                const { w, h } = modelSizeFor(dto);
                return {
                    id: dto.id,
                    width: w,
                    height: h,
                    hasIn: hasIn.has(dto.id),
                    hasOut: hasOut.has(dto.id),
                };
            }),
            edges.map((edge, index) => ({
                id: `c${index}`,
                source: edge.fromId,
                target: edge.toId,
            })),
            // The battles' stand-ins in the order of play, whatever the flow alone would do.
            battleOrderEdges(nodes, edges),
        );

        for (const [id, at] of positions) {
            const m = graphModel.get(id);
            if (m) {
                m.x = at.x;
                m.y = at.y;
            }
        }

        saveAllPositions(); // persist so the next open takes the fast path
        await fitModel();

        // The same cost decision every later open makes.
        core.windowed = shouldWindow(graphModel.size);
        await reconcileWindow();
        session.geometryChanged.schedule();
        session.areaChanged.schedule();
    };

    /** Reconciles the live graph against the server's - no re-layout, viewport untouched. */
    const patch = async (
        nodes: StoryGraphNodeDto[],
        edges: StoryGraphEdgeDto[],
        layout: StoryLayoutEntryDto[],
    ): Promise<void> => {
        const incoming = new Map(nodes.map((d) => [d.id, d]));
        const branches = branchIndex(nodes);
        const hasIn = new Set(edges.map((e) => e.toId));
        const hasOut = new Set(edges.map((e) => e.fromId));
        const rewardLinked = rewardLinkedIds(edges, (id) => incoming.get(id));
        const merging = mergingTargets(edges, (id) => incoming.get(id));
        const incomingConnections = new Set(
            edges.map((e) => connectionKey(e.fromId, e.toId, e.kind)),
        );

        // Local-only staging junctions (dropped from the palette, not yet wired to a target event)
        // are never known to the server - reconciliation must leave them and their wires alone
        // rather than treating them as stale.
        const isLocal = (id: string): boolean => id.startsWith("local:");

        // 1. Stale connections go first (their endpoints may be about to disappear).
        for (const connection of [...editor.getConnections()]) {
            if (isLocal(connection.source) || isLocal(connection.target)) {
                continue;
            }
            if (
                !incomingConnections.has(
                    connectionKey(
                        connection.source,
                        connection.target,
                        connection.kind,
                    ),
                )
            ) {
                await editor.removeConnection(connection.id);
            }
        }

        // 2. Stale nodes.
        for (const node of [...editor.getNodes()]) {
            if (isLocal(node.id)) {
                continue;
            }
            if (!incoming.has(node.id)) {
                await editor.removeNode(node.id);
            }
        }

        // 3. Existing nodes update in place; nodes whose socket shape changed are rebuilt at
        //    their current position; genuinely new nodes appear beside a neighbour.
        const stored = new Map(layout.map((e) => [layoutEntryKey(e), e]));
        let placedPending = false;
        for (const dto of nodes) {
            const needsIn = hasIn.has(dto.id) || dto.kind === "Event";
            const needsOut = hasOut.has(dto.id) || dto.kind === "Event";
            const existing = editor.getNode(dto.id);
            if (existing) {
                if (
                    existing.hasInput("in") !== needsIn ||
                    existing.hasOutput("out") !== needsOut
                ) {
                    const position = area.nodeViews.get(dto.id)?.position;
                    await editor.removeNode(dto.id);
                    const rebuilt = new StoryNode(
                        session,
                        dto,
                        needsIn,
                        needsOut,
                    );
                    rebuilt.rewardLinked = rewardLinked.has(dto.id);
                    decorateFromSim(rebuilt);
                    await editor.addNode(rebuilt);
                    if (position) {
                        await area.translate(rebuilt.id, position);
                    }
                } else {
                    existing.rewardLinked = rewardLinked.has(dto.id);
                    await remeasure(existing, dto);
                }
            } else {
                const node = new StoryNode(session, dto, needsIn, needsOut);
                node.branchGlow = branchOfNodeId(dto.id, branches);
                node.rewardLinked = rewardLinked.has(dto.id);
                decorateFromSim(node);
                await editor.addNode(node);
                const key = nodeLayoutKey(dto);
                const pending =
                    dto.kind === "Event"
                        ? pendingDropPositions.get(key)
                        : undefined;
                if (pending) {
                    pendingDropPositions.delete(key);
                    placedPending = true;
                }
                // A junction born from a staging-node commit lands where the staging node stood.
                const owner =
                    dto.kind === "AndJunction"
                        ? andJunctionId.exec(dto.id)?.[1]
                        : dto.kind === "OrJunction" && dto.id.endsWith("#or")
                          ? dto.id.slice(0, -"#or".length)
                          : undefined;
                const pendingEntry = owner
                    ? pendingJunctionPositions.get(owner)
                    : undefined;
                const junctionPending =
                    pendingEntry?.kind === dto.kind
                        ? { x: pendingEntry.x, y: pendingEntry.y }
                        : undefined;
                if (junctionPending && owner) {
                    pendingJunctionPositions.delete(owner);
                }
                const entry = stored.get(key);
                await area.translate(
                    node.id,
                    pending ??
                        junctionPending ??
                        (entry
                            ? { x: entry.x, y: entry.y }
                            : placeNewNode(
                                  dto,
                                  edges.filter(
                                      (e) =>
                                          e.fromId === dto.id ||
                                          e.toId === dto.id,
                                  ),
                              )),
                );
            }
        }
        if (placedPending) {
            saveAllPositions();
        }

        // 4. New connections.
        const present = new Set(
            editor
                .getConnections()
                .map((c) => connectionKey(c.source, c.target, c.kind)),
        );
        for (const edge of edges) {
            if (present.has(connectionKey(edge.fromId, edge.toId, edge.kind))) {
                continue;
            }
            const source = editor.getNode(edge.fromId);
            const target = editor.getNode(edge.toId);
            if (source && target) {
                const connection = new StoryConnection(
                    source,
                    target,
                    edge.kind,
                    edgeBranchFrom(edge.fromId, edge.toId, edge.kind, branches),
                    sourceOutputOf(edge, source.dto),
                );
                connection.merges = edgeMerges(edge, merging);
                connection.waypoints =
                    session.waypoints.get(
                        connectionKey(edge.fromId, edge.toId, edge.kind),
                    ) ?? [];
                await editor.addConnection(connection);
            }
        }

        // An edge added or removed elsewhere can start or end a merge at a target already drawn,
        // and the graph message that brought this patch carried the stored corners anew.
        for (const connection of editor.getConnections()) {
            const merges = edgeMerges(
                { toId: connection.target, kind: connection.kind },
                merging,
            );
            const waypoints =
                session.waypoints.get(
                    connectionKey(
                        connection.source,
                        connection.target,
                        connection.kind,
                    ),
                ) ?? [];
            if (
                connection.merges !== merges ||
                !samePoints(connection.waypoints, waypoints)
            ) {
                connection.merges = merges;
                connection.waypoints = waypoints;
                await area.update("connection", connection.id);
            }
        }

        // Junctions inherit their owner event's branch; an event's branch may have just changed,
        // so re-stamp every junction glow (events already synced via applyDto).
        stampBranchGlow(branches);
        rebuildModel();
    };

    return { buildFull, patch, windowedUpdate };
}

export type Build = ReturnType<typeof createBuild>;

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The mounted window of a large graph.
//
// A large graph is not mounted into rete when it opens: the overview drawn from the model stands
// in until the reader zooms in past K_DETAIL, and then only the nodes in view mount.

import { shouldShowOverview } from "../lodPolicy";
import { rewardLinkedIds } from "../rewardDot";
import { edgeMerges, mergingTargets } from "../edgeRoute";
import { Extent, fitZoom } from "../viewportFit";
import { type Branches } from "./branches";
import { K_DETAIL, MEASURE_FRAME_BUDGET } from "./constants";
import { type EditorCore, type ModelNode } from "./core";
import { StoryConnection, StoryNode, sourceOutputOf } from "./node";
import { type NodeOps } from "./nodeOps";

export function createLodWindow(
    core: EditorCore,
    branches: Branches,
    nodeOps: NodeOps,
) {
    const {
        area,
        container,
        editor,
        flowByEdge,
        graphModel,
        mountedConnKeys,
        mountedIds,
        session,
    } = core;
    const { branchIndex, branchOfNodeId, edgeBranchFrom } = branches;
    const { connectionKey, decorateFromSim } = nodeOps;

    // Visible graph-coordinate rectangle, expanded by `margin` × its size so nodes just off-screen
    // are already mounted before they scroll in.
    const viewportRect = (
        margin: number,
    ): { minX: number; minY: number; maxX: number; maxY: number } => {
        const { k, x, y } = area.area.transform;
        const w = container.clientWidth,
            h = container.clientHeight;
        // An unmeasured container (or a zero zoom) would give a zero-area - or NaN - rectangle, and
        // then nothing is "in window" and the graph mounts nothing at all. Cull nothing instead:
        // mounting too much is a performance problem, mounting nothing looks like a broken editor.
        if (!(w > 0) || !(h > 0) || !(k > 0)) {
            return {
                minX: -Infinity,
                minY: -Infinity,
                maxX: Infinity,
                maxY: Infinity,
            };
        }
        const minX = -x / k,
            minY = -y / k,
            maxX = (w - x) / k,
            maxY = (h - y) / k;
        const mx = (maxX - minX) * margin,
            my = (maxY - minY) * margin;
        return {
            minX: minX - mx,
            minY: minY - my,
            maxX: maxX + mx,
            maxY: maxY + my,
        };
    };

    const inWindow = (
        m: ModelNode,
        r: { minX: number; minY: number; maxX: number; maxY: number },
    ): boolean =>
        m.x <= r.maxX &&
        m.x + m.w >= r.minX &&
        m.y <= r.maxY &&
        m.y + m.h >= r.minY;

    // Mount a set of model nodes into rete (+ any edge whose BOTH endpoints are now mounted). Runs
    // under applyingServerGraph so the View-mode drag-freeze and the connection-staging pipe are
    // bypassed - this is view culling, not user editing.
    const mountNodes = async (ids: Iterable<string>): Promise<void> => {
        const fresh = [...ids].filter(
            (id) => !mountedIds.has(id) && graphModel.has(id),
        );
        if (fresh.length === 0) {
            return;
        }
        const wasApplying = core.applyingServerGraph;
        core.applyingServerGraph = true;
        try {
            const branches = branchIndex(
                [...graphModel.values()].map((m) => m.dto),
            );
            const hasIn = new Set(core.lastEdges.map((e) => e.toId));
            const hasOut = new Set(core.lastEdges.map((e) => e.fromId));
            const rewardLinked = rewardLinkedIds(
                core.lastEdges,
                (id) => graphModel.get(id)?.dto,
            );
            const created = fresh.map((id) => {
                const m = graphModel.get(id)!;
                const node = new StoryNode(
                    session,
                    m.dto,
                    hasIn.has(id),
                    hasOut.has(id),
                );
                node.branchGlow = branchOfNodeId(id, branches);
                node.rewardLinked = rewardLinked.has(id);
                decorateFromSim(node);
                mountedIds.add(id);
                return node;
            });
            await Promise.all(created.map((n) => editor.addNode(n)));
            await Promise.all(
                created.map((n) =>
                    area.translate(n.id, {
                        x: graphModel.get(n.id)!.x,
                        y: graphModel.get(n.id)!.y,
                    }),
                ),
            );
            // Real rete connections only for the small-graph full mount (windowed=false), where every
            // endpoint is present. In windowed mode the LOD canvas draws ALL edges (on the same
            // routes) consistently, so there's no per-window connection churn or mixed edge styles.
            if (!core.windowed) {
                const merging = mergingTargets(
                    core.lastEdges,
                    (id) => graphModel.get(id)?.dto,
                );
                const conns: StoryConnection[] = [];
                for (const edge of core.lastEdges) {
                    if (
                        !mountedIds.has(edge.fromId) ||
                        !mountedIds.has(edge.toId)
                    ) {
                        continue;
                    }
                    const key = connectionKey(
                        edge.fromId,
                        edge.toId,
                        edge.kind,
                    );
                    if (mountedConnKeys.has(key)) {
                        continue;
                    }
                    const s = editor.getNode(edge.fromId),
                        t = editor.getNode(edge.toId);
                    if (!s || !t) {
                        continue;
                    }
                    mountedConnKeys.add(key);
                    const conn = new StoryConnection(
                        s,
                        t,
                        edge.kind,
                        edgeBranchFrom(
                            edge.fromId,
                            edge.toId,
                            edge.kind,
                            branches,
                        ),
                        sourceOutputOf(edge, s.dto),
                    );
                    // A connection mounted after the story ran along its edge still shows the path.
                    conn.flow = flowByEdge.get(key)?.state ?? "idle";
                    conn.merges = edgeMerges(edge, merging);
                    conn.waypoints = session.waypoints.get(key) ?? [];
                    conns.push(conn);
                }
                await Promise.all(conns.map((c) => editor.addConnection(c)));
            }
        } finally {
            core.applyingServerGraph = wasApplying;
        }
    };

    const unmountNodes = async (ids: Iterable<string>): Promise<void> => {
        const present = [...ids].filter((id) => mountedIds.has(id));
        if (present.length === 0) {
            return;
        }
        const wasApplying = core.applyingServerGraph;
        core.applyingServerGraph = true;
        try {
            // Batched, deliberately - the mirror of mountNodes.
            //
            // This used to remove one node at a time, and each `await` let rete re-render before
            // the next. Dropping a whole large campaign to the overview then played out node by
            // node: parts of the graph turned into LOD rectangles while the rest were still real
            // nodes, which is the stutter you see on a first open. Worse, the per-node version
            // rescanned every connection and every edge for each node - O(nodes x edges) on the
            // one path where both are largest.
            const removing = new Set(present);

            const doomed = editor
                .getConnections()
                .filter(
                    (c) => removing.has(c.source) || removing.has(c.target),
                );
            await Promise.all(doomed.map((c) => editor.removeConnection(c.id)));

            // One pass over the edges rather than one pass per node.
            for (const edge of core.lastEdges) {
                if (removing.has(edge.fromId) || removing.has(edge.toId)) {
                    mountedConnKeys.delete(
                        connectionKey(edge.fromId, edge.toId, edge.kind),
                    );
                }
            }

            await Promise.all(present.map((id) => editor.removeNode(id)));
            for (const id of present) {
                mountedIds.delete(id);
            }
        } finally {
            core.applyingServerGraph = wasApplying;
        }
    };

    const mountAllFromModel = async (): Promise<void> => {
        await mountNodes(graphModel.keys());
    };

    // Reconcile the mounted set to the current viewport (windowed mode only): zoomed out past
    // K_DETAIL → unmount everything and show the overview; zoomed in → mount just the visible
    // screenful (+margin) and unmount what scrolled away. Coalesced via scheduleReconcile.
    let reconciling = false;
    let reconcilePending = false;
    /**
     * Brings the mounted set and the overview into line with the current zoom.
     *
     * Runs for EVERY graph, not just windowed ones. The overview is a zoom decision - below
     * K_DETAIL a real node is an unreadable smudge whatever the graph's size - while `windowed`
     * only decides whether the detailed view mounts the visible screenful or all of it.
     */
    const reconcileWindow = async (): Promise<void> => {
        if (reconciling) {
            reconcilePending = true;
            return;
        }
        reconciling = true;
        try {
            do {
                reconcilePending = false;
                if (shouldShowOverview(area.area.transform.k, K_DETAIL)) {
                    // Unmount even for a small graph: the overview canvas sits BEHIND the nodes, so
                    // leaving them mounted would draw both, with shrunken real nodes on top of it.
                    if (mountedIds.size > 0) {
                        await unmountNodes([...mountedIds]);
                    }
                    // Toggle the overview on. It re-renders on geometryChange, so fire that ONLY on the
                    // transition, never per frame - otherwise zooming rebuilds the whole SVG each frame.
                    if (!core.lodActive) {
                        core.lodActive = true;
                        session.geometryChanged.schedule();
                    }
                } else {
                    if (core.lodActive) {
                        core.lodActive = false;
                        session.geometryChanged.schedule();
                    }
                    const want = new Set<string>();
                    if (core.windowed) {
                        const r = viewportRect(0.5);
                        for (const [id, m] of graphModel) {
                            if (inWindow(m, r)) {
                                want.add(id);
                            }
                        }
                    } else {
                        for (const id of graphModel.keys()) {
                            want.add(id);
                        }
                    }
                    await unmountNodes(
                        [...mountedIds].filter((id) => !want.has(id)),
                    );
                    await mountNodes(
                        [...want].filter((id) => !mountedIds.has(id)),
                    );
                }
            } while (reconcilePending);
        } finally {
            reconciling = false;
            session.areaChanged.schedule(); // redraw the LOD canvas against the updated mounted set
        }
    };

    let reconcileScheduled = false;
    const scheduleReconcile = (): void => {
        if (reconcileScheduled) {
            return;
        }
        reconcileScheduled = true;
        requestAnimationFrame(() => {
            reconcileScheduled = false;
            void reconcileWindow();
        });
    };

    // Fit the viewport to the whole model (mirrors AreaExtensions.zoomAt, which needs mounted nodes).
    /**
     * Centres the model in the viewport at the zoom that fits it.
     *
     * Returns whether it actually fitted. False means the container had no measurable size, and
     * the caller must NOT read `transform.k` to decide anything: an unmeasured container used to
     * yield k = 0, which reads as "enormous graph" and sent the whole thing down the windowed
     * branch, mounting nothing.
     */
    const fitModel = async (): Promise<boolean> => {
        if (graphModel.size === 0) {
            return false;
        }
        let minX = Infinity,
            minY = Infinity,
            maxX = -Infinity,
            maxY = -Infinity;
        for (const m of graphModel.values()) {
            minX = Math.min(minX, m.x);
            minY = Math.min(minY, m.y);
            maxX = Math.max(maxX, m.x + m.w);
            maxY = Math.max(maxY, m.y + m.h);
        }
        const cx = (minX + maxX) / 2,
            cy = (minY + maxY) / 2;

        const view = await measuredView();
        if (view === null) {
            return false;
        }

        const k = fitZoom(view, { width: maxX - minX, height: maxY - minY });
        if (k === null) {
            return false;
        }

        area.area.transform.x = view.width / 2 - cx * k;
        area.area.transform.y = view.height / 2 - cy * k;
        await area.area.zoom(k, 0, 0);
        return true;
    };

    /**
     * The container's size, waiting a few frames for layout if it has not happened yet.
     *
     * A webview that is still laying out reports 0x0, and the graph can be handed its data before
     * that settles. Bounded rather than open-ended: if the panel really is zero-sized (hidden, or
     * collapsed to nothing) we give up and let the caller fall back, instead of never rendering.
     */
    const measuredView = async (): Promise<Extent | null> => {
        for (let frame = 0; frame < MEASURE_FRAME_BUDGET; frame++) {
            const width = container.clientWidth,
                height = container.clientHeight;
            if (width > 0 && height > 0) {
                return { width, height };
            }
            await new Promise<void>((resolve) =>
                requestAnimationFrame(() => resolve()),
            );
        }
        return null;
    };

    return {
        fitModel,
        mountAllFromModel,
        reconcileWindow,
        scheduleReconcile,
        unmountNodes,
    };
}

export type LodWindow = ReturnType<typeof createLodWindow>;

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The handle's part that paints a simulation: lifecycles, fire counts, marks, battles, flow.

import {
    StoryGraphEdgeDto,
    StorySimBattleDto,
    StorySimNodeStateDto,
    StorySimStepDto,
} from "../../../protocol";
import { colourResolver } from "../../shared/resolveColour";
import {
    type Adjacent,
    FIRE_CAUSES,
    groupByTick,
    isFlowStep,
    isLifecycleStep,
    resolvePath,
} from "../../simPlayback";
import { LIFECYCLE_TOKENS } from "../palette";
import {
    edgeKey,
    edgeMerges,
    mergingTargets,
    routeThrough,
} from "../edgeRoute";
import { type SimLenses } from "../SimDock";
import { type Branches } from "./branches";
import { type EditorCore } from "./core";
import { type EditorHandle } from "./handle";
import { StoryConnection, edgeEnds, overviewToken } from "./node";
import { type NodeOps } from "./nodeOps";

export function simHandle(
    core: EditorCore,
    branches: Branches,
    nodeOps: NodeOps,
): Pick<
    EditorHandle,
    | "applyLifecycles"
    | "applyFireCounts"
    | "applySimMarks"
    | "applyBattles"
    | "applyFlow"
    | "setSimLenses"
    | "playSimSteps"
    | "resetSimVisuals"
    | "drawFlowTo"
> {
    const {
        area,
        container,
        editor,
        flowByEdge,
        graphModel,
        session,
        simBattles,
        simFireCounts,
        simMarks,
        staticLifecycles,
    } = core;
    const { branchIndex, branchOfNodeId } = branches;
    const { battleOf, connectionKey } = nodeOps;

    return {
        applyLifecycles(byNodeId: ReadonlyMap<string, string> | null): void {
            // Into the MODEL first: every event's dto, mounted or not, so the overview colours from
            // the same truth and a node mounted later carries it. The mounted nodes share these
            // dto objects and only need repainting.
            core.simRunning = byNodeId !== null;
            const branches = branchIndex(
                [...graphModel.values()].map((m) => m.dto),
            );
            const changed = new Set<string>();
            for (const m of graphModel.values()) {
                if (m.dto.kind !== "Event") {
                    continue;
                }
                const next = byNodeId
                    ? (byNodeId.get(m.dto.id) ?? m.dto.lifecycle)
                    : staticLifecycles.get(m.dto.id);
                if (next !== m.dto.lifecycle) {
                    m.dto.lifecycle = next ?? null;
                    m.colorToken = overviewToken(
                        session,
                        m.dto,
                        branchOfNodeId(m.dto.id, branches),
                    );
                    changed.add(m.dto.id);
                }
            }
            for (const node of editor.getNodes()) {
                if (node.dto.kind !== "Event") {
                    continue;
                }
                // A mounted node the model does not know yet (mid-patch) is written directly.
                const next = byNodeId
                    ? (byNodeId.get(node.id) ?? node.dto.lifecycle)
                    : staticLifecycles.get(node.id);
                if (next !== node.dto.lifecycle) {
                    node.dto.lifecycle = next ?? null;
                    changed.add(node.id);
                }
                if (changed.has(node.id)) {
                    void area.update("node", node.id);
                }
            }
            if (changed.size > 0 || !byNodeId) {
                session.geometryChanged.schedule();
            }
        },
        applyFireCounts(byNodeId: ReadonlyMap<string, number> | null): void {
            simFireCounts.clear();
            if (byNodeId) {
                for (const [id, count] of byNodeId) {
                    if (count > 0) {
                        simFireCounts.set(id, count);
                    }
                }
            }
            for (const node of editor.getNodes()) {
                if (node.dto.kind !== "Event") {
                    continue;
                }
                const next = simFireCounts.get(node.id) ?? 0;
                if (next !== node.simFireCount) {
                    node.simFireCount = next;
                    void area.update("node", node.id);
                }
            }
        },
        applySimMarks(
            byNodeId: ReadonlyMap<string, StorySimNodeStateDto> | null,
            breakpoints: ReadonlySet<string>,
        ): void {
            simMarks.clear();
            if (byNodeId) {
                for (const [id, state] of byNodeId) {
                    if (state.gateLabel) {
                        simMarks.set(id, state);
                    }
                }
            }
            core.simBreakpoints = breakpoints;
            for (const node of editor.getNodes()) {
                if (node.dto.kind !== "Event") {
                    continue;
                }
                const state = simMarks.get(node.id);
                const gate = state?.gateLabel
                    ? {
                          label: state.gateLabel,
                          progress: state.gateProgress ?? null,
                      }
                    : null;
                const breakpoint = breakpoints.has(node.id);
                const gateMoved =
                    (gate?.label ?? null) !== (node.simGate?.label ?? null) ||
                    (gate?.progress ?? null) !==
                        (node.simGate?.progress ?? null);
                if (gateMoved || breakpoint !== node.simBreakpoint) {
                    node.simGate = gate;
                    node.simBreakpoint = breakpoint;
                    void area.update("node", node.id);
                }
            }
        },
        applyBattles(battles: readonly StorySimBattleDto[] | null): void {
            simBattles.clear();
            for (const battle of battles ?? []) {
                simBattles.set(battle.key, battle);
            }
            for (const node of editor.getNodes()) {
                if (node.dto.kind !== "TacticalPlot") {
                    continue;
                }
                const next = battleOf(node.id);
                if (
                    (next?.status ?? null) !==
                        (node.simBattle?.status ?? null) ||
                    (next?.tick ?? 0) !== (node.simBattle?.tick ?? 0)
                ) {
                    node.simBattle = next;
                    void area.update("node", node.id);
                }
            }
        },
        applyFlow(steps: readonly StorySimStepDto[]): void {
            // The paths taken, recomputed from the server's whole trace: what playSimSteps builds
            // up tick by tick, without the animation, for a graph that was rebuilt underneath.
            flowByEdge.clear();
            const adjacency = new Map<string, Adjacent[]>();
            const edgeByKey = new Map<string, StoryGraphEdgeDto>();
            for (const edge of core.lastEdges) {
                const key = connectionKey(edge.fromId, edge.toId, edge.kind);
                edgeByKey.set(key, edge);
                const list = adjacency.get(edge.fromId) ?? [];
                list.push({ to: edge.toId, connectionId: key });
                adjacency.set(edge.fromId, list);
            }
            const passThrough = (id: string): boolean =>
                (graphModel.get(id)?.dto ?? editor.getNode(id)?.dto)?.kind !==
                "Event";
            for (const step of steps) {
                if (!isFlowStep(step)) {
                    continue;
                }
                for (const key of resolvePath(
                    step.sourceNodeId!,
                    step.nodeId,
                    adjacency,
                    passThrough,
                )) {
                    const edge = edgeByKey.get(key);
                    if (edge) {
                        flowByEdge.set(key, { edge, state: "spent" });
                    }
                }
            }
            for (const conn of editor.getConnections()) {
                const state =
                    flowByEdge.get(
                        connectionKey(conn.source, conn.target, conn.kind),
                    )?.state ?? "idle";
                if (conn.flow !== state) {
                    conn.flow = state;
                    void area.update("connection", conn.id);
                }
            }
            session.geometryChanged.schedule();
        },
        setSimLenses(lenses: SimLenses): void {
            if (core.lensActiveOnly !== lenses.activeOnly) {
                core.lensActiveOnly = lenses.activeOnly;
                session.geometryChanged.schedule();
            }
        },
        async playSimSteps(
            steps: readonly StorySimStepDto[],
            tickMs: number,
        ): Promise<void> {
            // Adjacency over the MODEL's edges, not the mounted connections: a windowed graph
            // mounts none, and the path the story took must exist whether or not it is on screen.
            const adjacency = new Map<string, Adjacent[]>();
            const edgeByKey = new Map<string, StoryGraphEdgeDto>();
            for (const edge of core.lastEdges) {
                const key = connectionKey(edge.fromId, edge.toId, edge.kind);
                edgeByKey.set(key, edge);
                const list = adjacency.get(edge.fromId) ?? [];
                list.push({ to: edge.toId, connectionId: key });
                adjacency.set(edge.fromId, list);
            }
            const connByKey = new Map<string, StoryConnection>();
            for (const conn of editor.getConnections()) {
                connByKey.set(
                    connectionKey(conn.source, conn.target, conn.kind),
                    conn,
                );
            }
            const passThrough = (id: string): boolean =>
                (graphModel.get(id)?.dto ?? editor.getNode(id)?.dto)?.kind !==
                "Event";
            const setFlow = (key: string, state: "active" | "spent"): void => {
                const edge = edgeByKey.get(key);
                if (!edge) {
                    return;
                }
                flowByEdge.set(key, { edge, state });
                const conn = connByKey.get(key);
                if (conn && conn.flow !== state) {
                    conn.flow = state;
                    void area.update("connection", conn.id);
                }
            };
            for (const group of groupByTick(steps)) {
                const active: string[] = [];
                for (const step of group) {
                    if (!isFlowStep(step)) {
                        continue;
                    }
                    for (const key of resolvePath(
                        step.sourceNodeId!,
                        step.nodeId,
                        adjacency,
                        passThrough,
                    )) {
                        if (flowByEdge.get(key)?.state === "active") {
                            continue;
                        }
                        setFlow(key, "active");
                        active.push(key);
                    }
                }
                if (active.length > 0) {
                    session.geometryChanged.schedule(); // the flow canvas repaints on this
                }
                if (tickMs > 0 && active.length > 0) {
                    await new Promise<void>((resolve) =>
                        setTimeout(resolve, tickMs),
                    );
                }
                for (const step of group) {
                    const node = editor.getNode(step.nodeId);
                    if (!node) {
                        continue;
                    }
                    let dirty = false;
                    if (
                        isLifecycleStep(step) &&
                        node.dto.lifecycle !== step.to
                    ) {
                        node.dto.lifecycle = step.to ?? null;
                        dirty = true;
                    }
                    if (step.to === "Fired" && FIRE_CAUSES.has(step.cause)) {
                        node.simFireCount += 1;
                        dirty = true;
                    }
                    if (dirty) {
                        void area.update("node", node.id);
                    }
                }
                for (const key of active) {
                    setFlow(key, "spent");
                }
                if (active.length > 0) {
                    session.geometryChanged.schedule();
                }
            }
        },
        resetSimVisuals(): void {
            flowByEdge.clear();
            simFireCounts.clear();
            simMarks.clear();
            core.simBreakpoints = new Set<string>();
            core.simRunning = false;
            session.geometryChanged.schedule();
            for (const conn of editor.getConnections()) {
                if (conn.flow === "idle") {
                    continue;
                }
                conn.flow = "idle";
                void area.update("connection", conn.id);
            }
            for (const node of editor.getNodes()) {
                if (
                    node.simFireCount === 0 &&
                    node.simGate === null &&
                    !node.simBreakpoint
                ) {
                    continue;
                }
                node.simFireCount = 0;
                node.simGate = null;
                node.simBreakpoint = false;
                void area.update("node", node.id);
            }
        },
        drawFlowTo(canvas: HTMLCanvasElement, phase: number): boolean {
            const ctx = canvas.getContext("2d");
            if (!ctx) {
                return false;
            }
            const w = container.clientWidth,
                h = container.clientHeight;
            const dpr = window.devicePixelRatio || 1;
            if (
                canvas.width !== Math.round(w * dpr) ||
                canvas.height !== Math.round(h * dpr)
            ) {
                canvas.width = Math.round(w * dpr);
                canvas.height = Math.round(h * dpr);
            }
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, w, h);
            // Rete's own connections carry the flow while they are the ones drawing the edges; the
            // canvas takes over exactly when the LOD overview does (same rule as drawLodTo).
            if (flowByEdge.size === 0 || (!core.windowed && !core.lodActive)) {
                return flowByEdge.size > 0;
            }
            const { k, x, y } = area.area.transform;
            // On the routes the edges under it take (see drawLodTo): square-cornered at every zoom.
            const merging = mergingTargets(
                core.lastEdges,
                (id) => graphModel.get(id)?.dto,
            );
            const colour = colourResolver(container);
            ctx.strokeStyle = colour(LIFECYCLE_TOKENS.Fired);
            ctx.lineCap = "round";
            // Spent edges keep a slow march so the path taken stays alive; the active edge - the
            // step in flight - runs fast and heavy, the same two speeds the SVG connections use.
            for (const state of ["spent", "active"] as const) {
                const isActive = state === "active";
                ctx.lineWidth = isActive ? 3 : 2;
                ctx.globalAlpha = isActive ? 1 : 0.85;
                ctx.setLineDash(isActive ? [10, 4] : [6, 8]);
                ctx.lineDashOffset =
                    -(phase * (isActive ? 0.056 : 0.012)) % 1000;
                ctx.beginPath();
                let any = false;
                for (const { edge, state: s } of flowByEdge.values()) {
                    if (s !== state) {
                        continue;
                    }
                    const a = graphModel.get(edge.fromId),
                        b = graphModel.get(edge.toId);
                    if (!a || !b) {
                        continue;
                    }
                    const ends = edgeEnds(session, edge, a, b);
                    const x1 = ends.x1 * k + x,
                        y1 = ends.y1 * k + y;
                    const x2 = ends.x2 * k + x,
                        y2 = ends.y2 * k + y;
                    if (
                        (x1 < 0 && x2 < 0) ||
                        (x1 > w && x2 > w) ||
                        (y1 < 0 && y2 < 0) ||
                        (y1 > h && y2 > h)
                    ) {
                        continue;
                    }
                    any = true;
                    ctx.moveTo(x1, y1);
                    const route = routeThrough(
                        { x: ends.x1, y: ends.y1 },
                        session.waypoints.get(
                            edgeKey(edge.fromId, edge.toId, edge.kind),
                        ) ?? [],
                        { x: ends.x2, y: ends.y2 },
                        edgeMerges(edge, merging),
                    );
                    for (const q of route.slice(1)) {
                        ctx.lineTo(q.x * k + x, q.y * k + y);
                    }
                }
                if (any) {
                    ctx.stroke();
                }
            }
            ctx.setLineDash([]);
            ctx.globalAlpha = 1;
            return true;
        },
    };
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// From an edge of the model to the line a canvas draws for it.
//
// The overview canvas and the simulation's flow lines both draw the graph's edges where no rete
// connection is mounted, and both have to land on the route a mounted connection takes: out of the
// source's dot, through the corners an author set, through the merge point where the edge joins
// others of its kind (see edgeRoute). That is assembled here once, so the two cannot drift apart -
// the flow lines run on top of the edges and show every difference. What lies under the pointer is
// read off the same runs, so an edge is hit where it is drawn.

import {
    type StoryGraphEdgeDto,
    type StoryGraphNodeDto,
} from "../../../protocol";
import {
    BACK_DROP,
    distanceToSegment,
    edgeKey,
    edgeMerges,
    mergingTargets,
    routeThrough,
    type RoutePoint,
} from "../edgeRoute";
import { rewardLinkedIds } from "../rewardDot";
import { type EditorCore } from "./core";
import { edgeEnds } from "./node";

/** The model's node behind an id, for the rules that ask what stands at an edge's end. */
const modelNodeOf =
    (core: EditorCore) =>
    (id: string): StoryGraphNodeDto | undefined =>
        core.graphModel.get(id)?.dto;

/** The events at which edges of the graph merge, keyed for `edgeMerges`. */
export function mergingOf(core: EditorCore): Set<string> {
    return mergingTargets(core.lastEdges, modelNodeOf(core));
}

/** The ids of the events a reward's edge leaves. */
export function rewardLinkedOf(core: EditorCore): Set<string> {
    return rewardLinkedIds(core.lastEdges, modelNodeOf(core));
}

/** A canvas's view of the graph: its zoom, its pan and its size in pixels. */
export interface CanvasView {
    k: number;
    x: number;
    y: number;
    w: number;
    h: number;
}

/** One edge of the graph as it runs: its two dots and its corners, in graph coordinates. */
export interface EdgeRun {
    edge: StoryGraphEdgeDto;
    /** Where the edge leaves its source. */
    start: RoutePoint;
    /** Where the edge enters its target. */
    end: RoutePoint;
    merges: boolean;
    /** Its corners, the one being dragged where it is now. */
    waypoints: readonly RoutePoint[];
}

/** Whether a canvas draws the graph's edges: rete mounts none on a windowed graph, nor zoomed out. */
export const canvasDrawsEdges = (core: EditorCore): boolean =>
    core.windowed || core.lodActive;

/** The edge's name, as the corners are kept under. */
export const keyOf = (edge: StoryGraphEdgeDto): string =>
    edgeKey(edge.fromId, edge.toId, edge.kind);

/** The run of any edge of the graph, or null for one with an end the model does not hold. */
export function edgeRuns(
    core: EditorCore,
): (edge: StoryGraphEdgeDto) => EdgeRun | null {
    const { graphModel, session } = core;
    const merging = mergingOf(core);
    const drag = core.cornerDrag;
    return (edge) => {
        const a = graphModel.get(edge.fromId);
        const b = graphModel.get(edge.toId);
        if (!a || !b) {
            return null;
        }
        // At the dots the mounted node draws: an event's band, or its reward dot.
        const ends = edgeEnds(session, edge, a, b);
        // Most graphs hold no corner, and this runs for every edge of every frame.
        const key = session.waypoints.size > 0 ? keyOf(edge) : "";
        const kept = session.waypoints.get(key) ?? [];
        return {
            edge,
            start: { x: ends.x1, y: ends.y1 },
            end: { x: ends.x2, y: ends.y2 },
            merges: edgeMerges(edge, merging),
            waypoints:
                drag?.key === key
                    ? kept.map((w, i) => (i === drag.index ? drag.at : w))
                    : kept,
        };
    };
}

/** The corners an edge is drawn through, both ends included. */
const routeOf = (run: EdgeRun): RoutePoint[] =>
    routeThrough(run.start, run.waypoints, run.end, run.merges);

interface Box {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

/**
 * The box a run stays in, without building its route. The route leaves the box of its ends and
 * corners by its stubs, its merge run and a back edge's drop; the drop is the widest of them.
 */
function boxOf(run: EdgeRun): Box {
    const box = {
        x1: Math.min(run.start.x, run.end.x),
        y1: Math.min(run.start.y, run.end.y),
        x2: Math.max(run.start.x, run.end.x),
        y2: Math.max(run.start.y, run.end.y),
    };
    for (const w of run.waypoints) {
        box.x1 = Math.min(box.x1, w.x);
        box.y1 = Math.min(box.y1, w.y);
        box.x2 = Math.max(box.x2, w.x);
        box.y2 = Math.max(box.y2, w.y);
    }
    return {
        x1: box.x1 - BACK_DROP,
        y1: box.y1 - BACK_DROP,
        x2: box.x2 + BACK_DROP,
        y2: box.y2 + BACK_DROP,
    };
}

/** Whether a run can show in the view. Its corners count: they bring in an edge whose ends are outside. */
export function crossesView(run: EdgeRun, view: CanvasView): boolean {
    const { k, x, y, w, h } = view;
    const box = boxOf(run);
    return (
        box.x2 * k + x >= 0 &&
        box.x1 * k + x <= w &&
        box.y2 * k + y >= 0 &&
        box.y1 * k + y <= h
    );
}

/** The run nearest to a point of the graph, within `reach`; the one drawn later where two are as near. */
export function edgeAt(
    runs: Iterable<EdgeRun>,
    at: RoutePoint,
    reach: number,
): EdgeRun | null {
    let found: EdgeRun | null = null;
    let nearest = reach;
    for (const run of runs) {
        const box = boxOf(run);
        if (
            at.x < box.x1 - reach ||
            at.x > box.x2 + reach ||
            at.y < box.y1 - reach ||
            at.y > box.y2 + reach
        ) {
            continue;
        }
        const route = routeOf(run);
        for (let i = 1; i < route.length; i++) {
            const distance = distanceToSegment(at, route[i - 1], route[i]);
            if (distance <= nearest) {
                nearest = distance;
                found = run;
            }
        }
    }
    return found;
}

/** One corner of a run. */
export interface RunCorner {
    run: EdgeRun;
    index: number;
}

/** The corner nearest to a point of the graph, within `reach`. */
export function waypointAt(
    runs: Iterable<EdgeRun>,
    at: RoutePoint,
    reach: number,
): RunCorner | null {
    let found: RunCorner | null = null;
    let nearest = reach;
    for (const run of runs) {
        for (const [index, w] of run.waypoints.entries()) {
            const distance = Math.hypot(at.x - w.x, at.y - w.y);
            if (distance <= nearest) {
                nearest = distance;
                found = { run, index };
            }
        }
    }
    return found;
}

/**
 * For one frame: adds an edge's route to the canvas's current path, under the view's pan and zoom.
 * Answers with the run it traced, or null where nothing was added - an end the model does not hold,
 * or an edge off one side of the view.
 */
export function edgeTracer(
    core: EditorCore,
    ctx: CanvasRenderingContext2D,
    view: CanvasView,
): (edge: StoryGraphEdgeDto) => EdgeRun | null {
    const { k, x, y } = view;
    const runOf = edgeRuns(core);
    return (edge) => {
        const run = runOf(edge);
        if (!run || !crossesView(run, view)) {
            return null;
        }
        routeOf(run).forEach((q, i) => {
            if (i === 0) {
                ctx.moveTo(q.x * k + x, q.y * k + y);
            } else {
                ctx.lineTo(q.x * k + x, q.y * k + y);
            }
        });
        return run;
    };
}

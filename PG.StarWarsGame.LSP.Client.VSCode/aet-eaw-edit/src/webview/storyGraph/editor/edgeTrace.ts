// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// From an edge of the model to the line a canvas draws for it.
//
// The overview canvas and the simulation's flow lines both draw the graph's edges where no rete
// connection is mounted, and both have to land on the route a mounted connection takes: out of the
// source's dot, through the corners an author set, through the merge point where the edge joins
// others of its kind (see edgeRoute). That is assembled here once, so the two cannot drift apart -
// the flow lines run on top of the edges and show every difference.

import {
    type StoryGraphEdgeDto,
    type StoryGraphNodeDto,
} from "../../../protocol";
import {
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

/** What was traced for an edge, in graph coordinates, for whoever marks points on it. */
export interface TracedEdge {
    /** Where the edge enters its target. */
    end: RoutePoint;
    merges: boolean;
    waypoints: readonly RoutePoint[];
}

/**
 * For one frame: adds an edge's route to the canvas's current path, under the view's pan and zoom.
 * Answers with what it traced, or null where nothing was added - an end the model does not hold, or
 * both ends off one side of the view.
 */
export function edgeTracer(
    core: EditorCore,
    ctx: CanvasRenderingContext2D,
    view: CanvasView,
): (edge: StoryGraphEdgeDto) => TracedEdge | null {
    const { graphModel, session } = core;
    const { k, x, y, w, h } = view;
    const merging = mergingOf(core);
    return (edge) => {
        const a = graphModel.get(edge.fromId);
        const b = graphModel.get(edge.toId);
        if (!a || !b) {
            return null;
        }
        // At the dots the mounted node draws: an event's band, or its reward dot.
        const ends = edgeEnds(session, edge, a, b);
        const x1 = ends.x1 * k + x;
        const y1 = ends.y1 * k + y;
        const x2 = ends.x2 * k + x;
        const y2 = ends.y2 * k + y;
        if (
            (x1 < 0 && x2 < 0) ||
            (x1 > w && x2 > w) ||
            (y1 < 0 && y2 < 0) ||
            (y1 > h && y2 > h)
        ) {
            return null; // fully off one side
        }
        const end = { x: ends.x2, y: ends.y2 };
        const merges = edgeMerges(edge, merging);
        const waypoints =
            session.waypoints.get(edgeKey(edge.fromId, edge.toId, edge.kind)) ??
            [];
        const route = routeThrough(
            { x: ends.x1, y: ends.y1 },
            waypoints,
            end,
            merges,
        );
        ctx.moveTo(x1, y1);
        for (let i = 1; i < route.length; i++) {
            ctx.lineTo(route[i].x * k + x, route[i].y * k + y);
        }
        return { end, merges, waypoints };
    };
}

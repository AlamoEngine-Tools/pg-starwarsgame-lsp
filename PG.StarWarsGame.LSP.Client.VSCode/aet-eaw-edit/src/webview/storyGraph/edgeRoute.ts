// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// How an edge runs between its two dots: square-cornered, out of the output to the right and into
// the input from the left, so the arrowhead always points into the input. One route for every
// drawer - the mounted connections, the overview canvas and the simulation's flow lines - so a
// graph looks the same whichever of them holds its edges.
//
// Edges of one kind that meet at one event without a junction turn at one shared point just in
// front of the input and run the last stretch together; that point carries a hollow merge dot.
// Edges into an AND or OR junction do not: the junction is the join.
//
// A waypoint an author set is a corner the edge passes: it runs across to the waypoint's x, then up
// or down to it, and from the last one it routes into the input as an edge without waypoints does.

import type { StoryGraphEdgeDto, StoryGraphNodeDto } from "../../protocol";

export interface RoutePoint {
    x: number;
    y: number;
}

/** The shortest straight run out of an output or into an input before a turn. */
export const ROUTE_STUB = 16;

/** How far in front of the input merging edges join. */
export const MERGE_RUN = 24;

/** How far below the lower dot a back edge between dots at about one height runs. */
export const BACK_DROP = 40;

/** Where merging edges join, for an input at `end`. */
export function mergePoint(end: RoutePoint): RoutePoint {
    return { x: end.x - MERGE_RUN, y: end.y };
}

/**
 * The corners of an edge from `start` to `end`, both ends included. A forward edge turns halfway, or
 * at the merge point when it merges; an edge whose input lies behind its output runs out, round and
 * back in from the left.
 */
export function routeEdge(
    start: RoutePoint,
    end: RoutePoint,
    merges: boolean,
): RoutePoint[] {
    const inX = end.x - (merges ? MERGE_RUN : ROUTE_STUB);
    const outX = start.x + ROUTE_STUB;
    if (outX <= inX) {
        const turn = merges ? inX : (start.x + end.x) / 2;
        return simplify([
            start,
            { x: turn, y: start.y },
            { x: turn, y: end.y },
            end,
        ]);
    }
    const across =
        Math.abs(end.y - start.y) >= 2 * BACK_DROP
            ? (start.y + end.y) / 2
            : Math.max(start.y, end.y) + BACK_DROP;
    return simplify([
        start,
        { x: outX, y: start.y },
        { x: outX, y: across },
        { x: inX, y: across },
        { x: inX, y: end.y },
        end,
    ]);
}

/** Drops repeated corners, and corners on a straight run. */
function simplify(points: RoutePoint[]): RoutePoint[] {
    const out: RoutePoint[] = [];
    for (const q of points) {
        const last = out[out.length - 1];
        if (last && last.x === q.x && last.y === q.y) {
            continue;
        }
        const before = out[out.length - 2];
        if (
            before &&
            ((before.x === last.x && last.x === q.x) ||
                (before.y === last.y && last.y === q.y))
        ) {
            out[out.length - 1] = q;
            continue;
        }
        out.push(q);
    }
    return out;
}

/** An SVG path through the corners. */
export function routePath(points: RoutePoint[]): string {
    return points
        .map((q, i) => `${i === 0 ? "M" : "L"} ${q.x} ${q.y}`)
        .join(" ");
}

/** The corners of an edge from `start` through its waypoints, in order, to `end`. */
export function routeThrough(
    start: RoutePoint,
    waypoints: readonly RoutePoint[],
    end: RoutePoint,
    merges: boolean,
): RoutePoint[] {
    return simplify(
        legs(start, waypoints, end, merges).flatMap((leg, i) =>
            i === 0 ? leg : leg.slice(1),
        ),
    );
}

/**
 * Where in `waypoints` a waypoint added at `at` goes: between the two waypoints whose stretch of
 * the edge passes nearest to it.
 */
export function waypointInsertIndex(
    start: RoutePoint,
    waypoints: readonly RoutePoint[],
    end: RoutePoint,
    merges: boolean,
    at: RoutePoint,
): number {
    let best = 0;
    let nearest = Infinity;
    legs(start, waypoints, end, merges).forEach((leg, i) => {
        for (let s = 1; s < leg.length; s++) {
            const distance = distanceToSegment(at, leg[s - 1], leg[s]);
            if (distance < nearest) {
                nearest = distance;
                best = i;
            }
        }
    });
    return best;
}

/**
 * The edge's stretches: one from each waypoint's predecessor across and to it, then the last from
 * the last waypoint (or the start) into the input.
 */
function legs(
    start: RoutePoint,
    waypoints: readonly RoutePoint[],
    end: RoutePoint,
    merges: boolean,
): RoutePoint[][] {
    const out: RoutePoint[][] = [];
    let from = start;
    for (const w of waypoints) {
        out.push([from, { x: w.x, y: from.y }, w]);
        from = w;
    }
    out.push(routeEdge(from, end, merges));
    return out;
}

/** How far `q` is from the stretch between `a` and `b`. */
export function distanceToSegment(
    q: RoutePoint,
    a: RoutePoint,
    b: RoutePoint,
): number {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    const t =
        length === 0
            ? 0
            : Math.max(
                  0,
                  Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / length),
              );
    return Math.hypot(q.x - (a.x + t * dx), q.y - (a.y + t * dy));
}

/** An edge's name in the webview: its two node ids and its kind. */
export function edgeKey(fromId: string, toId: string, kind: string): string {
    return `${fromId}>${toId}|${kind}`;
}

/** Whether two lists of points are the same points in the same order. */
export function samePoints(
    a: readonly RoutePoint[],
    b: readonly RoutePoint[],
): boolean {
    return (
        a.length === b.length &&
        a.every((q, i) => q.x === b[i].x && q.y === b[i].y)
    );
}

// A battle's way in looks like the battle edges, so they merge as one kind.
const mergeKind = (kind: string): string =>
    kind === "TacticalEntry" ? "Tactical" : kind;

const mergeKey = (toId: string, kind: string): string =>
    `${toId}|${mergeKind(kind)}`;

/** The events at which two or more edges of one kind meet, keyed for `edgeMerges`. */
export function mergingTargets(
    edges: readonly Pick<StoryGraphEdgeDto, "toId" | "kind">[],
    nodeOf: (id: string) => Pick<StoryGraphNodeDto, "kind"> | undefined,
): Set<string> {
    const counts = new Map<string, number>();
    for (const edge of edges) {
        if (nodeOf(edge.toId)?.kind !== "Event") {
            continue;
        }
        const key = mergeKey(edge.toId, edge.kind);
        counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return new Set(
        [...counts].filter(([, count]) => count > 1).map(([key]) => key),
    );
}

/** Whether an edge joins others at its target's merge point. */
export function edgeMerges(
    edge: Pick<StoryGraphEdgeDto, "toId" | "kind">,
    merging: ReadonlySet<string>,
): boolean {
    return merging.has(mergeKey(edge.toId, edge.kind));
}

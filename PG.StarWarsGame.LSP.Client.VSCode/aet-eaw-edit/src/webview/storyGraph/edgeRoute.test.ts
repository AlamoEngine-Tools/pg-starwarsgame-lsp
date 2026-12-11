// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { StoryGraphEdgeDto, StoryGraphNodeDto } from "../../protocol";
import {
    BACK_DROP,
    MERGE_RUN,
    ROUTE_STUB,
    edgeKey,
    edgeMerges,
    mergePoint,
    mergingTargets,
    routeEdge,
    routePath,
    routeThrough,
    samePoints,
    waypointInsertIndex,
    type RoutePoint,
} from "./edgeRoute";

const p = (x: number, y: number): RoutePoint => ({ x, y });

/** Whether every segment of a route runs along one axis. */
const square = (points: RoutePoint[]): boolean =>
    points.slice(1).every((q, i) => q.x === points[i].x || q.y === points[i].y);

/** Whether the route meets its end from the left, so the arrowhead points into the input. */
const entersFromLeft = (points: RoutePoint[]): boolean => {
    const last = points[points.length - 1];
    const before = points[points.length - 2];
    return before.y === last.y && before.x < last.x;
};

describe("routeEdge", () => {
    it("turns once, halfway, on its way forward", () => {
        assert.deepEqual(routeEdge(p(0, 0), p(100, 50), false), [
            p(0, 0),
            p(50, 0),
            p(50, 50),
            p(100, 50),
        ]);
    });

    it("runs straight between dots at one height", () => {
        assert.deepEqual(routeEdge(p(0, 20), p(100, 20), false), [
            p(0, 20),
            p(100, 20),
        ]);
    });

    it("turns just before the input when edges merge there", () => {
        assert.deepEqual(routeEdge(p(0, 0), p(100, 50), true), [
            p(0, 0),
            p(100 - MERGE_RUN, 0),
            p(100 - MERGE_RUN, 50),
            p(100, 50),
        ]);
    });

    it("runs back round, out of the output and into the input from the left", () => {
        const route = routeEdge(p(100, 0), p(0, 200), false);
        assert.deepEqual(route, [
            p(100, 0),
            p(100 + ROUTE_STUB, 0),
            p(100 + ROUTE_STUB, 100),
            p(-ROUTE_STUB, 100),
            p(-ROUTE_STUB, 200),
            p(0, 200),
        ]);
    });

    it("runs a back edge between dots at one height below both", () => {
        const route = routeEdge(p(100, 40), p(0, 40), false);
        assert.ok(route.some((q) => q.y === 40 + BACK_DROP));
        assert.ok(square(route));
        assert.ok(entersFromLeft(route));
    });

    it("is square-cornered and enters from the left whatever the ends", () => {
        const ends: [RoutePoint, RoutePoint][] = [
            [p(0, 0), p(300, -120)],
            [p(0, 0), p(20, 80)],
            [p(200, 10), p(-50, 15)],
            [p(0, 0), p(0, 0)],
        ];
        for (const [start, end] of ends) {
            for (const merges of [false, true]) {
                const route = routeEdge(start, end, merges);
                assert.deepEqual(route[0], start);
                assert.deepEqual(route[route.length - 1], end);
                assert.ok(square(route), JSON.stringify(route));
                if (start.x !== end.x || start.y !== end.y) {
                    assert.ok(entersFromLeft(route), JSON.stringify(route));
                }
            }
        }
    });

    it("passes the merge point when it merges", () => {
        const end = p(100, 50);
        for (const start of [p(0, 0), p(300, 400)]) {
            const at = mergePoint(end);
            assert.ok(
                routeEdge(start, end, true).some(
                    (q) => q.x === at.x && q.y === at.y,
                ),
            );
        }
    });
});

describe("routePath", () => {
    it("draws the points as straight lines", () => {
        assert.equal(
            routePath([p(0, 0), p(50, 0), p(50, 50.5)]),
            "M 0 0 L 50 0 L 50 50.5",
        );
    });
});

describe("routeThrough", () => {
    it("routes as before without waypoints", () => {
        assert.deepEqual(
            routeThrough(p(0, 0), [], p(100, 50), false),
            routeEdge(p(0, 0), p(100, 50), false),
        );
    });

    it("turns at each waypoint, across first, then up or down to it", () => {
        assert.deepEqual(
            routeThrough(p(0, 0), [p(60, -40)], p(200, 50), false),
            [
                p(0, 0),
                p(60, 0),
                p(60, -40),
                p(130, -40),
                p(130, 50),
                p(200, 50),
            ],
        );
    });

    it("passes every waypoint in order and still enters from the left", () => {
        const waypoints = [p(40, 80), p(-30, 120), p(150, 10)];
        const route = routeThrough(p(0, 0), waypoints, p(100, 50), true);
        let from = 0;
        for (const w of waypoints) {
            const at = route.findIndex(
                (q, i) => i >= from && q.x === w.x && q.y === w.y,
            );
            assert.ok(at >= 0, JSON.stringify(route));
            from = at;
        }
        assert.ok(square(route));
        assert.ok(entersFromLeft(route));
        assert.ok(
            route.some((q) => q.x === mergePoint(p(100, 50)).x && q.y === 50),
        );
    });
});

describe("waypointInsertIndex", () => {
    const start = p(0, 0);
    const end = p(300, 100);

    it("puts the first waypoint of an edge at the start of the list", () => {
        assert.equal(waypointInsertIndex(start, [], end, false, p(150, 40)), 0);
    });

    it("puts a waypoint between the two it was added between", () => {
        const waypoints = [p(100, 50), p(200, 80)];
        // On the run from the first waypoint across to the second's x.
        assert.equal(
            waypointInsertIndex(start, waypoints, end, false, p(150, 51)),
            1,
        );
        // On the way in from the start.
        assert.equal(
            waypointInsertIndex(start, waypoints, end, false, p(50, 1)),
            0,
        );
        // After the last one, on the way to the input.
        assert.equal(
            waypointInsertIndex(start, waypoints, end, false, p(260, 99)),
            2,
        );
    });
});

describe("edgeKey", () => {
    it("names an edge by its ends and its kind", () => {
        assert.equal(edgeKey("a", "b", "Flag"), "a>b|Flag");
        assert.notEqual(edgeKey("a", "b", "Flag"), edgeKey("a", "b", "Prereq"));
    });
});

describe("samePoints", () => {
    it("compares the points in order", () => {
        assert.ok(samePoints([], []));
        assert.ok(samePoints([p(1, 2), p(3, 4)], [p(1, 2), p(3, 4)]));
        assert.ok(!samePoints([p(1, 2), p(3, 4)], [p(3, 4), p(1, 2)]));
        assert.ok(!samePoints([p(1, 2)], [p(1, 2), p(3, 4)]));
    });
});

describe("mergingTargets", () => {
    const node = (id: string, kind = "Event"): StoryGraphNodeDto =>
        ({ id, kind, label: id }) as StoryGraphNodeDto;
    const edge = (
        fromId: string,
        toId: string,
        kind: string,
    ): StoryGraphEdgeDto => ({ fromId, toId, kind }) as StoryGraphEdgeDto;
    const nodes = new Map(
        [
            node("a"),
            node("b"),
            node("c"),
            node("and", "AndJunction"),
            node("stub", "TacticalStub"),
        ].map((n) => [n.id, n]),
    );
    const nodeOf = (id: string) => nodes.get(id);

    it("merges two edges of one kind into one event", () => {
        const edges = [edge("a", "c", "Flag"), edge("b", "c", "Flag")];
        const merging = mergingTargets(edges, nodeOf);
        assert.ok(edgeMerges(edges[0], merging));
        assert.ok(edgeMerges(edges[1], merging));
    });

    it("leaves a lone edge and edges of different kinds alone", () => {
        const edges = [edge("a", "c", "Flag"), edge("b", "c", "Prereq")];
        const merging = mergingTargets(edges, nodeOf);
        assert.ok(!edgeMerges(edges[0], merging));
        assert.ok(!edgeMerges(edges[1], merging));
    });

    it("leaves edges into a junction alone: the junction is the join", () => {
        const edges = [edge("a", "and", "Prereq"), edge("b", "and", "Prereq")];
        const merging = mergingTargets(edges, nodeOf);
        assert.ok(!edgeMerges(edges[0], merging));
    });

    it("counts a battle's way in with the battle edges it looks like", () => {
        const edges = [
            edge("a", "c", "Tactical"),
            edge("stub", "c", "TacticalEntry"),
        ];
        const merging = mergingTargets(edges, nodeOf);
        assert.ok(edgeMerges(edges[0], merging));
        assert.ok(edgeMerges(edges[1], merging));
    });
});

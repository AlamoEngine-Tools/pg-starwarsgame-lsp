// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { StoryGraphEdgeDto } from "../../../protocol";
import type { RoutePoint } from "../edgeRoute";
import { crossesView, edgeAt, type EdgeRun, waypointAt } from "./edgeTrace";

const run = (
    name: string,
    start: RoutePoint,
    end: RoutePoint,
    waypoints: RoutePoint[] = [],
): EdgeRun => ({
    edge: { fromId: name, toId: "t", kind: "Prereq" } as StoryGraphEdgeDto,
    start,
    end,
    merges: false,
    waypoints,
});

describe("edgeAt", () => {
    // Across to x 100, down to the corner at y 200, across to x 200, up to y 0, in.
    const cornered = run("a", { x: 0, y: 0 }, { x: 300, y: 0 }, [
        { x: 100, y: 200 },
    ]);

    it("finds an edge on every stretch of a route with a corner", () => {
        for (const at of [
            { x: 50, y: 3 },
            { x: 97, y: 120 },
            { x: 150, y: 203 },
            { x: 204, y: 90 },
            { x: 280, y: -3 },
        ]) {
            assert.equal(
                edgeAt([cornered], at, 6),
                cornered,
                JSON.stringify(at),
            );
        }
    });

    it("finds nothing where the edge would run without its corner, or out of reach", () => {
        assert.equal(edgeAt([cornered], { x: 150, y: 0 }, 6), null);
        assert.equal(edgeAt([cornered], { x: 50, y: 7 }, 6), null);
    });

    it("takes the nearest of two, and the one drawn later where both are as near", () => {
        const above = run("b", { x: 0, y: 0 }, { x: 300, y: 0 });
        const below = run("c", { x: 0, y: 8 }, { x: 300, y: 8 });
        assert.equal(edgeAt([above, below], { x: 50, y: 3 }, 6), above);
        assert.equal(edgeAt([above, below], { x: 50, y: 4 }, 6), below);
    });
});

describe("waypointAt", () => {
    it("names the edge and which of its corners is there", () => {
        const a = run("a", { x: 0, y: 0 }, { x: 300, y: 0 }, [
            { x: 100, y: 200 },
            { x: 150, y: 60 },
        ]);
        assert.deepEqual(waypointAt([a], { x: 152, y: 57 }, 6), {
            run: a,
            index: 1,
        });
        assert.equal(waypointAt([a], { x: 125, y: 130 }, 6), null);
    });
});

describe("crossesView", () => {
    const view = { k: 1, x: 0, y: 0, w: 400, h: 400 };

    it("keeps an edge that crosses the view with both ends outside", () => {
        assert.equal(
            crossesView(run("a", { x: -50, y: 200 }, { x: 450, y: 200 }), view),
            true,
        );
        // Both ends above the view: the corner brings the edge into it.
        assert.equal(
            crossesView(
                run("b", { x: 100, y: -300 }, { x: 300, y: -300 }, [
                    { x: 200, y: 200 },
                ]),
                view,
            ),
            true,
        );
        // A back edge runs below both its ends.
        assert.equal(
            crossesView(run("c", { x: 300, y: -20 }, { x: 100, y: -20 }), view),
            true,
        );
    });

    it("leaves out an edge that stays off one side", () => {
        assert.equal(
            crossesView(
                run("a", { x: 100, y: -300 }, { x: 300, y: -300 }),
                view,
            ),
            false,
        );
        assert.equal(
            crossesView(run("b", { x: 500, y: 100 }, { x: 900, y: 100 }), {
                ...view,
                x: -1_000,
            }),
            false,
        );
    });
});

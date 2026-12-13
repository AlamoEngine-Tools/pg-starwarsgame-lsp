// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { StoryLayoutEdgeDto } from "../../../protocol";
import {
    cornerAdded,
    cornerMoved,
    cornerRemoved,
    keepCorners,
} from "./edgeEditing";

const run = {
    start: { x: 0, y: 0 },
    end: { x: 300, y: 0 },
    merges: false,
    waypoints: [{ x: 100, y: 200 }],
};

describe("corner gestures", () => {
    it("adds a corner on the stretch it was set on, on whole units", () => {
        assert.deepEqual(cornerAdded(run, { x: 49.6, y: 0.4 }), [
            { x: 50, y: 0 },
            { x: 100, y: 200 },
        ]);
        assert.deepEqual(cornerAdded(run, { x: 150.2, y: 200 }), [
            { x: 100, y: 200 },
            { x: 150, y: 200 },
        ]);
    });

    it("moves a corner, and answers null when it stands where it was", () => {
        assert.deepEqual(cornerMoved(run.waypoints, 0, { x: 120.4, y: 90 }), [
            { x: 120, y: 90 },
        ]);
        assert.equal(cornerMoved(run.waypoints, 0, { x: 100.3, y: 200 }), null);
        assert.equal(cornerMoved(run.waypoints, 3, { x: 1, y: 1 }), null);
    });

    it("removes the corner asked for", () => {
        assert.deepEqual(
            cornerRemoved([{ x: 1, y: 1 }, ...run.waypoints], 0),
            run.waypoints,
        );
    });

    it("keeps an edge's corners under its two ends and its kind", () => {
        const kept: StoryLayoutEdgeDto[] = [];
        keepCorners(
            { keepWaypoints: (edge) => kept.push(edge) },
            { fromId: "a", toId: "b", kind: "Flag" },
            [{ x: 1, y: 2 }],
        );
        assert.deepEqual(kept, [
            {
                fromId: "a",
                toId: "b",
                kind: "Flag",
                waypoints: [{ x: 1, y: 2 }],
            },
        ]);
    });
});

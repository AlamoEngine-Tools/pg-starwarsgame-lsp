// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type Placed, placeFromNeighbours } from "./placement";

interface N {
    id: string;
    neighbours: string[];
}

/** Places `unplaced` against `placed`, a node at the midpoint of its placed neighbours. */
function place(placed: Map<string, Placed>, unplaced: N[]): void {
    placeFromNeighbours(
        unplaced,
        placed,
        (node) => {
            const known = node.neighbours
                .map((id) => placed.get(id))
                .filter((p): p is Placed => p !== undefined);
            return known.length === 0
                ? null
                : {
                      x: known.reduce((s, p) => s + p.x, 0) / known.length,
                      y:
                          known.reduce((s, p) => s + p.y, 0) / known.length +
                          100,
                  };
        },
        (node, spot) => placed.set(node.id, { ...spot, w: 20, h: 20 }),
    );
}

describe("placeFromNeighbours", () => {
    // Some unplaced nodes connect only to other unplaced ones, so one pass is not enough.
    it("places a node whose only neighbour is placed in an earlier pass", () => {
        const placed = new Map<string, Placed>([
            ["A", { x: 0, y: 0, w: 20, h: 20 }],
        ]);
        place(placed, [
            { id: "C", neighbours: ["B"] },
            { id: "B", neighbours: ["A"] },
        ]);
        assert.deepEqual(placed.get("B"), { x: 0, y: 100, w: 20, h: 20 });
        assert.deepEqual(placed.get("C"), { x: 0, y: 200, w: 20, h: 20 });
    });

    // At (0,0) it would stretch the minimap's extent and leave an empty region to pan to.
    it("puts what no neighbour reaches at the centre of the graph", () => {
        const placed = new Map<string, Placed>([
            ["A", { x: 100, y: 100, w: 20, h: 20 }],
            ["B", { x: 300, y: 100, w: 20, h: 20 }],
        ]);
        place(placed, [{ id: "O", neighbours: [] }]);
        assert.deepEqual(placed.get("O"), { x: 210, y: 110, w: 20, h: 20 });
    });

    it("leaves a node that already has a spot where it is", () => {
        const placed = new Map<string, Placed>([
            ["A", { x: 5, y: 5, w: 20, h: 20 }],
        ]);
        place(placed, [{ id: "A", neighbours: [] }]);
        assert.deepEqual(placed.get("A"), { x: 5, y: 5, w: 20, h: 20 });
    });
});

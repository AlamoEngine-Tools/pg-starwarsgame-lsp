// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { StoryLayoutEdgeDto } from "../../protocol";
import { edgeKey } from "./edgeRoute";
import { overlayWaypoints } from "./waypointOverlay";

const corners = (
    fromId: string,
    toId: string,
    ...points: [number, number][]
): StoryLayoutEdgeDto => ({
    fromId,
    toId,
    kind: "Flag",
    waypoints: points.map(([x, y]) => ({ x, y })),
});

const unsaved = (...edges: StoryLayoutEdgeDto[]) =>
    new Map(edges.map((e) => [edgeKey(e.fromId, e.toId, e.kind), e]));

const edge = (fromId: string, toId: string) => ({ fromId, toId, kind: "Flag" });

const AB = edgeKey("a", "b", "Flag");

/**
 * A corner set on an edge that was staged and not saved was gone after the next preview: the layout
 * names an edge through the saved campaign, which does not hold the edge yet, so the server kept
 * nothing and the graph message that followed carried no corner for it.
 */
describe("corners on an edge the layout does not hold yet", () => {
    it("stay on the edge through a preview that brings no corners for it", () => {
        const out = overlayWaypoints(
            [],
            unsaved(corners("a", "b", [10, 20])),
            [edge("a", "b")],
            { live: false, staged: true },
        );
        assert.deepEqual(out.shown.get(AB), [{ x: 10, y: 20 }]);
        assert.equal(out.unsaved.has(AB), true);
        assert.deepEqual(out.resend, []);
    });

    it("are sent again with the first graph that is not a preview", () => {
        const kept = corners("a", "b", [10, 20]);
        const out = overlayWaypoints([], unsaved(kept), [edge("a", "b")], {
            live: true,
            staged: false,
        });
        assert.deepEqual(out.resend, [kept]);
        assert.deepEqual(out.shown.get(AB), [{ x: 10, y: 20 }]);
        assert.equal(out.unsaved.has(AB), true);
    });

    it("are let go once the layout answers with the same corners", () => {
        const out = overlayWaypoints(
            [corners("a", "b", [10, 20])],
            unsaved(corners("a", "b", [10, 20])),
            [edge("a", "b")],
            { live: true, staged: false },
        );
        assert.equal(out.unsaved.size, 0);
        assert.deepEqual(out.resend, []);
        assert.deepEqual(out.shown.get(AB), [{ x: 10, y: 20 }]);
    });

    it("win over older corners the layout still holds", () => {
        const out = overlayWaypoints(
            [corners("a", "b", [1, 1])],
            unsaved(corners("a", "b", [10, 20])),
            [edge("a", "b")],
            { live: false, staged: true },
        );
        assert.deepEqual(out.shown.get(AB), [{ x: 10, y: 20 }]);
        assert.equal(out.unsaved.has(AB), true);
    });

    it("stay removed where the last corner was taken off and the layout still holds one", () => {
        const out = overlayWaypoints(
            [corners("a", "b", [1, 1])],
            unsaved(corners("a", "b")),
            [edge("a", "b")],
            { live: false, staged: true },
        );
        assert.equal(out.shown.has(AB), false);
        assert.equal(out.unsaved.has(AB), true);
    });

    it("wait while staged changes are open and a graph comes without the edge", () => {
        const out = overlayWaypoints(
            [],
            unsaved(corners("a", "b", [10, 20])),
            [],
            { live: true, staged: true },
        );
        assert.equal(out.shown.has(AB), false);
        assert.equal(out.unsaved.has(AB), true);
        assert.deepEqual(out.resend, []);
    });

    it("go with their edge once nothing is staged and the graph has no such edge", () => {
        const out = overlayWaypoints(
            [],
            unsaved(corners("a", "b", [10, 20])),
            [],
            { live: true, staged: false },
        );
        assert.equal(out.unsaved.size, 0);
        assert.deepEqual(out.resend, []);
    });

    it("leave the corners of other edges as the layout holds them", () => {
        const out = overlayWaypoints(
            [corners("c", "d", [5, 5])],
            unsaved(corners("a", "b", [10, 20])),
            [edge("a", "b"), edge("c", "d")],
            { live: false, staged: true },
        );
        assert.deepEqual(out.shown.get(edgeKey("c", "d", "Flag")), [
            { x: 5, y: 5 },
        ]);
    });
});

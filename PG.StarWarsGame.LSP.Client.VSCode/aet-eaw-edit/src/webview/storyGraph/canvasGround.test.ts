// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { GRID_STEP, gridOffset, gridSpacing, laneLook } from "./canvasGround";

describe("gridSpacing", () => {
    it("is one grid step at zoom 1", () => {
        assert.equal(gridSpacing(1), GRID_STEP);
    });

    it("stays between 16 and 32 screen pixels by doubling or halving the step", () => {
        for (const k of [0.01, 0.12, 0.3, 0.5, 0.79, 1, 1.5, 2, 4]) {
            const s = gridSpacing(k);
            assert.ok(s >= 16 && s < 32, `${k}: ${s}`);
            // Always a power-of-two multiple of the step, so the dots stay on the same grid.
            const ratio = Math.log2(s / (GRID_STEP * k));
            assert.ok(
                Math.abs(ratio - Math.round(ratio)) < 1e-9,
                `${k}: ${ratio}`,
            );
        }
    });
});

describe("gridOffset", () => {
    it("puts a dot on the graph's origin, whichever way the canvas is panned", () => {
        assert.equal(gridOffset(50, 20), 10);
        assert.equal(gridOffset(-50, 20), 10);
        assert.equal(gridOffset(0, 20), 0);
    });
});

describe("laneLook", () => {
    it("draws either grouping alone as tinted regions", () => {
        assert.deepEqual(laneLook(true, false), {
            thread: "region",
            chapter: null,
        });
        assert.deepEqual(laneLook(false, true), {
            thread: null,
            chapter: "region",
        });
    });

    it("draws threads as the regions and chapters as outlines over them when both are on", () => {
        assert.deepEqual(laneLook(true, true), {
            thread: "region",
            chapter: "outline",
        });
    });

    it("draws nothing with both off", () => {
        assert.deepEqual(laneLook(false, false), {
            thread: null,
            chapter: null,
        });
    });
});

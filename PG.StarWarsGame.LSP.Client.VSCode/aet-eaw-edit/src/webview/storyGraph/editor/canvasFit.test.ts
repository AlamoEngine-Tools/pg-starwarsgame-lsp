// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { fitCanvas } from "./canvasFit";

/** A canvas that records what is done to it; a size set again counts, since it wipes the canvas. */
function fakeCanvas(width: number, height: number, withContext = true) {
    const calls: string[] = [];
    let w = width;
    let h = height;
    const ctx = {
        setTransform: (...args: number[]) =>
            calls.push(`transform ${args.join(",")}`),
        clearRect: (...args: number[]) => calls.push(`clear ${args.join(",")}`),
    };
    const canvas = {
        get width() {
            return w;
        },
        set width(value: number) {
            calls.push(`width ${value}`);
            w = value;
        },
        get height() {
            return h;
        },
        set height(value: number) {
            calls.push(`height ${value}`);
            h = value;
        },
        getContext: () => (withContext ? ctx : null),
    } as unknown as HTMLCanvasElement;
    return { canvas, calls, ctx };
}

describe("fitCanvas", () => {
    it("sizes the canvas to its box at the pixel ratio and clears it for a frame in CSS pixels", () => {
        const { canvas, calls, ctx } = fakeCanvas(10, 10);
        const fit = fitCanvas(
            canvas,
            { clientWidth: 200, clientHeight: 100 },
            2,
        );
        assert.deepEqual(fit, { ctx, w: 200, h: 100 });
        assert.deepEqual(calls, [
            "width 400",
            "height 200",
            "transform 2,0,0,2,0,0",
            "clear 0,0,200,100",
        ]);
    });

    // Setting a size wipes the canvas and its state, even to the same value.
    it("leaves a canvas of the right size alone", () => {
        const { canvas, calls } = fakeCanvas(400, 200);
        fitCanvas(canvas, { clientWidth: 200, clientHeight: 100 }, 2);
        assert.deepEqual(calls, ["transform 2,0,0,2,0,0", "clear 0,0,200,100"]);
    });

    it("is null without a 2D context", () => {
        const { canvas } = fakeCanvas(10, 10, false);
        assert.equal(
            fitCanvas(canvas, { clientWidth: 1, clientHeight: 1 }, 1),
            null,
        );
    });
});

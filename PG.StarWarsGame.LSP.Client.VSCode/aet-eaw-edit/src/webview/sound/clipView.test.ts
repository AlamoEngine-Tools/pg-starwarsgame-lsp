// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    alignedViews,
    drawnFraction,
    mapWindow,
    MIN_SPAN,
    rangePeaks,
    scrollTo,
    secondsAt,
    viewFraction,
    viewFromMap,
    viewTicks,
    wholeView,
    zoomBy,
    zoomLabel,
} from "./clipView";

describe("clip views", () => {
    it("starts a clip whole: from its start, as wide as it is long", () => {
        assert.deepEqual(wholeView(1.82), { start: 0, span: 1.82 });
    });

    it("puts every clip on the longest one's axis when the view is reset", () => {
        assert.deepEqual(alignedViews([1.82, 0.94, 2.4]), [
            { start: 0, span: 2.4 },
            { start: 0, span: 2.4 },
            { start: 0, span: 2.4 },
        ]);
    });

    it("zooms in about a moment, which stays where it stood on the stage", () => {
        // 1 s stood a quarter of the way across a 4 s view; after 2x it still does.
        const view = zoomBy({ start: 0, span: 4 }, 2, 1, 4);
        assert.deepEqual(view, { start: 0.5, span: 2 });
        assert.equal(viewFraction(view, 1), 0.25);
    });

    it("zooms out no further than the whole clip, and keeps the view inside it", () => {
        assert.deepEqual(zoomBy({ start: 3, span: 1 }, 0.25, 3.5, 4), {
            start: 0,
            span: 4,
        });
    });

    it("keeps a reset clip on the shared axis when zoomed out, and zooms it in from there", () => {
        assert.deepEqual(zoomBy({ start: 0, span: 2.4 }, 0.5, 0, 0.94), {
            start: 0,
            span: 2.4,
        });
        assert.deepEqual(zoomBy({ start: 0, span: 2.4 }, 2, 0, 0.94), {
            start: 0,
            span: 0.94,
        });
    });

    it("zooms in no closer than the narrowest span", () => {
        const view = zoomBy({ start: 0, span: 0.02 }, 8, 0.01, 1);
        assert.equal(view.span, MIN_SPAN);
    });

    it("scrolls inside the clip, never before its start or past its end", () => {
        assert.deepEqual(scrollTo({ start: 1, span: 1 }, -0.5, 4), {
            start: 0,
            span: 1,
        });
        assert.deepEqual(scrollTo({ start: 1, span: 1 }, 3.6, 4), {
            start: 3,
            span: 1,
        });
    });

    it("says the zoom as the whole clip over the part shown", () => {
        assert.equal(zoomLabel({ start: 0, span: 4 }, 4), "1x");
        assert.equal(zoomLabel({ start: 1, span: 1 }, 4), "4x");
        assert.equal(zoomLabel({ start: 0, span: 2 }, 3), "1.5x");
        assert.equal(zoomLabel({ start: 0, span: 2.4 }, 0.94), "1x");
    });
});

describe("the map", () => {
    it("places the window over the part shown, as fractions of the whole clip", () => {
        assert.deepEqual(mapWindow({ start: 1, span: 1 }, 4), {
            left: 0.25,
            width: 0.25,
        });
    });

    it("covers the whole map for a clip shown whole or on a longer axis", () => {
        assert.deepEqual(mapWindow({ start: 0, span: 2.4 }, 0.94), {
            left: 0,
            width: 1,
        });
    });

    it("turns a window dragged on the map back into a view", () => {
        assert.deepEqual(viewFromMap(0.5, 0.75, 4), { start: 2, span: 1 });
    });

    it("keeps a window dragged too narrow at the narrowest span", () => {
        const view = viewFromMap(0.5, 0.5, 1);
        assert.equal(view.span, MIN_SPAN);
        assert.equal(view.start, 0.5);
    });
});

describe("the stage over a view", () => {
    it("draws sound across only the part of the width the clip reaches", () => {
        assert.equal(drawnFraction({ start: 0, span: 2 }, 1), 0.5);
        assert.equal(drawnFraction({ start: 0, span: 1 }, 4), 1);
        assert.equal(drawnFraction({ start: 2, span: 1 }, 1), 0);
    });

    it("turns a press on the stage into a moment of the clip, inside it", () => {
        assert.equal(secondsAt({ start: 1, span: 2 }, 0.5, 4), 2);
        assert.equal(secondsAt({ start: 0, span: 2.4 }, 1, 0.94), 0.94);
    });

    it("places a moment on the stage, or nowhere when it is outside the view", () => {
        assert.equal(viewFraction({ start: 1, span: 2 }, 2), 0.5);
        assert.equal(viewFraction({ start: 1, span: 2 }, 0.5), null);
        assert.equal(viewFraction({ start: 1, span: 2 }, 3.5), null);
    });

    it("marks the ruler inside the view only, at a round step", () => {
        const ticks = viewTicks({ start: 1, span: 1 }, 800);
        assert.equal(ticks[0].at, 1);
        assert.equal(ticks[ticks.length - 1].at, 2);
        assert.ok(ticks.every((t) => t.at >= 1 && t.at <= 2));
        assert.equal(ticks[1].label, "1.1 s");
    });

    it("draws the peaks of the part shown, and none past the clip's end", () => {
        const rate = 10;
        const samples = Float32Array.from(
            { length: 40 },
            (_, i) => (i % 10) / 10,
        );
        // Seconds 1 to 3 of a 4 s clip, over 4 columns: each column half a second.
        const part = rangePeaks(samples, rate, { start: 1, span: 2 }, 4);
        assert.equal(part.length, 8);
        assert.equal(part[0], 0);
        assert.equal(part[1], Math.fround(0.4));
        // A view twice the clip's length fills half the columns and leaves the rest empty.
        const longer = rangePeaks(samples, rate, { start: 0, span: 8 }, 4);
        assert.equal(longer.length, 4);
    });
});

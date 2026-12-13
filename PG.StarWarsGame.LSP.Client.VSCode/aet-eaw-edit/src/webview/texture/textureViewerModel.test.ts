// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    ALL_CHANNELS,
    channelDraw,
    factsLine,
    fitZoom,
    layoutOf,
    mipLevels,
    texelAt,
    texelReadout,
    zoomPercent,
} from "./textureViewerModel";

const facts = {
    width: 64,
    height: 32,
    format: "DDS - DXT5",
    mips: 7,
    alpha: true,
};

describe("mipLevels", () => {
    it("halves each level down to one texel, never below it", () => {
        assert.deepEqual(
            mipLevels(facts).map((l) => [l.level, l.width, l.height]),
            [
                [0, 64, 32],
                [1, 32, 16],
                [2, 16, 8],
                [3, 8, 4],
                [4, 4, 2],
                [5, 2, 1],
                [6, 1, 1],
            ],
        );
    });

    it("lists the one level of a file that ships no chain", () => {
        assert.deepEqual(mipLevels({ ...facts, mips: 1 }), [
            { level: 0, width: 64, height: 32 },
        ]);
    });
});

describe("channelDraw", () => {
    it("draws every channel over the ground", () => {
        assert.deepEqual(channelDraw(ALL_CHANNELS), {
            mask: [1, 1, 1],
            alpha: "blend",
        });
    });

    it("masks the colour channels switched off", () => {
        assert.deepEqual(channelDraw({ ...ALL_CHANNELS, g: false, b: false }), {
            mask: [1, 0, 0],
            alpha: "blend",
        });
    });

    it("draws the picture opaque with alpha off", () => {
        assert.deepEqual(channelDraw({ ...ALL_CHANNELS, a: false }), {
            mask: [1, 1, 1],
            alpha: "ignore",
        });
    });

    it("draws alpha alone as grey", () => {
        assert.deepEqual(
            channelDraw({ r: false, g: false, b: false, a: true }),
            { mask: [0, 0, 0], alpha: "grey" },
        );
    });
});

describe("fitZoom and layoutOf", () => {
    const level = { level: 0, width: 64, height: 32 };
    const box = { width: 640, height: 480 };

    it("fits the whole level, in device pixels a texel", () => {
        assert.equal(fitZoom(level, false, box, 1), 10);
        assert.equal(fitZoom(level, false, box, 2), 20);
        assert.equal(fitZoom(level, true, box, 1), 5);
    });

    it("centres the picture and moves it by the pan", () => {
        assert.deepEqual(layoutOf(level, false, 4, { x: 0, y: 0 }, box, 2), {
            scale: 2,
            width: 128,
            height: 64,
            left: 256,
            top: 208,
        });
        assert.deepEqual(
            layoutOf(level, true, 2, { x: 10, y: -5 }, box, 1).left,
            (640 - 256) / 2 + 10,
        );
    });

    it("finds the texel under a point, and none outside the picture", () => {
        const layout = layoutOf(level, false, 4, { x: 0, y: 0 }, box, 2);
        assert.deepEqual(texelAt({ x: 256, y: 208 }, layout, level, false), {
            x: 0,
            y: 0,
        });
        assert.deepEqual(texelAt({ x: 383, y: 271 }, layout, level, false), {
            x: 63,
            y: 31,
        });
        assert.equal(texelAt({ x: 255, y: 208 }, layout, level, false), null);
        assert.equal(texelAt({ x: 384, y: 208 }, layout, level, false), null);
    });

    it("wraps the texel of a tiled picture back into the level", () => {
        const layout = layoutOf(level, true, 2, { x: 0, y: 0 }, box, 1);
        assert.deepEqual(
            texelAt(
                { x: layout.left + 64 * 2 + 3 * 2, y: layout.top + 32 * 2 + 1 },
                layout,
                level,
                true,
            ),
            { x: 3, y: 0 },
        );
    });
});

describe("readouts", () => {
    it("says a level's facts on one line", () => {
        assert.equal(
            factsLine(facts),
            "64 x 32 - DDS - DXT5 - 7 mips - Alpha channel",
        );
        assert.equal(
            factsLine({ ...facts, mips: 1, alpha: false, format: "TGA" }),
            "64 x 32 - TGA - 1 mip - No alpha channel",
        );
        assert.equal(
            factsLine({ ...facts, alpha: null, format: "DDS - DX10" }),
            "64 x 32 - DDS - DX10 - 7 mips",
        );
    });

    it("says a texel's place, colour and alpha in hex", () => {
        assert.equal(
            texelReadout({ x: 412, y: 306 }, [142, 149, 156, 255]),
            "412, 306 - 8E959C - A FF",
        );
        assert.equal(
            texelReadout({ x: 0, y: 1 }, [0, 10, 255, 7]),
            "0, 1 - 000AFF - A 07",
        );
    });

    it("says a zoom in percent of a device pixel a texel", () => {
        assert.equal(zoomPercent(1), "100%");
        assert.equal(zoomPercent(2.4), "240%");
        assert.equal(zoomPercent(0.125), "13%");
    });
});

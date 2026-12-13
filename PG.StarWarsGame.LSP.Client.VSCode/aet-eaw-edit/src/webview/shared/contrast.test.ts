// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    contrastRatio,
    mixColours,
    mixedTowards,
    over,
    parseColour,
} from "./contrast";

const rgb = (r: number, g: number, b: number) => ({ r, g, b });

describe("contrastRatio", () => {
    it("gives the WCAG extremes", () => {
        assert.ok(
            Math.abs(contrastRatio(rgb(255, 255, 255), rgb(0, 0, 0)) - 21) <
                0.01,
        );
        assert.equal(contrastRatio(rgb(50, 50, 50), rgb(50, 50, 50)), 1);
    });

    it("does not care which colour is given first", () => {
        const a = contrastRatio(rgb(20, 40, 60), rgb(200, 200, 200));
        const b = contrastRatio(rgb(200, 200, 200), rgb(20, 40, 60));

        assert.ok(Math.abs(a - b) < 1e-9);
    });

    // The grey WCAG's own material gives as the lightest that still reads on white.
    it("puts #767676 on white just above 4.5", () => {
        const ratio = contrastRatio(rgb(0x76, 0x76, 0x76), rgb(255, 255, 255));

        assert.ok(ratio > 4.5 && ratio < 4.6, String(ratio));
    });
});

describe("parseColour", () => {
    it("reads the hex forms a stylesheet and the editor write", () => {
        assert.deepEqual(parseColour("#1e1e1e"), {
            r: 30,
            g: 30,
            b: 30,
            alpha: 1,
        });
        assert.deepEqual(parseColour("#fff"), {
            r: 255,
            g: 255,
            b: 255,
            alpha: 1,
        });
        assert.deepEqual(parseColour(" #FFCC00 "), {
            r: 255,
            g: 204,
            b: 0,
            alpha: 1,
        });
    });

    it("reads the coverage of an eight-digit hex colour", () => {
        const colour = parseColour("#0a0a0a66");

        assert.equal(colour?.r, 10);
        assert.ok(Math.abs((colour?.alpha ?? 0) - 0.4) < 1e-9);
    });

    it("reads rgb() and rgba() as the editor writes a translucent colour", () => {
        assert.deepEqual(parseColour("rgb(1, 2, 3)"), {
            r: 1,
            g: 2,
            b: 3,
            alpha: 1,
        });
        assert.deepEqual(parseColour("rgba(204, 204, 204, 0.7)"), {
            r: 204,
            g: 204,
            b: 204,
            alpha: 0.7,
        });
    });

    it("answers null for anything it cannot read, never a default colour", () => {
        for (const text of [
            "",
            "red",
            "var(--colour-ink)",
            "#12345",
            "rgb(1, 2)",
        ]) {
            assert.equal(parseColour(text), null, text);
        }
    });
});

describe("over", () => {
    it("mixes by the top colour's coverage", () => {
        assert.deepEqual(
            over({ r: 255, g: 255, b: 255, alpha: 0.5 }, rgb(0, 0, 0)),
            rgb(127.5, 127.5, 127.5),
        );
    });

    it("is the top colour when it covers everything and the bottom when it covers nothing", () => {
        assert.deepEqual(
            over({ r: 10, g: 20, b: 30, alpha: 1 }, rgb(200, 200, 200)),
            rgb(10, 20, 30),
        );
        assert.deepEqual(
            over({ r: 10, g: 20, b: 30, alpha: 0 }, rgb(200, 200, 200)),
            rgb(200, 200, 200),
        );
    });
});

describe("mixColours", () => {
    it("takes the first colour's share and the rest of the second", () => {
        assert.deepEqual(
            mixColours(
                { r: 255, g: 255, b: 255, alpha: 1 },
                { r: 0, g: 0, b: 0, alpha: 1 },
                0.25,
            ),
            { r: 63.75, g: 63.75, b: 63.75, alpha: 1 },
        );
    });

    // As color-mix(in srgb) does: a colour that covers nothing adds no colour, only less coverage.
    it("weighs each colour by what it covers", () => {
        assert.deepEqual(
            mixColours(
                { r: 255, g: 255, b: 255, alpha: 1 },
                { r: 0, g: 0, b: 0, alpha: 0 },
                0.5,
            ),
            { r: 255, g: 255, b: 255, alpha: 0.5 },
        );
    });
});

describe("mixedTowards", () => {
    it("mixes a share of one colour into another, as text a stylesheet and a canvas take", () => {
        assert.deepEqual(parseColour(mixedTowards("#000000", "#ffffff", 10)), {
            r: 25.5,
            g: 25.5,
            b: 25.5,
            alpha: 1,
        });
    });

    it("leaves a colour it cannot read as it is", () => {
        assert.equal(mixedTowards("inherit", "#ffffff", 10), "inherit");
        assert.equal(mixedTowards("#000000", "", 10), "#000000");
    });
});

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    HEAT_FRAGMENT_SHADER,
    QUAD_FRAGMENT_SHADER,
    QUAD_VERTEX_SHADER,
} from "./particleShaders";

// A value handed from the vertices to a pixel arrives interpolated, and the same number at every
// corner does not come out exact: frame 2 of a 2x2 sheet reached some pixels as 1.99999, which is
// row 0 and a column just short of 2 - the sheet's whole first quarter in place of its third frame.
// Seen on a mod's Star Destroyer, whose engine sheet holds four small sprites in that quarter. The
// frame is exact only where a vertex reads it, so the cell is picked there.
describe("the sprite shaders", () => {
    it("pick the sheet's cell at the vertex, from the frame rounded to a whole number", () => {
        assert.match(QUAD_VERTEX_SHADER, /varying vec2 vCell;/);
        assert.match(
            QUAD_VERTEX_SHADER,
            /floor\(mod\(iFrame, uColumns \* uColumns\) \+ 0\.5\)/,
        );
    });

    for (const [name, shader] of [
        ["colour", QUAD_FRAGMENT_SHADER],
        ["heat", HEAT_FRAGMENT_SHADER],
    ] as const) {
        it(`read the cell in the ${name} pixel shader, which does no frame arithmetic`, () => {
            assert.doesNotMatch(shader, /vFrame|mod\(|floor\(/);
            assert.match(shader, /texture2D\(uMap, vCell \+ vUv \* cell\)/);
        });

        // A program whose two shaders declare one uniform at two precisions does not link, and a
        // vertex shader's floats are highp unless it says otherwise.
        it(`declare each uniform shared with the ${name} pixel shader at its precision`, () => {
            const fragment = uniformsOf(shader, defaultPrecisionOf(shader));
            for (const [uniform, precision] of uniformsOf(
                QUAD_VERTEX_SHADER,
                "highp",
            )) {
                if (fragment.has(uniform)) {
                    assert.equal(precision, fragment.get(uniform), uniform);
                }
            }
        });
    }
});

/** The precision a shader's floats have where a declaration names none. */
function defaultPrecisionOf(shader: string): string {
    return (
        /precision\s+(lowp|mediump|highp)\s+float;/.exec(shader)?.[1] ?? "highp"
    );
}

/** Each float uniform a shader declares, with the precision it has there. */
function uniformsOf(shader: string, fallback: string): Map<string, string> {
    const declared = new Map<string, string>();
    for (const [, precision, name] of shader.matchAll(
        /uniform\s+(?:(lowp|mediump|highp)\s+)?float\s+(\w+);/g,
    )) {
        declared.set(name, precision ?? fallback);
    }

    return declared;
}

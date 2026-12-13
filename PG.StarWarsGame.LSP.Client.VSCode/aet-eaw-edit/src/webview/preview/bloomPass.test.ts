// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import * as THREE from "three";

import {
    type BloomParameters,
    bloomParametersFrom,
    BloomPass,
    blurDelta,
    brightPass,
} from "./bloomPass";

/** Values of this test's own. The shipped ones live in the reader's copy of the effect alone. */
const PARAMETERS: BloomParameters = { cutoff: 0.8, strength: 0.4, size: 2 };

describe("bloomParametersFrom", () => {
    const declared = (names: readonly string[]): string =>
        names.map((name, i) => `float ${name} = 0.${i + 2}f;`).join("\n");

    it("reads the three values the effect declares", () => {
        assert.deepEqual(
            bloomParametersFrom(
                declared(["BloomCutoff", "BloomStrength", "BloomSize"]),
            ),
            { cutoff: 0.2, strength: 0.3, size: 0.4 },
        );
    });

    it("answers nothing when the effect leaves one out", () => {
        assert.equal(
            bloomParametersFrom(declared(["BloomCutoff", "BloomSize"])),
            null,
        );
    });
});

describe("brightPass", () => {
    it("leaves a pixel above the cutoff as it is", () => {
        assert.equal(brightPass(0.9, 0.8), 0.9);
    });

    it("fades a pixel below the cutoff instead of dropping it", () => {
        const dim = brightPass(0.4, 0.8);
        const near = brightPass(0.75, 0.8);

        assert.ok(dim > 0 && dim < 0.05, String(dim));
        assert.ok(near > dim && near < 0.75, String(near));
    });
});

describe("blurDelta", () => {
    it("grows with the size the effect declares", () => {
        assert.ok(
            Math.abs(blurDelta(0, 800, 2) - 2 * blurDelta(0, 800, 1)) < 1e-12,
        );
    });

    it("widens with each iteration by the same step", () => {
        const first = blurDelta(1, 800, 2) - blurDelta(0, 800, 2);
        const second = blurDelta(2, 800, 2) - blurDelta(1, 800, 2);

        assert.ok(first > 0);
        assert.ok(Math.abs(first - second) < 1e-12);
    });

    it("is measured in texture coordinates, so it halves when the buffer doubles", () => {
        assert.ok(
            Math.abs(blurDelta(3, 1600, 2) - blurDelta(3, 800, 2) / 2) < 1e-12,
        );
    });
});

describe("BloomPass", () => {
    /** A renderer that records each full-screen draw: into which buffer, at what size. */
    const recording = () => {
        const draws: string[] = [];
        const strengths: number[] = [];
        let target: THREE.WebGLRenderTarget | null = null;
        const renderer = {
            autoClear: true,
            getDrawingBufferSize: (size: THREE.Vector2) => size.set(800, 400),
            setRenderTarget: (into: THREE.WebGLRenderTarget | null) => {
                target = into;
            },
            render: (scene: THREE.Scene) => {
                draws.push(
                    target === null
                        ? "canvas"
                        : `${target.width}x${target.height}`,
                );
                const material = (scene.children[0] as THREE.Mesh)
                    .material as THREE.ShaderMaterial;
                if (material.uniforms.uStrength !== undefined) {
                    strengths.push(material.uniforms.uStrength.value as number);
                }
            },
        };
        return {
            renderer: renderer as unknown as THREE.WebGLRenderer,
            draws,
            strengths,
        };
    };

    // #418, measured in the game (FoC x64, 2024 release): four ping-pong blur passes at a quarter of
    // the frame's resolution, between the bright filter and the combine.
    it("blurs in four passes at quarter resolution", () => {
        const { renderer, draws } = recording();

        new BloomPass().render(renderer, new THREE.Texture(), PARAMETERS);

        assert.deepEqual(draws, [
            "200x100",
            "200x100",
            "200x100",
            "200x100",
            "200x100",
            "canvas",
        ]);
    });

    it("adds the blur back at the strength it is handed, frame by frame", () => {
        const { renderer, strengths } = recording();
        const pass = new BloomPass();

        pass.render(renderer, new THREE.Texture(), PARAMETERS);
        pass.render(renderer, new THREE.Texture(), {
            ...PARAMETERS,
            strength: 0.7,
        });

        assert.deepEqual(strengths, [0.4, 0.7]);
    });
});

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The game's bloom, as the last link of the frame's pass chain.
//
// Three steps over the finished frame, the structure AloViewer runs too:
//
//   1. BRIGHT FILTER. Not a threshold: below the cutoff a pixel fades out on a steep curve that
//      keeps the near-white and crushes everything else, smoothly. This replaced three's
//      `UnrealBloomPass`, whose hard threshold switches a hull on at an edge.
//   2. BLUR, ping-ponged between two buffers with the reach widening each time.
//   3. COMBINE, blended over the frame so that it rolls off as the destination approaches white
//      instead of clipping the way a plain add does.
//
// How strong each step is belongs to the effect the game draws bloom with, and is read from the
// reader's own copy of it at run time (#418): no value of the effect's is kept here, and without a
// copy there is no bloom.
//
// It works in GAMMA space, on the frame exactly as the canvas drew it, because the engine composites
// through plain `D3DFMT_A8R8G8B8` surfaces and has no colour management anywhere. Nothing here
// decodes or encodes: the combine draws OVER the scene already on the canvas, so the base image is
// never resampled and cannot come back subtly different.

import * as THREE from "three";

import { collectUniformDefaults } from "./fx/semantics";

/** The effect the game draws bloom with, fetched from the reader's own shader copy. */
export const BLOOM_EFFECT = "SceneBloom.fx";

/** What the bloom draws with, as {@link BLOOM_EFFECT} declares it. */
export interface BloomParameters {
    /** The luminance above which a pixel passes the bright filter untouched. */
    cutoff: number;
    /** How much of the blurred picture is added back. */
    strength: number;
    /** The blur's reach, in half-texels, before it widens. */
    size: number;
}

/** The values the effect's source declares, or null when one of them is not there. */
export function bloomParametersFrom(source: string): BloomParameters | null {
    const declared = collectUniformDefaults(source);
    const cutoff = declared.get("BloomCutoff")?.[0];
    const strength = declared.get("BloomStrength")?.[0];
    const size = declared.get("BloomSize")?.[0];

    return cutoff === undefined || strength === undefined || size === undefined
        ? null
        : { cutoff, strength, size };
}

/**
 * How many times the blur is ping-ponged, and how far down the buffers are scaled.
 *
 * The game's: measured in the game (FoC x64, 2024 release), four ping-pong passes between two
 * buffers at a quarter of the frame's resolution. AloViewer runs the steps once each straight onto
 * the back buffer.
 */
const ITERATIONS = 4;

/** Buffer scale for the blur chain. Quarter resolution, which is also four times the reach. */
const DOWNSAMPLE = 4;

/**
 * The bright filter's response to one channel.
 *
 * Exported for its tests: the curve IS the effect, and it is worth being able to state what a given
 * pixel contributes without a GPU in the room.
 */
export function brightPass(value: number, cutoff: number): number {
    return value > cutoff ? value : value ** 5;
}

/**
 * How far one blur tap sits from the centre, in texture coordinates: the declared reach in
 * half-texels of a buffer `size` pixels wide, one step further out on each iteration.
 */
export function blurDelta(
    iteration: number,
    size: number,
    reach: number,
): number {
    return (reach * (1 + 2 * iteration)) / (2 * Math.max(1, size));
}

const QUAD_VERTEX_SHADER = `
varying vec2 vUv;

void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const BRIGHT_FRAGMENT_SHADER = `
precision mediump float;

varying vec2 vUv;

uniform sampler2D tScene;
uniform float uCutoff;

void main() {
    vec4 texel = texture2D(tScene, vUv);

    // Rec. 601 luma. Alpha stays out of it, however the frame buffer was cleared.
    float luminance = dot(texel.rgb, vec3(0.299, 0.587, 0.114));

    vec3 crushed = texel.rgb * texel.rgb * texel.rgb * texel.rgb * texel.rgb;

    gl_FragColor = vec4(luminance > uCutoff ? texel.rgb : crushed, 1.0);
}
`;

const BLUR_FRAGMENT_SHADER = `
precision mediump float;

varying vec2 vUv;

uniform sampler2D tScene;
uniform vec2 uDelta;

void main() {
    // The four corners of a square, averaged.
    vec4 sum = texture2D(tScene, vUv + uDelta);
    sum += texture2D(tScene, vUv - uDelta);
    sum += texture2D(tScene, vUv + vec2(uDelta.x, -uDelta.y));
    sum += texture2D(tScene, vUv - vec2(uDelta.x, -uDelta.y));

    gl_FragColor = sum * 0.25;
}
`;

const COMBINE_FRAGMENT_SHADER = `
precision mediump float;

varying vec2 vUv;

uniform sampler2D tScene;
uniform float uStrength;

void main() {
    gl_FragColor = vec4(uStrength * texture2D(tScene, vUv).rgb, 1.0);
}
`;

/**
 * Bloom over an already-composited frame.
 *
 * Deliberately takes a TEXTURE rather than a scene: what it blooms may be the plain render or the
 * heat-bent composite, and it must not care which. It also assumes that frame is still on the
 * canvas, because the combine pass blends over it rather than redrawing it.
 */
export class BloomPass {
    /** The two buffers the blur ping-pongs between. */
    private targets: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] | null =
        null;

    private readonly bright: THREE.ShaderMaterial;
    private readonly blur: THREE.ShaderMaterial;
    private readonly combine: THREE.ShaderMaterial;

    private readonly quad: THREE.Scene;
    private readonly quadCamera = new THREE.Camera();
    private readonly mesh: THREE.Mesh;

    /** Reused so a frame allocates nothing. */
    private readonly size = new THREE.Vector2();

    constructor() {
        const flat = { depthTest: false, depthWrite: false };

        this.bright = new THREE.ShaderMaterial({
            ...flat,
            uniforms: {
                tScene: { value: null },
                uCutoff: { value: 0 },
            },
            vertexShader: QUAD_VERTEX_SHADER,
            fragmentShader: BRIGHT_FRAGMENT_SHADER,
        });

        this.blur = new THREE.ShaderMaterial({
            ...flat,
            uniforms: {
                tScene: { value: null },
                uDelta: { value: new THREE.Vector2() },
            },
            vertexShader: QUAD_VERTEX_SHADER,
            fragmentShader: BLUR_FRAGMENT_SHADER,
        });

        // Added in full and the canvas kept by what is left to white, which is why this can go
        // straight over the canvas without blowing the highlights to flat white.
        this.combine = new THREE.ShaderMaterial({
            ...flat,
            uniforms: {
                tScene: { value: null },
                uStrength: { value: 0 },
            },
            vertexShader: QUAD_VERTEX_SHADER,
            fragmentShader: COMBINE_FRAGMENT_SHADER,
            transparent: true,
            blending: THREE.CustomBlending,
            blendSrc: THREE.OneFactor,
            blendDst: THREE.OneMinusSrcColorFactor,
            blendSrcAlpha: THREE.ZeroFactor,
            blendDstAlpha: THREE.OneFactor,
        });

        this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bright);
        this.quad = new THREE.Scene();
        this.quad.add(this.mesh);
    }

    /** Blooms `frame` onto the canvas, over the picture already there. */
    render(
        renderer: THREE.WebGLRenderer,
        frame: THREE.Texture,
        parameters: BloomParameters,
    ): void {
        this.bright.uniforms.uCutoff.value = parameters.cutoff;
        this.combine.uniforms.uStrength.value = parameters.strength;

        // The combine pass ADDS to what is on the canvas, so the canvas must survive being drawn
        // to. Three clears before every render by default, which wiped the scene and left the
        // faint bloom ghost on its own - the picture simply disappeared the moment bloom was
        // switched on. Every quad here covers its whole target, so nothing wants a clear anyway.
        const autoClear = renderer.autoClear;
        renderer.autoClear = false;

        renderer.getDrawingBufferSize(this.size);
        const width = Math.max(1, Math.floor(this.size.x / DOWNSAMPLE));
        const height = Math.max(1, Math.floor(this.size.y / DOWNSAMPLE));
        const [a, b] = this.buffers(width, height);

        // 1. The hotspots, pulled out of the frame.
        this.draw(renderer, this.bright, frame, a);

        // 2. Blurred, ping-ponging, with the square widening on each pass.
        let read = a;
        let write = b;

        for (let i = 0; i < ITERATIONS; i++) {
            (this.blur.uniforms.uDelta.value as THREE.Vector2).set(
                blurDelta(i, width, parameters.size),
                blurDelta(i, height, parameters.size),
            );

            this.draw(renderer, this.blur, read.texture, write);
            [read, write] = [write, read];
        }

        // 3. Added back over the frame, which is still on the canvas.
        this.draw(renderer, this.combine, read.texture, null);

        renderer.autoClear = autoClear;
    }

    dispose(): void {
        for (const target of this.targets ?? []) {
            target.dispose();
        }

        this.targets = null;
        this.bright.dispose();
        this.blur.dispose();
        this.combine.dispose();
        this.mesh.geometry.dispose();
    }

    private draw(
        renderer: THREE.WebGLRenderer,
        material: THREE.ShaderMaterial,
        source: THREE.Texture,
        into: THREE.WebGLRenderTarget | null,
    ): void {
        material.uniforms.tScene.value = source;
        this.mesh.material = material;

        renderer.setRenderTarget(into);
        renderer.render(this.quad, this.quadCamera);
        renderer.setRenderTarget(null);
    }

    /**
     * The ping-pong pair, built on first use and resized with the canvas.
     *
     * Plain eight-bit buffers with no colour space, because the whole chain works on the frame as
     * the canvas drew it - see the note at the top. `LinearFilter` matters: the taps sit fractions
     * of a texel apart, so nearest sampling would collapse the blur to a copy.
     */
    private buffers(
        width: number,
        height: number,
    ): [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] {
        if (this.targets === null) {
            const make = (): THREE.WebGLRenderTarget => {
                const target = new THREE.WebGLRenderTarget(width, height, {
                    minFilter: THREE.LinearFilter,
                    magFilter: THREE.LinearFilter,
                    depthBuffer: false,
                });

                // CLAMP on both axes: a tap that wrapped would drag a hotspot from one edge of the
                // screen to the other.
                target.texture.wrapS = THREE.ClampToEdgeWrapping;
                target.texture.wrapT = THREE.ClampToEdgeWrapping;

                return target;
            };

            this.targets = [make(), make()];
        } else if (
            this.targets[0].width !== width ||
            this.targets[0].height !== height
        ) {
            for (const target of this.targets) {
                target.setSize(width, height);
            }
        }

        return this.targets;
    }
}

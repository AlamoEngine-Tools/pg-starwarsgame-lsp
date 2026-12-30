// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The programs the preview draws particles with, and what each Alamo blend mode is in three.js.

import * as THREE from "three";

/** The blend state one Alamo mode needs, as three.js expresses it. */
export interface ParticleBlend {
    blending: THREE.Blending;
    depthWrite: boolean;
    /**
     * Whether the blend factors scale this mode's output by its own alpha.
     *
     * Only the `SRCALPHA` family does. The shader needs to know because it decides when a pixel
     * contributes nothing and can be discarded - on an additive sprite that is a question about
     * BRIGHTNESS, and testing alpha there throws away the whole effect.
     */
    alphaGated: boolean;
    /** `AlphaRef`, as a 0..1 threshold. Zero when the mode does not test alpha. */
    alphaTest: number;
    blendSrc?: THREE.BlendingSrcFactor;
    blendDst?: THREE.BlendingDstFactor;
    blendSrcAlpha?: THREE.BlendingSrcFactor;
    blendDstAlpha?: THREE.BlendingDstFactor;
}

/** `PrimParticleBumpAlpha.fx`: `AlphaTestEnable = TRUE; AlphaRef = 0x08`. */
const BUMP_ALPHA_REF = 8 / 255;

/**
 * How an Alamo blend mode maps onto what three.js can express.
 *
 * Read straight off the shipped `Engine/Prim*.fx` passes, which are the only authority on this - the
 * emitter names a blend MODE and the engine picks the shader from a table
 * (`engine_render.cpp:28-41`). Guessing from the mode's name cost three visible defects:
 *
 *   - Additive is `ONE / ONE`. Alpha does not scale it at all, and the emitters know it: Boba Fett's
 *     jetpack authors an alpha track of ZERO and is meant to be a bright orange flame. Blending it
 *     `SRC_ALPHA / ONE` drew nothing whatsoever, and his flamethrower (alpha 0.118) came out as a
 *     ghost. That is 588 of the corpus's 1019 emitters reading their brightness off the wrong
 *     channel.
 *   - Inverse is `ZERO / SRCCOLOR`, a multiply. It was mapped to three's SubtractiveBlending.
 *   - The alpha family is `SRCALPHA / INVSRCALPHA`, and the fragment shader was ALSO premultiplying
 *     by alpha, applying it twice.
 *
 * The alpha factors are spelled out everywhere rather than left to three's presets, which apply the
 * colour factors to alpha too. The canvas is created with `alpha: true` and composited over the
 * page, so accumulating alpha saturates the region to opaque and reveals the renderer's black clear
 * colour - a bright fireball came out ringed by dark squares, one per sprite quad.
 */
export function blendingFor(mode: string): ParticleBlend {
    const base = {
        blending: THREE.CustomBlending,
        depthWrite: false,
        alphaTest: 0,
    } as const;

    switch (mode) {
        // PrimAdditive.fx, PrimDepthSpriteAdditive.fx
        case "Additive":
        case "DepthAdditive":
            return {
                ...base,
                alphaGated: false,
                blendSrc: THREE.OneFactor,
                blendDst: THREE.OneFactor,
                blendSrcAlpha: THREE.ZeroFactor,
                blendDstAlpha: THREE.OneFactor,
            };

        // PrimModulate.fx, PrimDepthSpriteModulate.fx - a multiply, which darkens.
        case "Inverse":
        case "DepthInverse":
        case "StencilDarken":
        case "StencilDarkenBlur":
            return {
                ...base,
                alphaGated: false,
                blendSrc: THREE.ZeroFactor,
                blendDst: THREE.SrcColorFactor,
                blendSrcAlpha: THREE.ZeroFactor,
                blendDstAlpha: THREE.OneFactor,
            };

        // PrimDecalBumpAlpha.fx - `DESTCOLOR / SRCCOLOR`, a decal multiply.
        case "DecalBump":
            return {
                ...base,
                alphaGated: false,
                blendSrc: THREE.DstColorFactor,
                blendDst: THREE.SrcColorFactor,
                blendSrcAlpha: THREE.ZeroFactor,
                blendDstAlpha: THREE.OneFactor,
            };

        // PrimOpaque.fx - the one mode that is not blended at all, and the one that writes depth.
        case "None":
            return {
                blending: THREE.NoBlending,
                depthWrite: true,
                alphaGated: false,
                alphaTest: 0,
            };

        /*
         * A stand-in. `PrimHeat.fx` renders a DISTORTION - it writes the sprite's normals into a
         * buffer that warps the frame behind it, and contributes no colour of its own. There is no
         * cheap equivalent here, so the sprite is added as a faint shimmer scaled by its own alpha
         * rather than drawn as the grey-blue normal map it actually samples. No shipped emitter
         * selects this mode; the 127 heat particles in the corpus set the `isHeatParticle` FLAG on
         * an ordinary Transparent or Additive mode instead.
         */
        case "Heat":
            return {
                ...base,
                alphaGated: false,
                blendSrc: THREE.SrcAlphaFactor,
                blendDst: THREE.OneFactor,
                blendSrcAlpha: THREE.ZeroFactor,
                blendDstAlpha: THREE.OneFactor,
            };

        default:
            // PrimAlpha.fx and its siblings - Transparent, DepthTransparent, DiffuseTransparent,
            // Scanlines, Bump - plus anything this build does not model, which is likelier to be an
            // ordinary sprite than any of the exotic operators above.
            return {
                ...base,
                alphaGated: true,
                alphaTest: mode === "Bump" ? BUMP_ALPHA_REF : 0,
                // The one blended mode the engine lets write depth - `PrimParticleBumpAlpha.fx`
                // declares `ZWriteEnable = true` where every other Prim shader turns it off. It
                // can afford to, because it is alpha TESTED at `AlphaRef = 8`, so the depth it
                // writes belongs to the solid part of the sprite rather than to its whole quad.
                depthWrite: mode === "Bump",
                blendSrc: THREE.SrcAlphaFactor,
                blendDst: THREE.OneMinusSrcAlphaFactor,
                blendSrcAlpha: THREE.OneFactor,
                blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
            };
    }
}

/**
 * The billboard shader.
 *
 * Quads rather than point sprites. Point sprites looked like the obvious fit - one vertex for a
 * camera-facing square - but they cannot do this job: `gl_PointSize` is clamped to the driver's
 * maximum, commonly a few hundred pixels, and Alamo sizes are world units that routinely exceed it.
 * p_explosion_huge01's smoke reaches a half-extent of 224, which clamps to a small grey square and
 * nothing else. Quads also rotate and clip properly, both of which point sprites fudge.
 *
 * Corners sit at +/- the size, matching the engine: alo-viewer builds its quad at `+/-p.size`
 * (`ParticleRenderers.cpp:70`), so size is a half-extent and the sprite is twice that across.
 */
export const QUAD_VERTEX_SHADER = `
attribute vec2 corner;
attribute vec3 iOffset;
attribute vec3 iColor;
attribute float iAlpha;
attribute float iSize;
attribute float iRotation;
attribute float iFrame;
attribute float iStretch;

uniform float uWorldOriented;
// At the precision the pixel shaders read it with: a program whose two shaders declare one uniform
// at two precisions does not link.
uniform mediump float uColumns;

varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
varying vec2 vCell;

void main() {
    vUv = corner * 0.5 + 0.5;
    vColor = iColor;
    vAlpha = iAlpha;

    // The sheet's cell is picked HERE, where the frame is exact. A pixel is handed what the vertices
    // hold interpolated, and frame 2 of a 2x2 sheet reached some pixels as 1.99999 - row 0 and a
    // column just short of 2, the sheet's whole first quarter in place of its third frame.
    // The sheet is a grid of frames indexed top-down from 0, which is both how the engine indexes
    // them and how a DDS stores its rows.
    float index = floor(mod(iFrame, uColumns * uColumns) + 0.5);
    float row = floor((index + 0.5) / uColumns);
    vCell = vec2(index - row * uColumns, row) / uColumns;

    // A streak is this same quad with ONE corner pulled out behind the particle - the one on the
    // 135 degree diagonal, which the rotation below then swings opposite the direction of travel.
    // Pulled BEFORE the rotation, as the engine does, or the tail would point the wrong way.
    float trailing = step(corner.x, -0.5) * step(0.5, corner.y);
    vec2 pulled = corner * mix(1.0, iStretch, trailing);

    // Rotation is in turns.
    float angle = iRotation * 6.2831853;
    float s = sin(angle);
    float c = cos(angle);
    vec2 spun = vec2(pulled.x * c - pulled.y * s, pulled.x * s + pulled.y * c);

    if (uWorldOriented > 0.5) {
        // Flat on the ground rather than facing the camera - a shockwave ring, a scorch, the
        // wash under a repulsorlift. Alamo lays these in its own XY plane, which is XZ here
        // because the exporter turns its Z-up world into glTF's Y-up one.
        vec3 lying = iOffset + vec3(spun.x, 0.0, spun.y) * iSize;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(lying, 1.0);
        return;
    }

    // Offset in VIEW space, which is what makes the quad face the camera whatever it does.
    vec4 mvPosition = modelViewMatrix * vec4(iOffset, 1.0);
    mvPosition.xy += spun * iSize;

    gl_Position = projectionMatrix * mvPosition;
}
`;

/**
 * What a heat sprite contributes to the heat buffer.
 *
 * Not colour: `PrimHeat.fx` reads the sprite's texture as a NORMAL map and uses it to bend where
 * the frame behind is sampled from. The buffer therefore carries the normal in rgb and the
 * strength of the bend in alpha, and `heatPass.ts` does the bending.
 */
export const HEAT_FRAGMENT_SHADER = `
precision mediump float;

varying vec2 vUv;
varying float vAlpha;
varying vec2 vCell;

uniform sampler2D uMap;
uniform float uHasMap;
uniform float uColumns;

void main() {
    if (uHasMap < 0.5) {
        discard;
    }

    float cell = 1.0 / uColumns;
    vec4 texel = texture2D(uMap, vCell + vUv * cell);

    // attenuation = base_texel.a * In.Tex1.z, where that last is the particle's own alpha.
    gl_FragColor = vec4(texel.rgb, texel.a * vAlpha);
}
`;

export const QUAD_FRAGMENT_SHADER = `
precision mediump float;

varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
varying vec2 vCell;

uniform sampler2D uMap;
uniform float uHasMap;
uniform float uMissing;
uniform float uColumns;
uniform float uAlphaGated;
uniform float uAlphaTest;

void main() {
    vec4 texel = vec4(1.0);

    if (uHasMap > 0.5) {
        // The frame's cell of the sheet, picked by the vertex shader.
        float cell = 1.0 / uColumns;
        texel = texture2D(uMap, vCell + vUv * cell);
    }

    // MODULATE, exactly as the engine's texture stage: the sheet times the tracked colour, with NO
    // premultiplication by alpha. Whether alpha scales what lands on screen is the BLEND's business
    // - and on the additive modes it does not scale it at all.
    //
    // The missing-texture marker is the one thing that does NOT modulate. It has to read the same
    // whatever the emitter was going to tint it, and an emitter whose tracked colour reaches black
    // - which plenty do, as they fade out - would multiply the warning away to nothing.
    vec3 rgb = mix(vColor * texel.rgb, texel.rgb, uMissing);
    float alpha = texel.a * vAlpha;

    if (alpha < uAlphaTest) {
        discard;
    }

    // What this pixel would actually contribute. Testing alpha on an additive sprite would throw
    // away the effect: those emitters routinely author an alpha track of zero.
    float contribution = uAlphaGated > 0.5 ? alpha : max(max(rgb.r, rgb.g), rgb.b);

    if (contribution < 0.004) {
        discard;
    }

    gl_FragColor = vec4(rgb, alpha);
}
`;

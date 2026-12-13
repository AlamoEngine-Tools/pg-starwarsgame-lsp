// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What one emitter is drawn with, built once for every placement of its system (#436).
//
// A placement writes its particles into buffers of its own each frame, its model's look and brightness
// among them, so nothing here differs from one placement to the next: the blend and depth state and the
// atlas come from the file, the textures and the engine effect from what the preview has in hand.
//
// What a placement decides for itself stays off the material, because the others wear it too: whether
// there is anything to draw is its mesh's visibility, and a frozen batch takes the depth-tested twin.

import * as THREE from "three";

import type { AlamoEmitter } from "../../protocol/modelPreview";
import { AlamoMaterial } from "./alamoMaterial";
import type { TranslatedEffect } from "./fx/effect";
import type { FxMaterialState } from "./fx/renderState";
import { applyBlend, applyDepth } from "./materialState";
import {
    blendingFor,
    HEAT_FRAGMENT_SHADER,
    QUAD_FRAGMENT_SHADER,
    QUAD_VERTEX_SHADER,
} from "./particleShaders";
import { atlasColumns } from "./particleSim";

/**
 * The sampler names the engine's particle effects read the colour sheet and the second texture
 * through. The second texture is one chunk of the file: the bump effects read it as the normal map,
 * the depth sprites as the depth map.
 */
const COLOUR_SAMPLERS = ["TextureSampler", "BaseSampler"];
const SECOND_TEXTURE_SAMPLERS = ["NormalSampler", "DepthSampler"];

/** A material and the twin a frozen batch wears, which is the material itself where that tests depth. */
interface Pair<M extends THREE.ShaderMaterial> {
    live: M;
    frozen: M;
}

/**
 * Measured in the game: the no-depth-test flag is read on the live path only, and a frozen batch is always
 * tested against the depth buffer. The twin shares the uniforms, so a texture reaches both.
 */
function paired<M extends THREE.ShaderMaterial>(build: () => M): Pair<M> {
    const live = build();
    if (live.depthTest) {
        return { live, frozen: live };
    }

    const frozen = build();
    frozen.uniforms = live.uniforms;
    frozen.depthTest = true;
    return { live, frozen };
}

function disposePair(pair: Pair<THREE.ShaderMaterial> | null): void {
    pair?.live.dispose();
    if (pair !== null && pair.frozen !== pair.live) {
        pair.frozen.dispose();
    }
}

export class EmitterMaterials {
    private readonly sprite: Pair<THREE.ShaderMaterial>;

    /** The engine's own effect, once translated and switched on. Null draws with the sprite above. */
    private engine: Pair<AlamoMaterial> | null = null;
    private effect: TranslatedEffect | null = null;
    private state: FxMaterialState | null = null;

    private texture: THREE.Texture | null = null;
    private normalTexture: THREE.Texture | null = null;

    constructor(private readonly emitter: AlamoEmitter) {
        this.sprite = paired(() => spriteMaterial(emitter));
    }

    /** Whether the emitter is drawn through an engine effect. */
    get throughEffect(): boolean {
        return this.engine !== null;
    }

    /** What a placement wears right now: the effect where one is on, for a live batch or a frozen one. */
    worn(frozen: boolean): THREE.ShaderMaterial {
        const pair = this.engine ?? this.sprite;
        return frozen ? pair.frozen : pair.live;
    }

    /** Supplies the colour sheet. Every placement hands its own system's on, so a repeat does nothing. */
    setTexture(texture: THREE.Texture): void {
        this.texture = texture;
        this.showTexture(
            texture,
            0,
            atlasColumns(this.emitter.properties.textureSize),
        );
        this.bindEngine();
    }

    /**
     * Shows the marker instead, because the texture does not resolve.
     *
     * The atlas goes back to one column as well. The marker is a single image, and an emitter that
     * declares a 4x4 sprite sheet would otherwise sample a sixteenth of it - a corner of a logo,
     * which is not a signal anyone can read.
     */
    setMissingTexture(marker: THREE.Texture): void {
        this.showTexture(marker, 1, 1);
    }

    /** Supplies the normal map once it arrives; only the engine's bump effects read it. */
    setNormalTexture(texture: THREE.Texture): void {
        this.normalTexture = texture;
        this.bindEngine();
    }

    /**
     * Takes the engine's own effect, or gives it back with null. The first placement to hand an effect on
     * builds its material, and the rest find it built.
     */
    applyEffect(
        effect: TranslatedEffect | null,
        state: FxMaterialState | null,
    ): void {
        if (effect === this.effect && state === this.state) {
            return;
        }

        this.effect = effect;
        this.state = state;
        disposePair(this.engine);
        this.engine =
            effect === null || state === null
                ? null
                : paired(() =>
                      effectMaterial(
                          effect,
                          state,
                          this.emitter.properties.noDepthTest,
                      ),
                  );
        this.bindEngine();
    }

    dispose(): void {
        disposePair(this.sprite);
        disposePair(this.engine);
        this.engine = null;
        this.effect = null;
        this.state = null;
    }

    private showTexture(
        texture: THREE.Texture,
        missing: number,
        columns: number,
    ): void {
        const uniforms = this.sprite.live.uniforms;
        if (
            uniforms.uMap.value === texture &&
            uniforms.uMissing.value === missing
        ) {
            return;
        }

        uniforms.uMap.value = texture;
        uniforms.uHasMap.value = 1;
        uniforms.uMissing.value = missing;
        uniforms.uColumns.value = columns;
        this.sprite.live.needsUpdate = true;
        this.sprite.frozen.needsUpdate = true;
    }

    /** Hands the colour sheet and the second texture to whichever samplers the effect declares. */
    private bindEngine(): void {
        if (this.engine === null) {
            return;
        }

        const uniforms = this.engine.live.uniforms;
        for (const sampler of COLOUR_SAMPLERS) {
            uniforms[sampler] = { value: this.texture };
        }
        for (const sampler of SECOND_TEXTURE_SAMPLERS) {
            uniforms[sampler] = { value: this.normalTexture };
        }
    }
}

/** The preview's own sprite shader, for one emitter. */
function spriteMaterial(emitter: AlamoEmitter): THREE.ShaderMaterial {
    const heat = emitter.properties.isHeatParticle;

    // A heat sprite writes a normal and a strength into the heat buffer, where sprites simply
    // blend over one another - the blend mode the emitter names describes the colour it would
    // have contributed, and it contributes none.
    const { alphaGated, alphaTest, ...blendState } = heat
        ? blendingFor("Transparent")
        : blendingFor(emitter.properties.blendMode);

    return new THREE.ShaderMaterial({
        ...blendState,
        uniforms: {
            uMap: { value: null },
            uHasMap: { value: 0 },
            uMissing: { value: 0 },
            uColumns: { value: atlasColumns(emitter.properties.textureSize) },
            uAlphaGated: { value: alphaGated ? 1 : 0 },
            uAlphaTest: { value: alphaTest },
            uWorldOriented: {
                value: emitter.properties.worldOriented ? 1 : 0,
            },
        },
        vertexShader: QUAD_VERTEX_SHADER,
        fragmentShader: heat ? HEAT_FRAGMENT_SHADER : QUAD_FRAGMENT_SHADER,
        transparent: true,
        depthTest: !emitter.properties.noDepthTest,
        side: THREE.DoubleSide,
    });
}

/** The engine's own effect for one emitter: the translated program and the pass's render state. */
function effectMaterial(
    effect: TranslatedEffect,
    state: FxMaterialState,
    noDepthTest: boolean,
): AlamoMaterial {
    // No sub-mesh behind a particle, so no parameters of its own: the effect's declared
    // defaults stand, which for the bump effect is white diffuse and no emissive.
    const material = new AlamoMaterial(effect, {});
    applyDepth(material, state);
    applyBlend(material, state.blend);
    material.setAlphaTest(state.alphaTest);
    // Measured: the particle draw passes cull NONE whatever the pass declares, and the
    // no-depth-test flag turns the depth test off on the live path.
    material.side = THREE.DoubleSide;
    material.depthTest = state.depthTest && !noDepthTest;
    material.needsUpdate = true;

    return material;
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The texture canvas (#498): one decoded texture drawn as one quad over a checkered ground where it is
// transparent. It holds no controls - a host decides what it shows through `view` and draws its own
// controls - so the Mod Browser's Picture tile and the texture viewer host the same canvas: the tile
// with the default view, fitted, the viewer with the level, channels, zoom and pan its dock and stage
// pick.
//
// DDS keeps its compressed blocks to the GPU, so the picture is drawn by WebGL rather than put into an
// image: a block-compressed texture has no pixels on this side to put anywhere. For the same reason a
// texel's value is read back from the GPU (`TextureSampler`), never from the file's bytes.

import { type MutableRefObject, useEffect, useRef } from "react";
import * as THREE from "three";

import type { TextureReading } from "./textureReading";
import {
    ALL_CHANNELS,
    type Channels,
    channelDraw,
    fitZoom,
    layoutOf,
    type MipLevel,
    type Point,
} from "./textureViewerModel";

/** What the canvas shows of its texture. A host owns it; the canvas only draws it. */
export interface TextureView {
    /** The channels drawn; alpha alone is drawn as grey. */
    channels: Channels;
    /** What shows through transparency. */
    ground: "checker" | "black" | "white";
    /** The mip level drawn, 0 being the full picture; past the last level, the last. */
    mip: number;
    /** Device pixels a texel; none fits the picture to the box. */
    zoom: number | null;
    /** How far the picture is moved off the box's middle, in CSS pixels. */
    pan: Point;
    /** Two by two, to see whether the edges meet. */
    tiled: boolean;
}

export const DEFAULT_TEXTURE_VIEW: TextureView = {
    channels: ALL_CHANNELS,
    ground: "checker",
    mip: 0,
    zoom: null,
    pan: { x: 0, y: 0 },
    tiled: false,
};

/** A texel's red, green, blue and alpha as the file holds them, 0 to 255; none while nothing is drawn. */
export type TextureSampler = (
    texel: Point,
    mip: number,
) => [number, number, number, number] | null;

const GROUNDS: Record<TextureView["ground"], number> = {
    checker: 0,
    black: 1,
    white: 2,
};

const ALPHA_MODES = { blend: 0, ignore: 1, grey: 2 } as const;

/** The checker's cells, in CSS pixels. */
const CHECKER_CELL = 8;

const VERTEX = `
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
`;

// The file's own values, unconverted: no colour space is applied on the way in or out, so a texel
// reads as the number the file holds. The quad's top is the picture's top row, whichever way the
// decoder uploaded it. Magnified, a texel is drawn as the square it is; shrunk, it is filtered.
const FRAGMENT = `
    uniform sampler2D map;
    uniform bool topAtOne;
    uniform vec3 mask;
    uniform int alphaMode;
    uniform int ground;
    uniform float cell;
    uniform float lod;
    uniform vec2 levelSize;
    uniform float repeat;
    uniform bool nearest;
    varying vec2 vUv;

    vec3 groundAt(vec2 at) {
        if (ground == 1) return vec3(0.0);
        if (ground == 2) return vec3(1.0);
        vec2 index = floor(at / cell);
        return mod(index.x + index.y, 2.0) < 1.0 ? vec3(0.8) : vec3(0.6);
    }

    void main() {
        vec2 uv = fract(vUv * repeat);
        uv = vec2(uv.x, topAtOne ? uv.y : 1.0 - uv.y);
        if (nearest) uv = (floor(uv * levelSize) + 0.5) / levelSize;
        vec4 texel = textureLod(map, uv, lod);
        if (alphaMode == 2) { gl_FragColor = vec4(vec3(texel.a), 1.0); return; }
        vec3 colour = texel.rgb * mask;
        if (alphaMode == 1) { gl_FragColor = vec4(colour, 1.0); return; }
        gl_FragColor = vec4(mix(groundAt(gl_FragCoord.xy), colour, texel.a), 1.0);
    }
`;

/** One texel of one level, as it is, into a one-pixel target the sampler reads back. */
const SAMPLE_FRAGMENT = `
    uniform sampler2D map;
    uniform vec2 at;
    uniform float lod;
    void main() {
        gl_FragColor = textureLod(map, at, lod);
    }
`;

/**
 * The canvas. `reading` is undefined while the bytes are on their way; a reading without a texture
 * says why in the picture's place. A host that reads texels passes `samplerRef`, which holds the
 * sampler while a texture is drawn.
 */
export function TextureCanvas({
    reading,
    view = DEFAULT_TEXTURE_VIEW,
    samplerRef,
}: {
    reading: TextureReading | undefined;
    view?: TextureView;
    samplerRef?: MutableRefObject<TextureSampler | null>;
}): React.JSX.Element {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const texture = reading?.texture ?? null;
    // The view the canvas last drew, for a redraw the box asks for between two views.
    const viewRef = useRef(view);
    viewRef.current = view;
    const drawRef = useRef<((view: TextureView) => void) | null>(null);

    // One renderer a texture: a view that changes as the reader drags must not cost a context each time.
    useEffect(() => {
        const canvas = canvasRef.current;
        if (canvas === null || texture === null) {
            return;
        }
        const surface = surfaceFor(canvas, texture, () => viewRef.current);
        drawRef.current = surface.draw;
        if (samplerRef) {
            samplerRef.current = surface.sample;
        }
        return () => {
            drawRef.current = null;
            if (samplerRef) {
                samplerRef.current = null;
            }
            surface.dispose();
        };
    }, [texture, samplerRef]);

    useEffect(() => {
        drawRef.current?.(view);
    }, [view]);

    const state =
        reading === undefined
            ? "loading"
            : texture === null
              ? "failed"
              : "picture";
    return (
        <div className="texture-canvas" data-state={state}>
            {/* A canvas a texture: the last one's context was let go of on purpose, and a renderer
                made on a canvas whose context is lost cannot start. */}
            {texture !== null && <canvas key={texture.uuid} ref={canvasRef} />}
            {state === "failed" && (
                <p className="texture-reason">{reading?.reason}</p>
            )}
        </div>
    );
}

/** A level of the texture, by the size of its first. */
function levelOf(texture: THREE.Texture, mip: number): MipLevel {
    const image = texture.image as { width: number; height: number };
    const last = Math.max(0, (texture.mipmaps?.length ?? 0) - 1);
    const level = Math.min(Math.max(0, Math.floor(mip)), last);
    return {
        level,
        width: Math.max(1, image.width >> level),
        height: Math.max(1, image.height >> level),
    };
}

/**
 * The renderer, the quad and the sampling pass for one texture: drawn into the canvas at a view, and
 * again whenever the box changes.
 */
function surfaceFor(
    canvas: HTMLCanvasElement,
    texture: THREE.Texture,
    currentView: () => TextureView,
): {
    draw: (view: TextureView) => void;
    sample: TextureSampler;
    dispose: () => void;
} {
    const renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: false,
        preserveDrawingBuffer: true,
    });
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setClearColor(0x000000, 0);

    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const plane = new THREE.PlaneGeometry(2, 2);

    const material = new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: {
            map: { value: texture },
            topAtOne: { value: texture.flipY },
            mask: { value: new THREE.Vector3(1, 1, 1) },
            alphaMode: { value: ALPHA_MODES.blend },
            ground: { value: GROUNDS.checker },
            cell: { value: CHECKER_CELL },
            lod: { value: 0 },
            levelSize: { value: new THREE.Vector2(1, 1) },
            repeat: { value: 1 },
            nearest: { value: false },
        },
    });
    const quad = new THREE.Mesh(plane, material);
    const scene = new THREE.Scene();
    scene.add(quad);

    const sampleMaterial = new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: SAMPLE_FRAGMENT,
        uniforms: {
            map: { value: texture },
            at: { value: new THREE.Vector2(0.5, 0.5) },
            lod: { value: 0 },
        },
    });
    const sampleScene = new THREE.Scene();
    sampleScene.add(new THREE.Mesh(plane, sampleMaterial));
    const sampleTarget = new THREE.WebGLRenderTarget(1, 1);
    const sampled = new Uint8Array(4);

    const box = canvas.parentElement ?? canvas;
    const draw = (view: TextureView): void => {
        const size = {
            width: Math.max(1, box.clientWidth),
            height: Math.max(1, box.clientHeight),
        };
        const ratio = window.devicePixelRatio || 1;
        renderer.setPixelRatio(ratio);
        renderer.setSize(size.width, size.height, false);
        canvas.style.width = `${size.width}px`;
        canvas.style.height = `${size.height}px`;

        const level = levelOf(texture, view.mip);
        const zoom = view.zoom ?? fitZoom(level, view.tiled, size, ratio);
        const layout = layoutOf(level, view.tiled, zoom, view.pan, size, ratio);
        quad.scale.set(
            layout.width / size.width,
            layout.height / size.height,
            1,
        );
        quad.position.set(
            ((layout.left + layout.width / 2) / size.width) * 2 - 1,
            1 - ((layout.top + layout.height / 2) / size.height) * 2,
            0,
        );

        const channels = channelDraw(view.channels);
        const uniforms = material.uniforms;
        (uniforms.mask.value as THREE.Vector3).set(...channels.mask);
        uniforms.alphaMode.value = ALPHA_MODES[channels.alpha];
        uniforms.ground.value = GROUNDS[view.ground];
        uniforms.cell.value = CHECKER_CELL * ratio;
        uniforms.lod.value = level.level;
        (uniforms.levelSize.value as THREE.Vector2).set(
            level.width,
            level.height,
        );
        uniforms.repeat.value = view.tiled ? 2 : 1;
        uniforms.nearest.value = zoom >= 1;
        renderer.render(scene, camera);
    };

    const sample: TextureSampler = (texel, mip) => {
        const level = levelOf(texture, mip);
        const v = (texel.y + 0.5) / level.height;
        (sampleMaterial.uniforms.at.value as THREE.Vector2).set(
            (texel.x + 0.5) / level.width,
            texture.flipY ? 1 - v : v,
        );
        sampleMaterial.uniforms.lod.value = level.level;
        renderer.setRenderTarget(sampleTarget);
        renderer.render(sampleScene, camera);
        renderer.readRenderTargetPixels(sampleTarget, 0, 0, 1, 1, sampled);
        renderer.setRenderTarget(null);
        // Reading back does not touch the canvas, but a context that has been read may drop its last
        // frame; drawing again keeps the picture where it is.
        draw(currentView());
        return [sampled[0], sampled[1], sampled[2], sampled[3]];
    };

    const resize = new ResizeObserver(() => draw(currentView()));
    resize.observe(box);
    draw(currentView());

    return {
        draw,
        sample,
        dispose: () => {
            resize.disconnect();
            plane.dispose();
            material.dispose();
            sampleMaterial.dispose();
            sampleTarget.dispose();
            renderer.dispose();
            // The context is let go at once: a page that opens many textures would otherwise reach the
            // browser's cap on live WebGL contexts and lose the oldest.
            renderer.forceContextLoss();
        },
    };
}

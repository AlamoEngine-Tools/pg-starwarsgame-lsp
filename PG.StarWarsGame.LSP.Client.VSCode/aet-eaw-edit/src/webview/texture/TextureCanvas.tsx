// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The texture canvas (#498): one decoded texture drawn as one quad, fitted to its box, over a checkered
// ground where it is transparent. It holds no controls - a host decides what it shows through `view` and
// draws its own controls - so the Mod Browser's Picture tile and a heavier viewer host the same canvas.
//
// DDS keeps its compressed blocks to the GPU, so the picture is drawn by WebGL rather than put into an
// image: a block-compressed texture has no pixels on this side to put anywhere.

import { useEffect, useRef } from "react";
import * as THREE from "three";

import type { TextureReading } from "./textureReading";

/** What the canvas shows of its texture. A host owns it; the canvas only draws it. */
export interface TextureView {
    /** Every channel over the ground, or one channel as a grey picture. */
    channel: "rgba" | "r" | "g" | "b" | "a";
    /** What shows through transparency. */
    ground: "checker" | "black" | "white";
}

export const DEFAULT_TEXTURE_VIEW: TextureView = {
    channel: "rgba",
    ground: "checker",
};

const CHANNELS: Record<TextureView["channel"], number> = {
    rgba: 0,
    r: 1,
    g: 2,
    b: 3,
    a: 4,
};

const GROUNDS: Record<TextureView["ground"], number> = {
    checker: 0,
    black: 1,
    white: 2,
};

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
// decoder uploaded it.
const FRAGMENT = `
    uniform sampler2D map;
    uniform bool topAtOne;
    uniform int channel;
    uniform int ground;
    uniform float cell;
    varying vec2 vUv;

    vec3 groundAt(vec2 at) {
        if (ground == 1) return vec3(0.0);
        if (ground == 2) return vec3(1.0);
        vec2 index = floor(at / cell);
        return mod(index.x + index.y, 2.0) < 1.0 ? vec3(0.8) : vec3(0.6);
    }

    void main() {
        vec2 uv = vec2(vUv.x, topAtOne ? vUv.y : 1.0 - vUv.y);
        vec4 texel = texture2D(map, uv);
        if (channel == 1) { gl_FragColor = vec4(vec3(texel.r), 1.0); return; }
        if (channel == 2) { gl_FragColor = vec4(vec3(texel.g), 1.0); return; }
        if (channel == 3) { gl_FragColor = vec4(vec3(texel.b), 1.0); return; }
        if (channel == 4) { gl_FragColor = vec4(vec3(texel.a), 1.0); return; }
        gl_FragColor = vec4(mix(groundAt(gl_FragCoord.xy), texel.rgb, texel.a), 1.0);
    }
`;

/**
 * The canvas. `reading` is undefined while the bytes are on their way; a reading without a texture
 * says why in the picture's place.
 */
export function TextureCanvas({
    reading,
    view = DEFAULT_TEXTURE_VIEW,
}: {
    reading: TextureReading | undefined;
    view?: TextureView;
}): React.JSX.Element {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const texture = reading?.texture ?? null;

    useEffect(() => {
        const canvas = canvasRef.current;
        if (canvas === null || texture === null) {
            return;
        }
        return drawInto(canvas, texture, view);
    }, [texture, view]);

    const state =
        reading === undefined
            ? "loading"
            : texture === null
              ? "failed"
              : "picture";
    return (
        <div className="texture-canvas" data-state={state}>
            {texture !== null && <canvas ref={canvasRef} />}
            {state === "failed" && (
                <p className="texture-reason">{reading?.reason}</p>
            )}
        </div>
    );
}

/** Draws the texture into the canvas, fitted, and again whenever the box changes; returns the teardown. */
function drawInto(
    canvas: HTMLCanvasElement,
    texture: THREE.Texture,
    view: TextureView,
): () => void {
    const renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: false,
        preserveDrawingBuffer: true,
    });
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const material = new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: false,
        uniforms: {
            map: { value: texture },
            topAtOne: { value: texture.flipY },
            channel: { value: CHANNELS[view.channel] },
            ground: { value: GROUNDS[view.ground] },
            cell: { value: CHECKER_CELL },
        },
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    scene.add(quad);

    const image = texture.image as { width: number; height: number };
    const box = canvas.parentElement ?? canvas;
    const draw = (): void => {
        const width = Math.max(1, box.clientWidth);
        const height = Math.max(1, box.clientHeight);
        const ratio = window.devicePixelRatio || 1;
        renderer.setPixelRatio(ratio);
        renderer.setSize(width, height, false);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        material.uniforms.cell.value = CHECKER_CELL * ratio;

        // Fitted: the whole picture, as large as the box allows and never stretched.
        const scale = Math.min(width / image.width, height / image.height);
        quad.scale.set(
            (image.width * scale) / width,
            (image.height * scale) / height,
            1,
        );
        renderer.render(scene, camera);
    };

    const resize = new ResizeObserver(draw);
    resize.observe(box);
    draw();

    return () => {
        resize.disconnect();
        quad.geometry.dispose();
        material.dispose();
        renderer.dispose();
        // A context per draw is let go at once: a page that changes its view often would otherwise
        // reach the browser's cap on live WebGL contexts and lose the oldest.
        renderer.forceContextLoss();
    };
}

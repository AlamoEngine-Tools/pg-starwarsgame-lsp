// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

/**
 * The texture canvas's own box: it fills whatever hosts it, and its canvas fills it. The host sizes the
 * box; the canvas fits the picture inside. A reason stands where the picture would.
 */
export const textureCanvasCss = `
    .texture-canvas {
        position: relative;
        width: 100%;
        height: 100%;
        min-height: 0;
        overflow: hidden;
    }
    .texture-canvas canvas {
        position: absolute;
        inset: 0;
        display: block;
    }
    .texture-reason {
        margin: 0;
        padding: var(--space-12);
        color: var(--colour-muted);
    }
`;

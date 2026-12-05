// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

/**
 * The sound canvas's own box: it fills whatever hosts it, and its canvas fills it. A reason stands where
 * the waveform would. One that seeks shows it takes a press.
 */
export const soundCanvasCss = `
    .sound-canvas {
        position: relative;
        width: 100%;
        height: 100%;
        min-height: 0;
        overflow: hidden;
    }
    .sound-canvas.seeks {
        cursor: pointer;
        touch-action: none;
    }
    .sound-canvas canvas {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        display: block;
    }
    .sound-reason {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        margin: 0;
        padding: var(--space-12);
        color: var(--colour-muted);
        text-align: center;
    }
`;

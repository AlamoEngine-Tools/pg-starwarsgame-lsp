// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

/**
 * Sizes a screen-space canvas to the box it covers at the device's pixel ratio, and clears it for a
 * frame drawn in CSS pixels. Null without a 2D context.
 *
 * The backing store is set only when its size changes: setting it wipes the canvas and its state
 * even to the same value.
 */
export function fitCanvas(
    canvas: HTMLCanvasElement,
    box: { clientWidth: number; clientHeight: number },
    dpr: number,
): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        return null;
    }
    const w = box.clientWidth;
    const h = box.clientHeight;
    const width = Math.round(w * dpr);
    const height = Math.round(h * dpr);
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
}

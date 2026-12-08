// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What the canvas draws behind its nodes: the dotted grid and the group regions.
//
// The grid's dots sit on multiples of a fixed step in graph coordinates, so they move with the nodes
// when the canvas pans and zooms. Zoomed out, the step doubles until the dots are far enough apart
// to read as a grid rather than a tint; zoomed in, it halves, so the dots never run sparse.
//
// A grouping alone is drawn as tinted regions without a border, each titled above its top edge in
// its own colour. With both on, the threads are the regions and each chapter a dashed outline over
// them, titled at its foot, so the two titles never stack on one edge.

/** The grid's step in graph coordinates at zoom 1. */
export const GRID_STEP = 20;

/** The closest the dots come on screen, in pixels; the step doubles below it and halves at twice it. */
const MIN_SPACING = 16;

/** The distance between two dots on screen at zoom `k`, in pixels, in [16, 32). */
export function gridSpacing(k: number): number {
    let spacing = GRID_STEP * k;
    if (!(spacing > 0) || !Number.isFinite(spacing)) {
        return GRID_STEP;
    }
    while (spacing < MIN_SPACING) {
        spacing *= 2;
    }
    while (spacing >= 2 * MIN_SPACING) {
        spacing /= 2;
    }
    return spacing;
}

/** Where the first dot falls on screen along one axis, for a canvas panned by `translate`. */
export function gridOffset(translate: number, spacing: number): number {
    return ((translate % spacing) + spacing) % spacing;
}

/** How a grouping is drawn: as tinted regions, as dashed outlines, or not at all. */
export type LaneLook = "region" | "outline" | null;

/** How each grouping is drawn, given which ones are on. */
export function laneLook(
    showThread: boolean,
    showChapter: boolean,
): { thread: LaneLook; chapter: LaneLook } {
    return {
        thread: showThread ? "region" : null,
        chapter: showChapter ? (showThread ? "outline" : "region") : null,
    };
}

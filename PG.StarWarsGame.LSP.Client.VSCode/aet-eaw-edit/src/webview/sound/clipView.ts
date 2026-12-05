// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What part of a clip the sound player's stage shows (#499), and how zooming, scrolling and the map move
// it. Each clip keeps a view of its own, so one sound can be read closely while the others stay whole.
// Reset view puts every clip, whole, on one time axis - the longest clip's - so they can be compared.
//
// A view is in seconds of the clip: where it starts and how wide it is. A view may be wider than its clip
// (a short clip on the shared axis); the stage then draws sound across part of its width only.

import * as l10n from "@vscode/l10n";

import { peaks, rangeTicks, type RulerTick } from "./soundModel";

/** The part of a clip on the stage: from `start` seconds, `span` seconds wide. */
export interface ClipView {
    start: number;
    span: number;
}

/** The narrowest view, in seconds: closer than this a waveform shows single samples, and nothing more. */
export const MIN_SPAN = 0.01;

/** How much one press of the zoom pill zooms: the view halves or doubles. */
export const ZOOM_STEP = 2;

function clamp(value: number, low: number, high: number): number {
    return Math.min(high, Math.max(low, value));
}

/** The view's start kept inside the clip; a view at least as wide as the clip starts at its start. */
function inside(start: number, span: number, length: number): ClipView {
    return { start: clamp(start, 0, Math.max(0, length - span)), span };
}

/** A clip shown whole. */
export function wholeView(length: number): ClipView {
    return { start: 0, span: length };
}

/** Every clip whole, on the longest clip's axis: what Reset view gives. */
export function alignedViews(lengths: readonly number[]): ClipView[] {
    const span = Math.max(0, ...lengths);
    return lengths.map(() => ({ start: 0, span }));
}

/**
 * The view zoomed by `factor` - above 1 in, below 1 out - about the moment `about`, which stays where it
 * stood on the stage. Zooming out stops at the whole clip, or at the shared axis a reset put it on; the
 * first step in from that axis shows the clip whole.
 */
export function zoomBy(
    view: ClipView,
    factor: number,
    about: number,
    length: number,
): ClipView {
    let span = view.span / factor;
    if (factor > 1 && span > length) {
        span = length;
    }
    span = clamp(span, Math.min(MIN_SPAN, length), Math.max(length, view.span));
    const fraction = view.span > 0 ? (about - view.start) / view.span : 0;
    return inside(about - fraction * span, span, length);
}

/** The view moved to start at `start`, kept inside the clip. */
export function scrollTo(
    view: ClipView,
    start: number,
    length: number,
): ClipView {
    return inside(start, view.span, length);
}

/** `4x`: the whole clip over the part shown; `1x` for a clip shown whole or on a longer axis. */
export function zoomLabel(view: ClipView, length: number): string {
    const ratio = view.span > 0 ? length / view.span : 1;
    if (ratio <= 1) {
        return l10n.t("{0}x", 1);
    }
    return l10n.t("{0}x", Number(ratio.toFixed(1)));
}

/** The map's window over the part shown, as fractions of the whole clip the map draws. */
export function mapWindow(
    view: ClipView,
    length: number,
): { left: number; width: number } {
    if (length <= 0) {
        return { left: 0, width: 1 };
    }
    const width = clamp(view.span / length, 0, 1);
    return { left: clamp(view.start / length, 0, 1 - width), width };
}

/** The view a window dragged on the map stands for: its edges as fractions of the whole clip. */
export function viewFromMap(
    left: number,
    right: number,
    length: number,
): ClipView {
    const span = Math.max(Math.min(MIN_SPAN, length), (right - left) * length);
    return inside(left * length, span, length);
}

/** How much of the stage's width holds sound: all of it, or less where the view runs past the clip. */
export function drawnFraction(view: ClipView, length: number): number {
    return view.span > 0 ? clamp((length - view.start) / view.span, 0, 1) : 0;
}

/** The moment of the clip a press `fraction` of the way across the stage stands for. */
export function secondsAt(
    view: ClipView,
    fraction: number,
    length: number,
): number {
    return clamp(view.start + fraction * view.span, 0, length);
}

/** Where a moment of the clip stands on the stage, from 0 to 1; null when the view does not show it. */
export function viewFraction(view: ClipView, seconds: number): number | null {
    if (view.span <= 0) {
        return null;
    }
    const fraction = (seconds - view.start) / view.span;
    return fraction < 0 || fraction > 1 ? null : fraction;
}

/** The ruler's marks over the view, for a ruler `width` pixels wide. */
export function viewTicks(view: ClipView, width: number): RulerTick[] {
    return rangeTicks(view.start, view.start + view.span, width);
}

/**
 * The peaks of the part of a clip a view shows, over `columns` columns: a pair per column that holds
 * sound, none for the columns past the clip's end.
 */
export function rangePeaks(
    samples: Float32Array,
    rate: number,
    view: ClipView,
    columns: number,
): Float32Array {
    const length = samples.length / rate;
    const drawn = Math.round(columns * drawnFraction(view, length));
    if (drawn <= 0) {
        return new Float32Array(0);
    }
    const end = Math.min(length, view.start + view.span);
    const from = Math.floor(view.start * rate);
    const to = Math.max(from + 1, Math.ceil(end * rate));
    return peaks(samples.subarray(from, to), drawn);
}

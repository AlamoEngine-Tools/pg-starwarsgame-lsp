// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Numbers and patterns the editor's modules share.

/**
 * How many frames to wait for the container to be laid out before giving up on measuring it.
 * ~1s at 60fps: long enough for a webview that is still settling, short enough that a genuinely
 * zero-sized panel does not hang the first render.
 */
export const MEASURE_FRAME_BUDGET = 60;

/** AND-junction node ids embed their owner event and group index: `{eventNodeId}#g{index}`. */
export const andJunctionId = /^(.*)#g(\d+)$/;

// Below this zoom level a large graph shows the cheap LOD overview (LodOverview) instead of mounting
// real rete nodes. Small graphs fit-to-screen at a higher zoom and never hit it, so they mount
// normally. Zooming past it mounts the visible window as real nodes. Tuned so real nodes appear
// while they're still ~90px wide on screen (EVENT_NODE_WIDTH 280 × 0.32); raise/lower to switch
// later/earlier.
export const K_DETAIL = 0.32;

// LOD stages: below K_LABEL the overview is coloured rects only; from K_LABEL up the event title is
// drawn inside each rect (a cheap mid-detail stage, no rete mount); from K_DETAIL up the visible
// window mounts as real interactive nodes.
export const K_LABEL = 0.12;

/** Reference text and size for measuring the LOD label font's average character advance. */
export const LABEL_SAMPLE =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_0123456789";

export const LABEL_MEASURE_PX = 100;

/** Inset between a node's rect and its label text, in screen pixels. */
export const LABEL_PAD = 4;

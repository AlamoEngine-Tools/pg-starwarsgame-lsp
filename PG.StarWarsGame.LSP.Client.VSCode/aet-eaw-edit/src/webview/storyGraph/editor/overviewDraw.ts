// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Draws an unmounted event on the overview canvas: a plate between the label and detail zooms, a
// block below them. See `overviewLook` for what each shows; this places it, on the mounted card's
// own geometry, so the band, the strip and the dots sit where the edges meet them.

import { type StoryGraphNodeDto } from "../../../protocol";
import { type BlockLook } from "../overviewLook";
import { BAND_WASH, STRIP_EDGE, TILE_WASH, stepToken } from "../palette";
import { type RewardDot } from "../rewardDot";
import { EVENT_BAND_H, EVENT_BORDER, EVENT_STRIP_H } from "./node";

/** A node's box on screen, in pixels, and the zoom it is drawn at. */
export interface ScreenBox {
    sx: number;
    sy: number;
    sw: number;
    sh: number;
    k: number;
}

/** Resolves a colour token for the frame. */
export type Colour = (token: string) => string;

/** Fills a rectangle with `token` washed into the panel colour by `share`, as the card's CSS does. */
function washed(
    ctx: CanvasRenderingContext2D,
    colour: Colour,
    token: string,
    share: number,
    x: number,
    y: number,
    w: number,
    h: number,
): void {
    const alpha = ctx.globalAlpha;
    ctx.fillStyle = colour("--colour-panel");
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = alpha * share;
    ctx.fillStyle = colour(token);
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = alpha;
}

function dot(
    ctx: CanvasRenderingContext2D,
    colour: Colour,
    x: number,
    y: number,
    r: number,
    hollow: boolean,
): void {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = colour(hollow ? "--colour-panel" : "--colour-muted");
    ctx.fill();
    if (hollow) {
        ctx.strokeStyle = colour("--colour-muted");
        ctx.lineWidth = Math.max(1, r / 3);
        ctx.stroke();
    }
}

/**
 * An arrowhead's length on the canvas: a mounted edge's at its size in the graph, and never under
 * 5 pixels, where it would read as the end of the line.
 */
export const arrowheadSize = (k: number): number => Math.max(12 * k, 5);

/** Adds an arrowhead pointing right into an input at `x`, `y`, in the mounted marker's proportions. */
export function traceArrowhead(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
): void {
    const tip = x + size * 0.1;
    ctx.moveTo(tip, y);
    ctx.lineTo(tip - size, y - size / 2);
    ctx.lineTo(tip - size, y + size / 2);
    ctx.closePath();
}

/**
 * The plate: the card's outline in its lifecycle colour, the band in the trigger's colour with the
 * event name, the reward strip and the dots. `stripY` is the strip's top in the card's content box;
 * `writeName` draws the name into the band's box, sized by the caller for the whole frame.
 */
export function drawPlate(
    ctx: CanvasRenderingContext2D,
    colour: Colour,
    dto: StoryGraphNodeDto,
    box: ScreenBox,
    border: string,
    stripY: number,
    reward: RewardDot,
    writeName: (x: number, y: number, w: number, h: number) => void,
): void {
    const { sx, sy, sw, sh, k } = box;
    const b = EVENT_BORDER * k;
    ctx.fillStyle = colour("--colour-panel");
    ctx.fillRect(sx, sy, sw, sh);
    const bandH = EVENT_BAND_H * k;
    washed(
        ctx,
        colour,
        dto.eventType ? stepToken("trigger", dto.eventType) : "--colour-input",
        dto.eventType ? BAND_WASH / 100 : 0,
        sx + b,
        sy + b,
        sw - 2 * b,
        bandH,
    );
    writeName(sx + b, sy + b, sw - 2 * b, bandH);
    const stripTop = sy + b + stripY * k;
    const stripH = EVENT_STRIP_H * k;
    if (dto.rewardType) {
        const token = stepToken("reward", dto.rewardType);
        washed(
            ctx,
            colour,
            token,
            TILE_WASH / 100,
            sx + b,
            stripTop,
            sw - 2 * b,
            stripH,
        );
        ctx.fillStyle = colour(token);
        ctx.fillRect(sx + b, stripTop, Math.max(1, STRIP_EDGE * k), stripH);
    }
    ctx.strokeStyle = colour(border);
    ctx.lineWidth = Math.max(1, 2 * k);
    ctx.strokeRect(sx, sy, sw, sh);
    const r = Math.max(1.5, 5 * k);
    const bandMid = sy + b + bandH / 2;
    dot(ctx, colour, sx, bandMid, r, false);
    dot(ctx, colour, sx + sw, bandMid, r, false);
    if (reward !== "none") {
        dot(
            ctx,
            colour,
            sx + sw,
            stripTop + stripH / 2,
            r,
            reward === "hollow",
        );
    }
}

/** The block: the card's box in its fill colour, and a line in the reward's colour where the strip is. */
export function drawBlock(
    ctx: CanvasRenderingContext2D,
    colour: Colour,
    look: BlockLook,
    box: ScreenBox,
    stripY: number,
): void {
    const { sx, sy, sw, sh, k } = box;
    ctx.fillStyle = colour(look.fill);
    ctx.fillRect(sx, sy, sw, sh);
    if (look.line) {
        ctx.fillStyle = colour(look.line);
        ctx.fillRect(
            sx,
            sy + (EVENT_BORDER + stripY) * k,
            sw,
            Math.max(1, EVENT_STRIP_H * k),
        );
    }
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Paints what lies behind the nodes on a screen-space canvas: the dotted grid, then the groups. See
// `canvasGround` for the rules each follows.

import {
    gridOffset,
    gridSpacing,
    type LaneLook,
    laneLook,
} from "../canvasGround";
import { laneToken } from "../palette";

/** A group's box in graph coordinates and its title. */
export interface GroupBox {
    key: string;
    title: string;
    x: number;
    y: number;
    w: number;
    h: number;
}

/** A title is drawn outside its group, above a region and below an outline. */
const TITLE_ROOM = 18;

export function drawGround(
    ctx: CanvasRenderingContext2D,
    colour: (token: string) => string,
    view: { k: number; x: number; y: number; w: number; h: number },
    groups: (by: "thread" | "chapter") => GroupBox[],
    show: { thread: boolean; chapter: boolean; grid: boolean },
): void {
    const { k, x, y, w, h } = view;
    // The dotted grid first, on the graph's own coordinates so it moves with the nodes.
    if (show.grid) {
        const spacing = gridSpacing(k);
        const size = Math.max(1, spacing / 16);
        // The muted text colour, faint: the line colours sit too close to the ground to read as
        // dots in the dark themes (measured: #1e1f20 on #121314).
        ctx.globalAlpha = 0.3;
        ctx.fillStyle = colour("--colour-muted");
        ctx.beginPath();
        for (let py = gridOffset(y, spacing); py < h; py += spacing) {
            for (let px = gridOffset(x, spacing); px < w; px += spacing) {
                ctx.rect(px - size / 2, py - size / 2, size, size);
            }
        }
        ctx.fill();
    }
    const drawGroups = (by: "thread" | "chapter", look: LaneLook): void => {
        if (look === null) {
            return;
        }
        ctx.font = "bold 11px sans-serif";
        ctx.textAlign = "left";
        for (const g of groups(by)) {
            const sx = g.x * k + x,
                sy = g.y * k + y,
                sw = g.w * k,
                sh = g.h * k;
            if (
                sx + sw < 0 ||
                sy + sh + TITLE_ROOM < 0 ||
                sx > w ||
                sy - TITLE_ROOM > h
            ) {
                continue;
            }
            const color = colour(laneToken(by + ":" + g.key));
            ctx.fillStyle = color;
            ctx.strokeStyle = color;
            if (look === "region") {
                ctx.globalAlpha = 0.1;
                ctx.fillRect(sx, sy, sw, sh);
                ctx.globalAlpha = 1;
                ctx.textBaseline = "bottom";
                ctx.fillText(g.title, sx, sy - 4);
            } else {
                ctx.globalAlpha = 0.9;
                ctx.lineWidth = 1.5;
                ctx.setLineDash([8, 4]);
                ctx.strokeRect(sx, sy, sw, sh);
                ctx.setLineDash([]);
                ctx.globalAlpha = 1;
                ctx.textBaseline = "top";
                ctx.fillText(g.title, sx, sy + sh + 4);
            }
        }
    };
    const look = laneLook(show.thread, show.chapter);
    drawGroups("thread", look.thread);
    drawGroups("chapter", look.chapter);
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
}

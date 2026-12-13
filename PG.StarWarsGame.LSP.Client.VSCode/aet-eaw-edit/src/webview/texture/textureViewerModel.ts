// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The texture viewer's arithmetic (#498), apart from WebGL and React: which levels a texture has, how
// the channels switched on are drawn, where the picture sits on the stage at a zoom, which texel is
// under a point, and how its facts read.
//
// A zoom is in DEVICE pixels a texel, so 1 is the texture at its actual size on the screen whatever
// the display's scaling; a layout is in CSS pixels, which is what the stage measures in.

import * as l10n from "@vscode/l10n";

import type { TextureFacts } from "./textureReading";

/** One level of a texture's mip chain, the full picture being level 0. */
export interface MipLevel {
    level: number;
    width: number;
    height: number;
}

/** The levels a texture ships, each half the one before and never under one texel. */
export function mipLevels(facts: TextureFacts): MipLevel[] {
    return Array.from({ length: Math.max(1, facts.mips) }, (_, level) => ({
        level,
        width: Math.max(1, facts.width >> level),
        height: Math.max(1, facts.height >> level),
    }));
}

/** The channels switched on. */
export interface Channels {
    r: boolean;
    g: boolean;
    b: boolean;
    a: boolean;
}

export const ALL_CHANNELS: Channels = { r: true, g: true, b: true, a: true };

/**
 * How the shader draws the channels switched on: the colour channels masked, and alpha laid over the
 * ground, ignored, or - when it is the only channel on - drawn alone as grey.
 */
export interface ChannelDraw {
    mask: [number, number, number];
    alpha: "blend" | "ignore" | "grey";
}

export function channelDraw(channels: Channels): ChannelDraw {
    const mask: [number, number, number] = [
        channels.r ? 1 : 0,
        channels.g ? 1 : 0,
        channels.b ? 1 : 0,
    ];
    const colour = channels.r || channels.g || channels.b;
    return {
        mask,
        alpha: !channels.a ? "ignore" : colour ? "blend" : "grey",
    };
}

export interface Size {
    width: number;
    height: number;
}

export interface Point {
    x: number;
    y: number;
}

/** The zoom at which the whole level - two by two when tiled - fills the box, and no more. */
export function fitZoom(
    level: MipLevel,
    tiled: boolean,
    box: Size,
    ratio: number,
): number {
    const repeat = tiled ? 2 : 1;
    return (
        Math.min(
            box.width / (level.width * repeat),
            box.height / (level.height * repeat),
        ) * ratio
    );
}

/** Where the picture sits on the stage, in CSS pixels. */
export interface TextureLayout {
    /** CSS pixels a texel. */
    scale: number;
    width: number;
    height: number;
    left: number;
    top: number;
}

/** The picture at a zoom, centred on the stage and moved by the pan. */
export function layoutOf(
    level: MipLevel,
    tiled: boolean,
    zoom: number,
    pan: Point,
    box: Size,
    ratio: number,
): TextureLayout {
    const repeat = tiled ? 2 : 1;
    const scale = zoom / ratio;
    const width = level.width * repeat * scale;
    const height = level.height * repeat * scale;
    return {
        scale,
        width,
        height,
        left: (box.width - width) / 2 + pan.x,
        top: (box.height - height) / 2 + pan.y,
    };
}

/** The level's texel under a point of the stage, counted from its top left; none off the picture. */
export function texelAt(
    point: Point,
    layout: TextureLayout,
    level: MipLevel,
    tiled: boolean,
): Point | null {
    const u = (point.x - layout.left) / layout.scale;
    const v = (point.y - layout.top) / layout.scale;
    const repeat = tiled ? 2 : 1;
    if (
        u < 0 ||
        v < 0 ||
        u >= level.width * repeat ||
        v >= level.height * repeat
    ) {
        return null;
    }
    return {
        x: Math.floor(u) % level.width,
        y: Math.floor(v) % level.height,
    };
}

/** A texture's facts on one line, as the viewer's dock header has them. */
export function factsLine(facts: TextureFacts): string {
    return [
        l10n.t("{0} x {1}", facts.width, facts.height),
        facts.format,
        facts.mips === 1 ? l10n.t("1 mip") : l10n.t("{0} mips", facts.mips),
        ...(facts.alpha === null
            ? []
            : [
                  facts.alpha
                      ? l10n.t("Alpha channel")
                      : l10n.t("No alpha channel"),
              ]),
    ].join(" - ");
}

const hex = (value: number): string =>
    value.toString(16).toUpperCase().padStart(2, "0");

/** A texel's place, its colour and its alpha, in the hex an image editor shows them in. */
export function texelReadout(
    texel: Point,
    rgba: readonly [number, number, number, number] | readonly number[],
): string {
    return l10n.t(
        "{0}, {1} - {2} - A {3}",
        texel.x,
        texel.y,
        hex(rgba[0]) + hex(rgba[1]) + hex(rgba[2]),
        hex(rgba[3]),
    );
}

/** A zoom in percent of the actual size. */
export function zoomPercent(zoom: number): string {
    return `${Math.round(zoom * 100)}%`;
}

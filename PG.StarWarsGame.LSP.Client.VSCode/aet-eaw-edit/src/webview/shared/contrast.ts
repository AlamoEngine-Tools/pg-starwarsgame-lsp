// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Contrast between two colours as WCAG measures it, and the way there from the text a stylesheet
// or the editor holds a colour as.
//
// Two consumers: the faction colour review in the preview, where the ratio first lived, and the
// role-pair test that holds every colour role to its ratio in every theme VS Code ships (#488).

/** An opaque colour, each channel 0 to 255. */
export interface Rgb {
    r: number;
    g: number;
    b: number;
}

/** A colour and how much of what lies under it it covers, 0 to 1. */
export interface Rgba extends Rgb {
    alpha: number;
}

/** One sRGB channel, 0 to 255, as linear light. */
export function channelToLinear(value: number): number {
    const scaled = Math.min(255, Math.max(0, value)) / 255;
    return scaled <= 0.04045
        ? scaled / 12.92
        : ((scaled + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance. */
export function relativeLuminance(colour: Rgb): number {
    return (
        0.2126 * channelToLinear(colour.r) +
        0.7152 * channelToLinear(colour.g) +
        0.0722 * channelToLinear(colour.b)
    );
}

/** WCAG contrast ratio, between 1 and 21. Order does not matter. */
export function contrastRatio(first: Rgb, second: Rgb): number {
    const a = relativeLuminance(first);
    const b = relativeLuminance(second);

    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * A colour as a stylesheet or the editor writes it: `#rgb`, `#rrggbb`, `#rrggbbaa`, or `rgb()` and
 * `rgba()` with comma-separated channels. Anything else is null, never a guess: a role that
 * resolves to something unreadable has to fail its test, not pass it on a default.
 */
export function parseColour(text: string): Rgba | null {
    const value = text.trim().toLowerCase();

    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value);
    if (hex) {
        const digits =
            hex[1].length === 3
                ? [...hex[1]].map((digit) => digit + digit).join("")
                : hex[1];
        const channel = (at: number) =>
            Number.parseInt(digits.slice(at, at + 2), 16);

        return {
            r: channel(0),
            g: channel(2),
            b: channel(4),
            alpha: digits.length === 8 ? channel(6) / 255 : 1,
        };
    }

    const number = String.raw`\s*(\d+(?:\.\d+)?)\s*`;
    const rgb = new RegExp(
        `^rgba?\\(${number},${number},${number}(?:,${number})?\\)$`,
    ).exec(value);
    if (rgb) {
        return {
            r: Number(rgb[1]),
            g: Number(rgb[2]),
            b: Number(rgb[3]),
            alpha: rgb[4] === undefined ? 1 : Math.min(1, Number(rgb[4])),
        };
    }

    return null;
}

/** What is seen where `top` lies over `bottom`: source-over on the sRGB values, as a browser does. */
export function over(top: Rgba, bottom: Rgb): Rgb {
    const mix = (above: number, below: number) =>
        above * top.alpha + below * (1 - top.alpha);

    return {
        r: mix(top.r, bottom.r),
        g: mix(top.g, bottom.g),
        b: mix(top.b, bottom.b),
    };
}

/**
 * `share` of `first` with the rest of `second`, as CSS `color-mix(in srgb)` mixes them: each
 * colour weighed by what it covers.
 */
export function mixColours(first: Rgba, second: Rgba, share: number): Rgba {
    const alpha = first.alpha * share + second.alpha * (1 - share);
    if (alpha === 0) {
        return { r: 0, g: 0, b: 0, alpha: 0 };
    }

    const channel = (a: number, b: number) =>
        (a * first.alpha * share + b * second.alpha * (1 - share)) / alpha;

    return {
        r: channel(first.r, second.r),
        g: channel(first.g, second.g),
        b: channel(first.b, second.b),
        alpha,
    };
}

/**
 * `base` with `percent` of `towards` mixed in, as text a stylesheet and a canvas both take. A
 * colour that cannot be read leaves `base` as it is.
 */
export function mixedTowards(
    base: string,
    towards: string,
    percent: number,
): string {
    const [from, to] = [parseColour(base), parseColour(towards)];
    if (from === null || to === null) {
        return base;
    }

    const mixed = mixColours(to, from, percent / 100);
    const short = (value: number) => Math.round(value * 1000) / 1000;

    return `rgba(${short(mixed.r)}, ${short(mixed.g)}, ${short(mixed.b)}, ${short(mixed.alpha)})`;
}

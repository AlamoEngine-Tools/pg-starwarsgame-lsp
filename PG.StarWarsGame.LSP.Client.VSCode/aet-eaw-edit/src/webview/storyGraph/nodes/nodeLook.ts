// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// How a story node is coloured: by the branch it is on, and by its type's family.

import { CSSProperties } from "react";
import { type Session } from "../editor/handle";
import { BAND_WASH, stepToken, TILE_WASH } from "../palette";

/** Themed chart colour for a branch - shared by the node glow and the edge glow. */
export function branchColor(session: Session, branch: string): string {
    return `var(${session.branchColourOf(branch)})`;
}

/**
 * The sankey node glow: a faint branch-coloured background tint plus a soft outer halo, so a
 * branch's member nodes read as belonging to the same coloured strand as its edges. `withBorder`
 * also tints the border (virtual junctions have no lifecycle border to preserve; event nodes keep
 * theirs). One modest box-shadow per branched node - far cheaper than the per-edge SVG filter it
 * replaces. `color-mix` derives the translucent tints from the theme's chart colour.
 */
export function branchGlowStyle(
    session: Session,
    branch: string | null,
    withBorder: boolean,
): CSSProperties | undefined {
    if (!branch) {
        return undefined;
    }
    const c = branchColor(session, branch);
    const tint = `color-mix(in srgb, ${c} 14%, transparent)`;
    const style: CSSProperties = {
        background: `linear-gradient(${tint}, ${tint}), var(--colour-panel)`,
        boxShadow: `0 0 8px 1px color-mix(in srgb, ${c} 45%, transparent)`,
    };
    if (withBorder) {
        style.borderColor = `color-mix(in srgb, ${c} 75%, transparent)`;
    }
    return style;
}

/** A palette step's colour family as a CSS colour; see `stepToken`, which the canvas shares. */
export function stepColor(category: string, name: string | null): string {
    // l10n-exempt: a CSS colour value
    return `var(${stepToken(category, name)})`;
}

/** A tile/badge background: its family colour washed into the widget background (matches the palette). */
export function fadedBg(color: string): string {
    // l10n-exempt: a CSS colour value
    return `color-mix(in srgb, ${color} ${TILE_WASH}%, var(--colour-panel))`;
}

/**
 * An event's headband: its trigger's family colour washed into the panel more strongly than a tile
 * is, so the band reads as the node's head and the reward strip below it as the lighter part.
 */
export function bandBg(color: string): string {
    // l10n-exempt: a CSS colour value
    return `color-mix(in srgb, ${color} ${BAND_WASH}%, var(--colour-panel))`;
}

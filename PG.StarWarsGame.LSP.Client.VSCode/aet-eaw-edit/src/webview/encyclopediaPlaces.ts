// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Where the encyclopedia card's header rows sit: the positions a mod sets in GameConstants, read the
// way the alignment of each row's text component says.
//
// The engine adds the name, the cost and the class line at an x, and what that x means follows the
// row's justification: a left-justified row is placed by its left edge, a centred one by its centre
// and a right-justified one by its right edge. The body's lines are added at no x of their own and
// are justified inside the body's own box, which is plain text alignment.
//
// The portrait's and the class line's vertical offsets go to the same vertical parameter of their
// component, each moving its row by its own change. The card's tops for both were measured off the
// shipped game, so each moves by what a mod changes from the shipped value.

import type {
    EncyclopediaLayout,
    EncyclopediaOffsets,
} from "../protocol/encyclopedia";

/** The shipped offsets the card's portrait and class line tops were measured at. */
export const MEASURED_AT: Pick<EncyclopediaOffsets, "iconY" | "classY"> = {
    iconY: -12,
    classY: 5,
};

export type Alignment = "left" | "center" | "right";

/** A row placed at an x, by the edge or the centre its alignment names. */
export interface Anchor {
    x: number;
    alignment: Alignment;
}

export interface HeaderPlaces {
    /**
     * The name's and the class line's x. Nothing is left holding empty space: with no blip the rows
     * move left by the blip's own offset, with no portrait they close the portrait's share too, and
     * with neither they start where the blip would have.
     */
    textLeft: number;
    name: Anchor;
    cost: Anchor;
    classLine: Anchor;
    /** The portrait's top. */
    iconTop: number;
    /** The class row's top. */
    classTop: number;
}

/** A text style's alignment as the server names it; anything else reads as left, its default. */
export function alignmentOf(value: string): Alignment {
    return value === "center" || value === "right" ? value : "left";
}

/**
 * The header's places for one card.
 *
 * `measured` is where the card draws the portrait's and the class row's tops at the shipped
 * offsets; see {@link MEASURED_AT}.
 */
export function headerPlaces(
    layout: Pick<
        EncyclopediaLayout,
        "offsets" | "header" | "costText" | "body"
    >,
    shown: { blip: boolean; icon: boolean },
    measured: { iconTop: number; classTop: number },
): HeaderPlaces {
    const offsets = layout.offsets;
    const textLeft =
        !shown.icon && !shown.blip
            ? offsets.population
            : !shown.blip
              ? offsets.name - offsets.population
              : !shown.icon
                ? offsets.name - (offsets.iconX - offsets.population)
                : offsets.name;

    return {
        textLeft,
        name: { x: textLeft, alignment: alignmentOf(layout.header.alignment) },
        cost: {
            x: offsets.cost,
            alignment: alignmentOf(layout.costText.alignment),
        },
        classLine: {
            x: textLeft,
            alignment: alignmentOf(layout.body.alignment),
        },
        iconTop: measured.iconTop + (offsets.iconY - MEASURED_AT.iconY),
        classTop: measured.classTop + (offsets.classY - MEASURED_AT.classY),
    };
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type {
    EncyclopediaLayout,
    EncyclopediaOffsets,
    EncyclopediaTextStyle,
} from "../protocol/encyclopedia";
import { headerPlaces } from "./encyclopediaPlaces";

/** The positions Empire at War ships in GameConstants. */
const SHIPPED: EncyclopediaOffsets = {
    population: 11,
    name: 68,
    cost: 258,
    iconX: 39,
    iconY: -12,
    classY: 5,
};

function style(alignment: string): EncyclopediaTextStyle {
    return { alignment } as unknown as EncyclopediaTextStyle;
}

function layout(
    offsets: EncyclopediaOffsets,
    alignments: { header?: string; costText?: string; body?: string } = {},
): EncyclopediaLayout {
    return {
        offsets,
        header: style(alignments.header ?? "left"),
        costText: style(alignments.costText ?? "right"),
        body: style(alignments.body ?? "left"),
    } as unknown as EncyclopediaLayout;
}

/** Where the card's portrait and class row were measured on the shipped game. */
const MEASURED = { iconTop: 1, classTop: 20 };
const SHOWN = { blip: true, icon: true };

describe("the encyclopedia card's header places", () => {
    it("draws the shipped card where it was measured, the cost at its offset", () => {
        const places = headerPlaces(layout(SHIPPED), SHOWN, MEASURED);

        assert.deepEqual(places, {
            textLeft: 68,
            name: { x: 68, alignment: "left" },
            cost: { x: 258, alignment: "right" },
            classLine: { x: 68, alignment: "left" },
            iconTop: 1,
            classTop: 20,
        });
    });

    it("moves the cost, the portrait and the class row with the positions a mod sets", () => {
        const places = headerPlaces(
            layout({ ...SHIPPED, cost: 200, iconY: -20, classY: 15 }),
            SHOWN,
            MEASURED,
        );

        assert.equal(places.cost.x, 200);
        assert.equal(places.iconTop, -7);
        assert.equal(places.classTop, 30);
    });

    it("places a row by the edge or centre its alignment names", () => {
        const places = headerPlaces(
            layout(SHIPPED, {
                header: "center",
                costText: "left",
                body: "right",
            }),
            SHOWN,
            MEASURED,
        );

        assert.deepEqual(places.name, { x: 68, alignment: "center" });
        assert.deepEqual(places.cost, { x: 258, alignment: "left" });
        assert.deepEqual(places.classLine, { x: 68, alignment: "right" });
    });

    it("closes up the name and the class line where there is no blip or no portrait", () => {
        const at = (blip: boolean, icon: boolean): number =>
            headerPlaces(layout(SHIPPED), { blip, icon }, MEASURED).textLeft;

        assert.equal(at(false, true), 57);
        assert.equal(at(true, false), 40);
        assert.equal(at(false, false), 11);
    });
});

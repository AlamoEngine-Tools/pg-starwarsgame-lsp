// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type Holder, isOutside, matching } from "./useMenuDismiss";

/** A stand-in for an element that holds the given targets. */
const holding = (...held: object[]): Holder => ({
    contains: (node) => held.includes(node as object),
});

/**
 * The reward list closed when its own rows were scrolled: its wheel listener closed on any wheel,
 * as the path menu's did, and only the list has rows to scroll.
 */
describe("what lies outside a portalled menu", () => {
    const row = {} as EventTarget;
    const canvas = {} as EventTarget;

    it("is not a row of the menu itself", () => {
        assert.equal(isOutside(row, [holding(row)]), false);
    });

    it("is anything the menu does not hold", () => {
        assert.equal(isOutside(canvas, [holding(row)]), true);
    });

    it("is not the button that opened the menu", () => {
        const button = {} as EventTarget;
        assert.equal(isOutside(button, [holding(row), holding(button)]), false);
    });

    it("is everything while the menu is not mounted yet", () => {
        assert.equal(isOutside(row, [null, undefined]), true);
    });
});

/**
 * The column filter and the preview's popovers are opened by one button among many - a header's
 * filter, the pill in a title - and pressing any of them is the button's own press.
 */
describe("the buttons a selector matches, as one holder", () => {
    const under = (selector: string): EventTarget =>
        ({
            closest: (wanted: string) => (wanted === selector ? {} : null),
        }) as unknown as EventTarget;

    it("holds whatever lies under a matching button", () => {
        assert.equal(
            isOutside(under(".th-filter"), [matching(".th-filter")]),
            false,
        );
    });

    it("does not hold what lies under another", () => {
        assert.equal(
            isOutside(under(".anim-set-pill"), [matching(".th-filter")]),
            true,
        );
    });

    it("does not hold what is not an element", () => {
        assert.equal(
            isOutside({} as EventTarget, [matching(".th-filter")]),
            true,
        );
    });
});

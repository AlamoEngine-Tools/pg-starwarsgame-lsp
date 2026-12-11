// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type Holder, isOutside } from "./PortalMenu";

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

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEFAULT_MAX_ROWS, maxRowsFrom } from "./modBrowserRows";

describe("the setting for the Mod Browser's rows", () => {
    it("is the number it holds", () => {
        assert.equal(maxRowsFrom(1), 1);
        assert.equal(maxRowsFrom(5000), 5000);
    });

    it("limits nothing once it is emptied", () => {
        assert.equal(maxRowsFrom(null), null);
    });

    /** The file is edited by hand too, and none of these says how many rows are meant. */
    it("is the default for anything else", () => {
        for (const junk of [
            undefined,
            0,
            -200,
            1.5,
            NaN,
            Infinity,
            "5000",
            true,
        ]) {
            assert.equal(maxRowsFrom(junk), DEFAULT_MAX_ROWS, String(junk));
        }
    });
});

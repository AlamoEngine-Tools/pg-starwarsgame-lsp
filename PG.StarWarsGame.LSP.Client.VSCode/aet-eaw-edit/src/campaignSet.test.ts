// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { setNameProblem } from "./campaignSet";

describe("setNameProblem", () => {
    it("takes a new name as it is written", () => {
        assert.equal(setNameProblem("Story_Set_2", "Story_Set"), undefined);
        // A change of case alone is a rename too.
        assert.equal(setNameProblem("story_set", "Story_Set"), undefined);
    });

    it("says why an empty name or the unchanged one renames nothing", () => {
        assert.equal(typeof setNameProblem("", "Story_Set"), "string");
        assert.equal(typeof setNameProblem("   ", "Story_Set"), "string");
        assert.equal(typeof setNameProblem("Story_Set", "Story_Set"), "string");
        assert.equal(
            typeof setNameProblem(" Story_Set ", "Story_Set"),
            "string",
        );
    });

    // The value is written as XML text: these would break the tag it sits in.
    it("refuses a character the XML could not hold", () => {
        for (const name of ["A<B", "A>B", "A&B"]) {
            assert.equal(typeof setNameProblem(name, "Story_Set"), "string");
        }
    });
});

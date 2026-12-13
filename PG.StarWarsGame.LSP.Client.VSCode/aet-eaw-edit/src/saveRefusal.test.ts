// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { refusedClosingSave, refusedSave } from "./saveRefusal";

describe("refusedSave", () => {
    // The editor counts its staged changes from 1.
    it("names the change the server refused", () => {
        assert.equal(
            refusedSave("The key exists already.", 2),
            "EaWEdit: Could not save change 3 - The key exists already.",
        );
    });

    it("names no change where the whole batch was refused", () => {
        assert.equal(
            refusedSave("The file changed on disk.", undefined),
            "EaWEdit: Could not save - The file changed on disk.",
        );
    });

    it("says so when the server gave no reason", () => {
        assert.equal(
            refusedSave(undefined, undefined),
            "EaWEdit: Could not save - unknown error",
        );
    });
});

describe("refusedClosingSave", () => {
    it("names the closed graph, and the change where one was refused", () => {
        assert.equal(
            refusedClosingSave("The event exists already.", 0),
            "EaWEdit: Could not save change 1 of the closed story graph - The event exists already.",
        );
        assert.equal(
            refusedClosingSave("The file changed on disk.", undefined),
            "EaWEdit: Could not save the closed story graph - The file changed on disk.",
        );
    });
});

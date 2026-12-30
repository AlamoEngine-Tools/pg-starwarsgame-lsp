// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { selectAllTarget } from "./selectAll";

/**
 * Select All is the editor's command, so the preview hears it wherever its keys are. A field that is
 * being typed into keeps the command for its own text, as it does in every editor.
 */
describe("what Select All acts on", () => {
    it("is the field that has the keys, whether or not the tree is listed", () => {
        assert.equal(selectAllTarget({ tagName: "INPUT" }, true), "field");
        assert.equal(selectAllTarget({ tagName: "TEXTAREA" }, false), "field");
    });

    it("is the tree's rows while the tree is listed and no field has the keys", () => {
        assert.equal(selectAllTarget({ tagName: "LI" }, true), "rows");
        assert.equal(selectAllTarget({ tagName: "BUTTON" }, true), "rows");
        assert.equal(selectAllTarget(null, true), "rows");
    });

    it("is nothing in a lens that lists no tree", () => {
        assert.equal(selectAllTarget({ tagName: "BODY" }, false), "nothing");
        assert.equal(selectAllTarget(null, false), "nothing");
    });
});

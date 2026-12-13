// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import * as l10n from "@vscode/l10n";

describe("LOC_CATEGORY", () => {
    /** The server's own words for a file's kind: a translated one would match no file. */
    it("is never translated", async () => {
        l10n.config({
            contents: { text: "TRANSLATED", credits: "TRANSLATED" },
        });
        try {
            // Read while the catalogue is set, as a webview does.
            const { LOC_CATEGORY } = await import("./localisation.js");

            assert.deepEqual(LOC_CATEGORY, {
                text: "text",
                credits: "credits",
            });
        } finally {
            l10n.config({ contents: {} });
        }
    });
});

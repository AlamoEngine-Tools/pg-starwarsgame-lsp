// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { translated } from "../testing/translated";
import {
    CONVERTIBLE_FORMATS,
    formatItems,
    LOC_FORMATS,
} from "./localisationFormats";

describe("formatItems", () => {
    // The server reads the id. A translated label sent in its place breaks the conversion with the
    // first catalogue that translates it.
    it("keeps each format's id and name whatever the catalogue calls them", () => {
        const items = translated(
            {
                CSV: "TRANSLATED",
                "Comma-separated values (.csv)": "TRANSLATED CSV",
            },
            () => formatItems(CONVERTIBLE_FORMATS),
        );

        assert.deepEqual(
            items.map((item) => [item.id, item.label]),
            [
                ["CSV", "CSV"],
                ["XML", "XML"],
                ["NLS", "NLS"],
            ],
        );
        assert.equal(items[0].description, "TRANSLATED CSV");
    });

    it("puts the format asked for first and keeps the others in order", () => {
        assert.deepEqual(
            formatItems(CONVERTIBLE_FORMATS, "NLS").map((item) => item.id),
            ["NLS", "CSV", "XML"],
        );
    });

    it("keeps the order when the format asked for is not offered", () => {
        assert.deepEqual(
            formatItems(CONVERTIBLE_FORMATS, "DAT").map((item) => item.id),
            ["CSV", "XML", "NLS"],
        );
    });

    // DAT is what an export writes: a project may load it, a file is never converted to it.
    it("offers DAT to a project and never as a conversion", () => {
        assert.deepEqual([...LOC_FORMATS], ["DAT", "CSV", "XML", "NLS"]);
        assert.equal(
            (CONVERTIBLE_FORMATS as readonly string[]).includes("DAT"),
            false,
        );
    });
});

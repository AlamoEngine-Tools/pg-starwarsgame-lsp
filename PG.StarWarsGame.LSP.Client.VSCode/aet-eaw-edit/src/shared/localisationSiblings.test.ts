// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { LocProjectInfo } from "../protocol";
import { siblingsOf } from "./localisationSiblings";

function file(filePath: string, language?: string): LocProjectInfo {
    return {
        label: filePath.slice(filePath.lastIndexOf("/") + 1),
        filePath,
        resourceType: "Dat",
        projectName: "Root",
        rank: 1,
        category: "credits",
        language,
    };
}

describe("siblingsOf", () => {
    const english = file("/mod/text/CreditsText_ENGLISH.dat", "ENGLISH");
    const german = file("/mod/text/creditstext_german.dat", "GERMAN");

    it("finds the same file in other languages, whatever case it is written in", () => {
        const others = [
            file("/mod/other/CreditsText_FRENCH.dat", "FRENCH"),
            file("/mod/text/Tips_GERMAN.dat", "GERMAN"),
            file("/mod/text/CreditsText_GERMAN.properties", "GERMAN"),
        ];

        assert.deepEqual(siblingsOf(english, [english, german, ...others]), [
            german,
        ]);
    });

    it("finds none for a file that holds every language itself", () => {
        const csv = file("/mod/text/CreditsText.csv");

        assert.deepEqual(siblingsOf(csv, [csv, english, german]), []);
        assert.deepEqual(siblingsOf(english, [csv]), []);
    });
});

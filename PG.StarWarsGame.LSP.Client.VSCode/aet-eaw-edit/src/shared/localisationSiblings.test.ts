// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { LocProjectInfo } from "../protocol";
import { logicalFiles, siblingsOf } from "./localisationSiblings";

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

describe("logicalFiles", () => {
    function text(
        filePath: string,
        language?: string,
        projectName = "Root",
        rank = 1,
    ): LocProjectInfo {
        return {
            ...file(filePath, language),
            category: "text",
            projectName,
            rank,
        };
    }

    it("lists a set of language files once, named without its language", () => {
        const files = logicalFiles(
            [
                text("/mod/text/MasterTextFile_ENGLISH.dat", "ENGLISH"),
                text("/mod/text/MasterTextFile_GERMAN.dat", "GERMAN"),
            ],
            "text",
        );

        assert.deepEqual(files, [
            {
                label: "mastertextfile.dat",
                filePath: "/mod/text/MasterTextFile_ENGLISH.dat",
                projectName: "Root",
            },
        ]);
    });

    it("keeps a file that holds every language as itself", () => {
        const files = logicalFiles(
            [text("/mod/text/MasterTextFile.csv")],
            "text",
        );

        assert.deepEqual(
            files.map((f) => f.label),
            ["MasterTextFile.csv"],
        );
    });

    it("lists the project's own file before its dependency's of the same name", () => {
        const files = logicalFiles(
            [
                text(
                    "/core/text/MasterTextFile_ENGLISH.dat",
                    "ENGLISH",
                    "Core",
                    1,
                ),
                text(
                    "/mod/text/MasterTextFile_ENGLISH.dat",
                    "ENGLISH",
                    "Mod",
                    2,
                ),
                text("/mod/text/MasterTextFile_GERMAN.dat", "GERMAN", "Mod", 2),
            ],
            "text",
        );

        assert.deepEqual(
            files.map((f) => [f.projectName, f.filePath]),
            [
                ["Mod", "/mod/text/MasterTextFile_ENGLISH.dat"],
                ["Core", "/core/text/MasterTextFile_ENGLISH.dat"],
            ],
        );
    });

    it("leaves out the files of the other kind", () => {
        const credits = file("/mod/text/CreditsText_ENGLISH.dat", "ENGLISH");
        const master = text("/mod/text/MasterTextFile.csv");

        assert.deepEqual(
            logicalFiles([credits, master], "text").map((f) => f.label),
            ["MasterTextFile.csv"],
        );
    });
});

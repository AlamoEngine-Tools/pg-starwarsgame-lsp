// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    ALL_LEVELS,
    applyProblemFilter,
    fileOf,
    groupByFile,
    lineAndColumn,
    type ListedProblem,
    problemDetail,
    problemLine,
    problemTip,
    worstFindings,
} from "./problemList";

const problem = (over: Partial<ListedProblem>): ListedProblem => ({
    key: over.message ?? "p",
    level: "warning",
    message: "",
    source: null,
    code: null,
    place: null,
    file: null,
    open: null,
    ...over,
});

/** Each panel drew its problems its own way; the Problems view's row is the one every panel now draws. */
describe("a problem as the Problems view draws it", () => {
    it("follows the message with source(code)", () => {
        assert.equal(
            problemDetail(
                problem({ source: "aetswg", code: "aetswg-009-0002" }),
            ),
            "aetswg(aetswg-009-0002)",
        );
    });

    it("shows a source alone where there is no code", () => {
        assert.equal(
            problemDetail(problem({ source: "render-time" })),
            "render-time",
        );
    });

    it("shows nothing where there is neither", () => {
        assert.equal(problemDetail(problem({})), "");
    });

    it("counts lines and columns from one, as the editor does", () => {
        assert.equal(lineAndColumn(213, 8), "Ln 214, Col 9");
        assert.equal(lineAndColumn(null, 8), null);
    });

    it("names the level in its tooltip, information included", () => {
        assert.equal(
            problemTip(problem({ level: "info", message: "Untested" })),
            "Info: Untested",
        );
        assert.equal(
            problemTip(problem({ level: "error", message: "Wrong" })),
            "Error: Wrong",
        );
    });

    it("copies as one line: the file and place, the level, the message, source(code)", () => {
        assert.equal(
            problemLine(
                problem({
                    level: "info",
                    message: "ABILITY_SLOT is untested",
                    source: "aetswg",
                    code: "aetswg-003-0015",
                    place: "Ln 7, Col 18",
                    file: fileOf("file:///m/Data/XML/Story_Info.xml"),
                }),
            ),
            "Story_Info.xml [Ln 7, Col 18]: Info: ABILITY_SLOT is untested aetswg(aetswg-003-0015)",
        );
        assert.equal(
            problemLine(problem({ level: "error", message: "Wrong" })),
            "Error: Wrong",
        );
    });

    it("names a file by its name and the folders from Data on", () => {
        assert.deepEqual(
            fileOf("file:///d%3A/mods/Tartan/Data/XML/Story/Story_Empire.xml"),
            {
                key: "file:///d%3A/mods/Tartan/Data/XML/Story/Story_Empire.xml",
                name: "Story_Empire.xml",
                dir: "Data/XML/Story",
            },
        );
        assert.deepEqual(
            fileOf("file:///c%3A/temp/mod/text/mastertextfile.csv"),
            {
                key: "file:///c%3A/temp/mod/text/mastertextfile.csv",
                name: "mastertextfile.csv",
                dir: "text",
            },
        );
    });
});

describe("filtering a list of problems", () => {
    const list = [
        problem({
            message: "Event_Param2 names a flag no reward sets",
            code: "aetswg-009-0002",
            level: "warning",
        }),
        problem({
            message: "ABILITY_SLOT is untested",
            code: "aetswg-003-0015",
            level: "info",
            place: "Ln 7, Col 5",
        }),
        problem({
            message: "TEXT_UNIT_TARTAN appears twice",
            level: "error",
            place: "Row 214, Key",
        }),
    ];
    const messages = (shown: ListedProblem[]): string[] =>
        shown.map((p) => p.message);

    it("keeps every problem with an empty filter and every level", () => {
        assert.equal(
            applyProblemFilter(list, { text: "", levels: ALL_LEVELS }).length,
            3,
        );
    });

    it("matches the message, the code and the place, in any case", () => {
        assert.deepEqual(
            messages(
                applyProblemFilter(list, { text: "flag", levels: ALL_LEVELS }),
            ),
            ["Event_Param2 names a flag no reward sets"],
        );
        assert.deepEqual(
            messages(
                applyProblemFilter(list, {
                    text: "003-0015",
                    levels: ALL_LEVELS,
                }),
            ),
            ["ABILITY_SLOT is untested"],
        );
        assert.deepEqual(
            messages(
                applyProblemFilter(list, {
                    text: "row 214",
                    levels: ALL_LEVELS,
                }),
            ),
            ["TEXT_UNIT_TARTAN appears twice"],
        );
    });

    it("leaves out what a term after ! matches, and takes terms apart at commas", () => {
        assert.deepEqual(
            messages(
                applyProblemFilter(list, {
                    text: "!untested, !twice",
                    levels: ALL_LEVELS,
                }),
            ),
            ["Event_Param2 names a flag no reward sets"],
        );
    });

    it("shows only the levels that are switched on", () => {
        assert.deepEqual(
            messages(
                applyProblemFilter(list, {
                    text: "",
                    levels: new Set(["error", "info"]),
                }),
            ),
            ["ABILITY_SLOT is untested", "TEXT_UNIT_TARTAN appears twice"],
        );
    });
});

describe("grouping a list of problems by file", () => {
    it("keeps the order files first appear in, and the problems in theirs", () => {
        const a = fileOf("file:///m/Data/XML/A.xml");
        const b = fileOf("file:///m/Data/XML/B.xml");
        const groups = groupByFile([
            problem({ message: "1", file: b }),
            problem({ message: "2", file: a }),
            problem({ message: "3", file: b }),
            problem({ message: "4", file: null }),
        ]);

        assert.deepEqual(
            groups.map((g) => [
                g.file?.name ?? null,
                g.problems.map((p) => p.message),
            ]),
            [
                [null, ["4"]],
                ["B.xml", ["1", "3"]],
                ["A.xml", ["2"]],
            ],
        );
    });
});

/** The worst finding against each thing a list's findings name: what that thing is squiggled with. */
describe("the worst finding against each thing", () => {
    it("keeps the worst level of a thing, with its message, and leaves out a finding that names nothing", () => {
        const found = worstFindings(
            [
                { id: "HP_00", severity: "info", message: "Into the hull" },
                { id: "hp_00", severity: "error", message: "No bone" },
                { id: "HP_01", severity: "warning", message: "Wide cone" },
                { id: null, severity: "error", message: "No model" },
            ],
            (finding) => finding.id,
        );

        assert.deepEqual([...found.keys()].sort(), ["hp_00", "hp_01"]);
        assert.deepEqual(found.get("hp_00"), {
            level: "error",
            message: "No bone",
        });
    });
});

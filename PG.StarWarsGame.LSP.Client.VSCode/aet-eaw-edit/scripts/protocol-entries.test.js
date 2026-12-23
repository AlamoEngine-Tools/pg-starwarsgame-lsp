// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");

const {asserted, assertedByServer, missing, stale} = require("./protocol-entries");

const entry = (...expected) => ({title: "A panel", setup: [], steps: [], expected, notes: ""});

describe("what a UI spec asserts", () => {
    it("holds the words, the diagnostic IDs and the counts, and no negated one", () => {
        const spec = asserted(`
            expect(titles).toContain("Everything is loaded");
            expect(finding.code).toBe("aetswg-014-0023");
            expect(rows).toHaveLength(4);
            expect(titles).not.toContain("Load the rest");
            expect(rows.length).toBe(1);
        `);
        assert.deepEqual(spec, {texts: [["Everything is loaded"], ["aetswg-014-0023"]], counts: [4]});
    });

    it("reads a constant, a list and the parts of a template", () => {
        const spec = asserted(`
            const TITLES = ["Game Data", "Story"];
            expect(await outlines()).toEqual(TITLES);
            expect(foot).toBe(\`Showing \${n} of the rows\`);
        `);
        assert.deepEqual(spec.texts, [["Game Data"], ["Story"], ["of the rows"]]);
    });

    it("takes the wordings of a pattern as one text, of which one is seen", () => {
        const spec = asserted("expect(note).toMatch(/^Not found in the game|Packed - no file$/);");
        assert.deepEqual(spec.texts, [["Not found in the game", "Packed - no file"]]);
    });

    it("reads a finding written as line, ID and message as its ID and its message", () => {
        const spec = asserted(`
            expect(findingLines(all)).toEqual([
                "3 aetswg-003-0058 'SPEECH' is no number: WAIT reads it as 0.",
                \`16 aetswg-004-0026 Model 'A' was not found. Object 'B' \${none}\`,
            ]);
        `);
        assert.deepEqual(spec.texts, [
            ["aetswg-003-0058"],
            ["'SPEECH' is no number: WAIT reads it as 0."],
            ["aetswg-004-0026"],
            ["Model 'A' was not found. Object 'B"],
        ]);
    });

    // A path, a class, a severity's number and a number a call takes are on no screen.
    it("leaves out what no window shows", () => {
        const spec = asserted(`
            expect(tab.viewType).toBe("aetPreviewPanel");
            expect(finding.severity).toBe(2);
            expect(file).toContain("Data/XML/Units.xml");
            expect(button).toBe("codicon-close");
            expect(size).toBe(Math.floor(7) + 1);
            expect(text).toContain("Parameters1");
        `);
        assert.deepEqual(spec, {texts: [], counts: []});
    });
});

describe("what a server test asserts", () => {
    const source = `
        [Fact]
        public async Task XML_21_AStrayEndTag_IsReported()
        {
            var found = await document.FindingAsync("not an assertion of a text");
            Assert.Equal("aetswg-012-3002", found.Code);
            Assert.Contains("End tag 'A' closes " +
                            "nothing here", found.Message);
            Assert.DoesNotContain("Never said to anyone", found.Message);
        }

        public async Task XML_22_Another()
        {
            Assert.Contains("Belongs to the other entry", found.Message);
        }`;

    it("belongs to the entry its method is named after, with joined literals as one text", () => {
        assert.deepEqual(assertedByServer(source, "XML-21"), {
            tests: ["XML_21_AStrayEndTag_IsReported"],
            texts: [["aetswg-012-3002"], ["End tag 'A' closes nothing here"]],
            counts: [],
        });
    });

    it("is nothing for an entry without a test", () => {
        assert.deepEqual(assertedByServer(source, "XML-23"), {tests: [], texts: [], counts: []});
    });
});

describe("what an entry does not say", () => {
    it("ignores case, code marks and the last full stop", () => {
        const spec = {texts: [["Everything is loaded."], ["Load more"]], counts: []};
        assert.deepEqual(missing(entry("the button reads 'everything is `loaded`'"), spec), ["Load more"]);
    });

    it("takes one wording of several, and a count as a figure or a word", () => {
        const spec = {texts: [["Not found", "Packed"]], counts: [3, 14, 250]};
        assert.deepEqual(missing(entry("three rows, 14 of them, Packed; 1250 in all"), spec), ["250"]);
    });

    it("names a text and a count once", () => {
        const spec = {texts: [["Load more"], ["Load more"]], counts: [5, 5]};
        assert.deepEqual(missing(entry("nothing"), spec), ["Load more", "5"]);
    });

    it("takes any value where a catalogue text has a placeholder", () => {
        const spec = {texts: [["The executable is version {0}, not {1}."]], counts: []};
        assert.deepEqual(missing(entry("'The executable is version 0.5.2, not 0.6.0'"), spec), []);
        assert.deepEqual(missing(entry("'The executable has version 0.5.2'"), spec), [
            "The executable is version {0}, not {1}.",
        ]);
    });
});

describe("what an entry quotes that is gone", () => {
    it("is a text of an earlier catalogue, with any value in its placeholder", () => {
        const said = entry("the status reads 'EaWEdit: 0 of 2 projects indexed'");
        const gone = "EaWEdit: {0} of {1} projects indexed";
        assert.deepEqual(stale(said, [gone], ["EaWEdit: {0} of {1} projects ready"]), [gone]);
    });

    it("is none that lost its full stop only, and none a text of today still covers", () => {
        const said = entry("it reads 'The file was not found on this computer.'");
        const today = "The file was not found on this computer.";
        assert.deepEqual(stale(said, ["The file was not found on this computer"], [today]), []);
        assert.deepEqual(stale(said, ["The file was not found"], [today]), []);
    });

    // Two words are also what prose says by itself.
    it("counts a short text only where it is quoted whole", () => {
        assert.deepEqual(stale(entry("this mod is drawn first"), ["This mod"], ["Game"]), []);
        assert.deepEqual(stale(entry("Origin 'This mod'"), ["This mod"], ["Game"]), ["This mod"]);
    });
});

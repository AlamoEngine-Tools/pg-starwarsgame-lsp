// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");

const {
    resxEntries,
    manifestEntries,
    bundleEntries,
    problemsIn,
    ratchetProblems,
    pruned,
} = require("./catalogue-texts");

const data = (key, value) => `<data name="${key}" xml:space="preserve"><value>${value}</value></data>`;

describe("catalogue texts", () => {
    it("reads a resx value, unescaped, and marks title keys as labels", () => {
        const xml =
            '<root><data name="FixTitle_Apply" xml:space="preserve"><value>Apply &lt;{0}&gt;.</value></data>' +
            '<data name="Thing_Missing" xml:space="preserve"><value>It is missing.</value></data></root>';
        assert.deepEqual(resxEntries(xml), [
            {source: "ServerMessages.resx", key: "FixTitle_Apply", text: "Apply <{0}>.", label: true, sentence: false},
            {source: "ServerMessages.resx", key: "Thing_Missing", text: "It is missing.", label: false, sentence: true},
        ]);
    });

    // #530: a server text is a sentence, and owes a full stop, unless its key is a label's or a fragment's.
    it("takes a server text for a sentence unless its key names a fragment", () => {
        const kind = (key) => {
            const [entry] = resxEntries(`<root>${data(key, "x")}</root>`);
            return entry.label ? "label" : entry.sentence ? "sentence" : "fragment";
        };
        assert.equal(kind("LuaDebugAdapter_SourceHasNoFilePath"), "sentence");
        assert.equal(kind("PreviewScene_BreakoffPropNotDefined"), "sentence");
        // a part another message is composed from
        assert.equal(kind("AbsorbBlasterApplicableUnitsRule_Consequence"), "fragment");
        assert.equal(kind("PositiveValue_Expectation"), "fragment");
        assert.equal(kind("SoundEntry_ShapeWeatherLoop"), "fragment");
        assert.equal(kind("AnimationOverride_ClipMovesFewerBones"), "fragment");
        assert.equal(kind("RunnableModLayout_LayerHasNoProjectFile"), "fragment");
        assert.equal(kind("TypeMigrator_UnknownType"), "fragment");
        assert.equal(kind("PreviewScene_AnimationFilesAndMore"), "fragment");
        // a hover or hint line, an action title, a status line, a group description
        assert.equal(kind("ValueTypeHint_FormatF"), "fragment");
        assert.equal(kind("StoryCommand_CreateStoryEvent"), "fragment");
        assert.equal(kind("XmlGameReader_RemoveEndTag"), "fragment");
        assert.equal(kind("ServerStatus_SchemaNotLoaded"), "fragment");
        assert.equal(kind("StorySimWorld_Destroyed"), "fragment");
        assert.equal(kind("DiagnosticGroupDescription_Enums"), "fragment");
    });

    it("tells a suppression finding from a suppression action", () => {
        const kind = (key) => {
            const [entry] = resxEntries(`<root>${data(key, "x")}</root>`);
            return entry.label ? "label" : entry.sentence ? "sentence" : "fragment";
        };
        assert.equal(kind("Suppression_ForThisLine"), "label");
        assert.equal(kind("Suppression_ReportOnGitHub"), "label");
        assert.equal(kind("Suppression_NoSuchRule"), "sentence");
        assert.equal(kind("Suppression_NoRules"), "sentence");
    });

    it("takes a bundle text marked as a message for a sentence", () => {
        const bundle = {"Save failed": "Save failed", "Not now": "Not now", Shown: "Shown"};
        const calls = [
            {text: "Save failed", label: false, message: true},
            {text: "Not now", label: true, message: false},
            {text: "Shown", label: false, message: false},
        ];
        assert.deepEqual(
            bundleEntries(bundle, calls).map((e) => [e.key, e.label, e.sentence]),
            [
                ["Save failed", false, true],
                ["Not now", true, false],
                ["Shown", false, false],
            ],
        );
    });

    it("reports a message without its full stop", () => {
        const found = problemsIn([{source: "s", key: "k", text: "It is missing", label: false, sentence: true}]);
        assert.deepEqual(found, ["s k: sentence-stop - a message ends without a full stop"]);
    });

    // Eight contexts read "EaWEdit: could not ..." while the others read "EaWEdit: Could not ...".
    it("reports a text shown after a colon that starts in lower case", () => {
        const found = problemsIn([
            {source: "s", key: "k", text: "could not reload the project", afterColon: true},
            {source: "s", key: "j", text: "Could not reload the project", afterColon: true},
        ]);
        assert.deepEqual(found, ["s k: capital-after-colon - 'c' follows 'EaWEdit: '"]);
    });

    it("marks a command title as a label and a setting description as prose", () => {
        const manifest = {
            contributes: {
                commands: [{command: "a.b", title: "%cmd.title%"}],
                configuration: {properties: {"a.c": {description: "%cfg.description%"}}},
            },
        };
        const nls = {"cmd.title": "Rebuild", "cfg.description": "Rebuilds it."};
        assert.deepEqual(manifestEntries(manifest, nls), [
            {source: "package.nls.json", key: "cmd.title", text: "Rebuild", label: true, sentence: false},
            {source: "package.nls.json", key: "cfg.description", text: "Rebuilds it.", label: false, sentence: false},
        ]);
    });

    it("reports each broken rule with its source and key", () => {
        const found = problemsIn([
            {source: "s", key: "k", text: "Open your file.", label: false},
            {source: "s", key: "ok", text: "Fine.", label: false},
        ]);
        assert.deepEqual(found, ["s k: second-person - 'your' addresses the reader"]);
    });

    // The recorded list is a ratchet: it holds the texts that carry a tool word today, and shrinks.
    it("reports a tool word in a text that is not recorded with it", () => {
        const entries = [{source: "s", key: "k", text: "LSP server is not running."}];
        assert.deepEqual(ratchetProblems(entries, {s: {k: ["LSP"]}}), [
            "s k: tool-word - 'server' is a word of the tool's inside",
        ]);
        assert.deepEqual(ratchetProblems(entries, {s: {k: ["LSP", "server"]}}), []);
        assert.deepEqual(ratchetProblems(entries, {}), [
            "s k: tool-word - 'LSP' is a word of the tool's inside",
            "s k: tool-word - 'server' is a word of the tool's inside",
        ]);
    });

    it("reports a record whose text lost the word, or is gone", () => {
        const entries = [{source: "s", key: "k", text: "EaWEdit is not running."}];
        assert.deepEqual(ratchetProblems(entries, {s: {k: ["LSP"], gone: ["baseline"]}}), [
            "s k: stale-record - 'LSP' is recorded and no longer in the text",
            "s gone: stale-record - the text is gone",
        ]);
    });

    it("prunes the records down and never up", () => {
        const entries = [
            {source: "s", key: "k", text: "LSP server is not running."},
            {source: "s", key: "new", text: "The baseline is missing."},
        ];
        assert.deepEqual(pruned(entries, {s: {k: ["LSP", "server", "layer"], gone: ["baseline"]}}), {
            s: {k: ["LSP", "server"]},
        });
    });
});

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");

const {textProblems} = require("./textRules");

const rules = (text, options) => textProblems(text, options).map((p) => p.rule);

describe("text rules", () => {
    it("passes a plain sentence", () => {
        assert.deepEqual(rules("The file '{0}' could not be read."), []);
    });

    it("finds a character outside ASCII", () => {
        assert.deepEqual(rules("Loading…"), ["ascii"]);
    });

    it("finds the reader addressed in second person", () => {
        assert.deepEqual(rules("Open the folder that holds your project."), ["second-person"]);
        assert.deepEqual(rules("If you want to start over, delete it."), ["second-person"]);
    });

    it("leaves second person inside code and placeholders alone", () => {
        assert.deepEqual(rules("Set `yourSetting` to {0}."), []);
    });

    it("finds a lower-case sentence after a colon", () => {
        assert.deepEqual(rules("Cannot convert: no target folder was given."), ["capital-after-colon"]);
    });

    it("accepts a capital, a value or code after a colon", () => {
        assert.deepEqual(rules("Cannot convert: The folder is missing."), []);
        assert.deepEqual(rules("Preview: {0}"), []);
        assert.deepEqual(rules("Set it: 'aet-eaw-edit.lsp.locale' decides."), []);
        assert.deepEqual(rules("Enable: `aet-eaw-edit.features.story`"), []);
        assert.deepEqual(rules("**Format:** float in `[0.0, 1.0]`"), []);
    });

    it("finds a full stop on a one-clause label", () => {
        assert.deepEqual(rules("Clear all filters.", {label: true}), ["label-stop"]);
    });

    it("keeps the stops of a label that runs to two sentences", () => {
        assert.deepEqual(rules("Clears the filters. The list shows everything again.", {label: true}), []);
    });

    it("leaves an ellipsis and a message's full stop alone", () => {
        assert.deepEqual(rules("Loading...", {label: true}), []);
        assert.deepEqual(rules("The file is empty."), []);
    });

    // #530: every sentence of a message ends in a full stop, a one-sentence message included.
    it("finds a one-sentence message without a full stop", () => {
        assert.deepEqual(rules("The source has no file path", {sentence: true}), ["sentence-stop"]);
        assert.deepEqual(rules("Cannot {0} while the debugger is {1}", {sentence: true}), ["sentence-stop"]);
        assert.deepEqual(rules("No root element: The game drops the whole file", {sentence: true}), ["sentence-stop"]);
        assert.deepEqual(rules("The source has no file path.", {sentence: true}), []);
    });

    it("asks no full stop of a text that is no message", () => {
        assert.deepEqual(rules("cannot absorb fire from any source"), []);
        assert.deepEqual(rules("Create story event '{0}'", {label: true}), []);
    });

    it("accepts a message that ends in a value, a question, an ellipsis or a colon", () => {
        assert.deepEqual(rules("File not found: {0}", {sentence: true}), []);
        assert.deepEqual(rules("A project file already exists - {0}", {sentence: true}), []);
        assert.deepEqual(rules("Discard all staged changes?", {sentence: true}), []);
        assert.deepEqual(rules("Indexing symbols...", {sentence: true}), []);
        assert.deepEqual(rules("The log holds these lines:", {sentence: true}), []);
    });

    it("accepts an inserted part after a full stop, which carries its own", () => {
        assert.deepEqual(rules("Model '{0}' was not found. {1}", {sentence: true}), []);
        assert.deepEqual(rules("File '{0}' was not found.{1}", {sentence: true}), []);
    });

    it("takes neither an abbreviation nor closing markup for an open sentence", () => {
        assert.deepEqual(rules("Filter the tree, e.g. HP_", {label: true}), []);
        assert.deepEqual(rules("**Format:** hex string, e.g. `0x0200` (= Shader Model 2.0)"), []);
        assert.deepEqual(rules("_No description available. Help with [a PR](https://example.org)._"), []);
        assert.deepEqual(rules("EaWEdit: Could not save - {0}{1}", {sentence: true}), []);
        assert.deepEqual(rules("Total: {0:N0}", {sentence: true}), []);
        assert.deepEqual(rules("Could not unpack the archive. {0,8}"), []);
    });

    it("finds a last sentence without a full stop, in a label too", () => {
        assert.deepEqual(rules("The machine running the game. Defaults to 127.0.0.1"), ["final-stop"]);
        assert.deepEqual(rules("Clears the filters. The list shows everything again", {label: true}), ["final-stop"]);
        assert.deepEqual(rules("Could not unpack the archive. {0}"), []);
        // A part of another sentence starts in lower case; the sentence around it carries the stop.
        assert.deepEqual(rules("the checksum did not match. Expected {0}, got {1}"), []);
        assert.deepEqual(rules("Version 0.2.0 of the schema"), []);
    });

    it("finds a count of the game's own data", () => {
        assert.deepEqual(rules("On the base game that is 18,281 files."), ["corpus-count"]);
        assert.deepEqual(rules("Declared by 1153 objects in the game."), ["corpus-count"]);
    });

    it("leaves versions, hex values and code numbers alone", () => {
        assert.deepEqual(rules("Shader Model 2.0, e.g. 0x0200 or version 0.2.0."), []);
        assert.deepEqual(rules("Four integers `0`-`255`."), []);
    });

    it("leaves limits, ports and links alone", () => {
        assert.deepEqual(rules("A member of 255 bytes or longer crashes the game."), []);
        assert.deepEqual(rules("The first free port from 1234 upward."), []);
        assert.deepEqual(rules("Expected [0, 360] against a 600-line reference."), []);
        assert.deepEqual(rules("Used by the [Text Editor](https://example.org/mods/1859)."), []);
    });
});

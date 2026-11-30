// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The localisation grid's host logic belongs to a session, not to a panel (#384).
//
// The grid's host side - reading a set of files as one table, validating and saving a staged batch,
// the baseline, the seed sources, the prompt for unsaved work - was written into the standalone
// editor's panel class. The grid becomes a page of the Mod Browser, whose panel is a different
// class, so the logic has to be something a panel OWNS rather than something a panel IS. These hold
// that shape: the session carries the logic, the standalone panel only hosts one, and the session
// never reaches back for the panel.

const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const src = path.join(__dirname, "..", "src");
const read = (name) => {
    const file = path.join(src, name);
    return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
};

const session = read("localisationSession.ts");
const panel = read("localisationEditorPanel.ts");

describe("localisation session", () => {
    it("is a module of its own that exports the session", () => {
        assert.match(session, /^export class LocalisationSession\b/m);
    });

    it("carries the requests the grid's host makes", () => {
        for (const method of [
            "aet/getLocalisationRows",
            "aet/getBaselineEntries",
            "aet/createLocalisationLanguageFile",
        ]) {
            assert.ok(session.includes(`"${method}"`), `${method} is not asked for by the session`);
        }
    });

    it("leaves the standalone panel no request and no staged state of its own", () => {
        assert.doesNotMatch(panel, /gateway\s*\.\s*request/);
        assert.doesNotMatch(panel, /EditBatchClient|LocalisationPanelState|mergeMembers/);
        assert.match(panel, /new LocalisationSession\(/);
    });

    // A session is owned by whichever panel shows its grid. One that imported a panel could only
    // ever belong to that panel.
    it("names no panel class", () => {
        assert.doesNotMatch(session, /from "\.\/localisationEditorPanel"/);
        assert.doesNotMatch(session, /from "\.\/modBrowserPanel"/);
    });
});

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The story graph's host logic belongs to a session, not to a panel (#385).
//
// The graph's host side - fetching a scope's graph and its layout, the staged batch's preview,
// validation and save, the simulator's requests, the prompts for a destructive gesture and for
// unsaved work - was written into the standalone graph's panel class. The graph becomes the page of
// a Story entry in the Mod Browser, whose panel is a different class, so the logic has to be
// something a panel OWNS rather than something a panel IS. These hold that shape, as
// localisation-session.test.js holds it for the grid: the session carries the logic, the standalone
// panel only hosts one, and the session never reaches back for a panel.

const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const src = path.join(__dirname, "..", "src");
const read = (name) => {
    const file = path.join(src, name);
    return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
};

const session = read("storyGraphSession.ts");
const panel = read("storyGraphPanel.ts");
const browser = read("modBrowserPanel.ts");

describe("story graph session", () => {
    it("is a module of its own that exports the session", () => {
        assert.match(session, /^export class StoryGraphSession\b/m);
    });

    it("carries the requests the graph's host makes", () => {
        for (const method of [
            "aet/getStoryGraph",
            "aet/getStoryLayout",
            "aet/setStoryLayout",
            "aet/previewStoryGraph",
            "aet/executeStoryCommand",
            "aet/getStorySchema",
            "aet/getWorkspaceSettings",
            "aet/resolveStoryReference",
        ]) {
            assert.ok(session.includes(`"${method}"`), `${method} is not asked for by the session`);
        }
    });

    it("carries the simulator's requests and the staged batch", () => {
        assert.match(session, /"aet\/storySim"/);
        assert.match(session, /EditBatchClient/);
        assert.match(session, /promptSaveOnClose/);
    });

    it("leaves the standalone panel no request, no staged state and no prompt of its own", () => {
        assert.doesNotMatch(panel, /gateway\s*\.\s*(request|notify)/);
        assert.doesNotMatch(panel, /EditBatchClient|_pendingCommands|showWarningMessage/);
        assert.match(panel, /new StoryGraphSession\(/);
    });

    // A session is owned by whichever panel shows its graph. One that imported a panel could only
    // ever belong to that panel - and a portal that opened a panel by name could only ever open the
    // standalone one.
    it("names no panel class", () => {
        assert.doesNotMatch(session, /from "\.\/storyGraphPanel"/);
        assert.doesNotMatch(session, /from "\.\/modBrowserPanel"/);
        assert.doesNotMatch(session, /StoryGraphPanel\b/);
    });

    // The graph is no page of the Mod Browser (#385, decided 2026-12-01): an entry's tab is a
    // preview page of tiles, and a Story or Battle entry opens its graph by an action - the graph
    // proper, the panel the campaign view opened. The browser's panel hosts no session.
    it("is opened from the Mod Browser by an action, as the graph proper", () => {
        assert.match(browser, /StoryGraphPanel\.show\(/);
        assert.doesNotMatch(browser, /StoryGraphSession|STORY_ENVELOPE/);
    });
});

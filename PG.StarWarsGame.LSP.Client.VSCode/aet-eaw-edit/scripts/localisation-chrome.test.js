// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The localisation grid has no chrome of its own (#384).
//
// The grid used to carry a dock header and a dock section of file actions that only it had. What a
// page does to its file is the page toolbar's, an inventory is the dock's, and the table is the
// shared table: a page that keeps its own version of any of them drifts from the other pages one
// correction at a time. These hold the grid on the shared chrome.

const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const webview = path.join(__dirname, "..", "src", "webview");
const loc = path.join(webview, "loc");

const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "");

/** Every source file under src/webview, tests left out. */
function sources(dir = webview) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            return sources(full);
        }
        return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
    });
}

describe("localisation chrome", () => {
    it("has no dock header and no dock actions of its own", () => {
        assert.equal(fs.existsSync(path.join(loc, "LocDockHeader.tsx")), false, "LocDockHeader.tsx is still there");
        assert.equal(fs.existsSync(path.join(loc, "LocDockActions.tsx")), false, "LocDockActions.tsx is still there");
        const named = sources().filter((file) => /\bLocDock(Header|Actions)\b/.test(read(file)));
        assert.deepEqual(
            named.map((file) => path.relative(webview, file)),
            [],
        );
    });

    it("puts what the page does to its file into the page toolbar", () => {
        const toolbar = read(path.join(loc, "LocPageToolbar.tsx"));
        assert.match(toolbar, /<PageToolbar\b/);
        assert.match(toolbar, /\bactions=\{/);
        // The file's actions are buttons of the bar, not tiles of a dock section.
        const actions = read(path.join(loc, "LocFileActions.tsx"));
        assert.match(actions, /<IconButton\b/);
        assert.doesNotMatch(actions, /DockSection|LocTile\b|DockTile\b/);
    });

    // The translation grid lists nothing beside its table; a dock with nothing in it is not drawn.
    it("gives the translation grid no dock", () => {
        const translation = read(path.join(webview, "translationEditorView.tsx"));
        assert.doesNotMatch(translation, /\bdockContent\b|\bdockHeader\b/);
    });

    it("draws the grid through the shared table", () => {
        const shell = read(path.join(loc, "LocGridShell.tsx"));
        assert.match(shell, /<DataTable\b/);
        assert.doesNotMatch(shell, /useVirtualizer/);
    });
});

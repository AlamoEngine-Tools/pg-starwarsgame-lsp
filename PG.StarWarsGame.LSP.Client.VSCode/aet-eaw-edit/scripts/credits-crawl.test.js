// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The credits crawl opens from wherever the credits grid is shown (#384).
//
// The crawl's two commands sit in the editor title bar and were bound to the standalone credits
// editor twice over: the menu entries by its view type, the commands by a static naming its active
// tab. The grid is a page of the Mod Browser as well, so both bindings have to reach a tab that
// shows a credits file only some of the time. These hold the two halves together: the menu entries
// are offered on the Mod Browser's tab under a context key, the key is the one the host sets, and
// neither panel keeps an answer of its own to "which tab was that pressed on".

const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (name) => {
    const file = path.join(root, "src", name);
    return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
};

const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const COMMANDS = ["aet-eaw-edit.lsp.previewCreditsCrawl", "aet-eaw-edit.lsp.previewCreditsCrawlFullScreen"];
const KEY = "aet-eaw-edit.creditsCrawl.available";

describe("credits crawl commands", () => {
    it("are offered on the standalone credits editor, and on the Mod Browser while it shows credits", () => {
        const entries = manifest.contributes.menus["editor/title"].filter((entry) => COMMANDS.includes(entry.command));
        assert.deepEqual(entries.map((entry) => entry.command), COMMANDS);
        for (const entry of entries) {
            assert.equal(
                entry.when,
                `activeWebviewPanelId == aetCreditsEditor || activeWebviewPanelId == aetModBrowser && ${KEY}`,
            );
        }
    });

    it("are shown by the context key the host sets", () => {
        const host = read("creditsCrawl.ts");
        assert.ok(host.includes(`"${KEY}"`), `src/creditsCrawl.ts does not name ${KEY}`);
        assert.match(host, /"setContext"/);
    });

    it("ask the one target, from the command's registration", () => {
        assert.match(read("commands/localisation.ts"), /creditsCrawl\.request\(false\)/);
        assert.match(read("commands/localisation.ts"), /creditsCrawl\.request\(true\)/);
    });

    // A panel that kept its own "active tab" would answer for its own kind of tab alone.
    it("leave no panel an active tab of its own", () => {
        const editor = read("localisationEditorPanel.ts");
        assert.doesNotMatch(editor, /\b_active\b|previewCrawl/);
        assert.match(editor, /creditsCrawl\.front\(/);
        assert.match(editor, /creditsCrawl\.closed\(/);
    });

    it("hear from the Mod Browser which credits page its tab shows", () => {
        const browser = read("modBrowserPanel.ts");
        assert.match(browser, /creditsCrawl\.front\(/);
        assert.match(browser, /creditsCrawl\.shows\(/);
        assert.match(browser, /creditsCrawl\.closed\(/);
    });
});

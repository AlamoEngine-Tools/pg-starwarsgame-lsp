// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Go to definition in the Mod Browser is a command of the editor, never a key the webview reads.
//
// The webview once read the key for itself, so the binding was fixed whatever the editor's own keys
// were changed to, and it was listed nowhere. The command is declared in the manifest with its default
// binding on the Mod Browser's tab, where Keyboard Shortcuts can change it, and the webview only hears
// that the command ran. These hold the halves together.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

const manifest = JSON.parse(read("package.json"));
const texts = JSON.parse(read("package.nls.json"));
const COMMAND = "aet-eaw-edit.lsp.modBrowserGoToDefinition";
const ON_THE_TAB = "activeWebviewPanelId == aetModBrowser";

describe("Mod Browser go to definition", () => {
    it("is a command of the manifest, under a title of the catalogue", () => {
        const command = manifest.contributes.commands.find((entry) => entry.command === COMMAND);
        assert.ok(command, `package.json declares no ${COMMAND}`);
        const key = /^%(.+)%$/.exec(command.title)?.[1];
        assert.ok(key && texts[key], `${COMMAND} has no title in package.nls.json`);
    });

    it("has its default binding in the manifest, on the Mod Browser's tab alone", () => {
        assert.deepEqual(
            (manifest.contributes.keybindings ?? []).filter((entry) => entry.command === COMMAND),
            [{command: COMMAND, key: "f12", when: ON_THE_TAB}],
        );
    });

    it("is offered in the palette on the Mod Browser's tab alone", () => {
        assert.deepEqual(
            manifest.contributes.menus.commandPalette.filter((entry) => entry.command === COMMAND),
            [{command: COMMAND, when: ON_THE_TAB}],
        );
    });

    it("is registered with the Mod Browser's commands and passed to the panel in front", () => {
        assert.ok(read("src/commands/modBrowser.ts").includes(`"${COMMAND}"`), "src/commands/modBrowser.ts does not register it");
        assert.match(read("src/modBrowserPanel.ts"), /type: "definition"/);
    });

    it("is never a key the webview reads", () => {
        const parts = fs.readdirSync(path.join(root, "src/webview/modBrowser")).map((name) => `src/webview/modBrowser/${name}`);
        for (const file of ["src/webview/modBrowser.tsx", ...parts, "src/webview/modBrowserModel.ts", "src/webview/shared/DataTable.tsx"]) {
            assert.doesNotMatch(read(file), /"F12"/, `${file} names the key`);
        }
    });
});

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Select All in the model tree is a command of the editor, never a key the preview reads.
//
// A key read inside a webview is fixed whatever the editor's own keys are changed to, and it is listed
// nowhere. The command is declared in the manifest with its default binding on the preview's tab - the
// panel a unit or a model opens in, and the editor a model file has - where Keyboard Shortcuts can change
// it, and the preview only hears that the command ran. These hold the halves together.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

const manifest = JSON.parse(read("package.json"));
const texts = JSON.parse(read("package.nls.json"));
const COMMAND = "aet-eaw-edit.lsp.modelTreeSelectAll";
const ON_THE_TAB = "activeWebviewPanelId == aetModelPreview || activeCustomEditorId == aet-eaw-edit.modelPreview";

/** Every source file of the preview's page, its tests left out. */
function previewSources() {
    const found = ["src/webview/modelPreview.tsx"];
    const walk = (folder) => {
        for (const entry of fs.readdirSync(path.join(root, folder), {withFileTypes: true})) {
            const name = `${folder}/${entry.name}`;
            if (entry.isDirectory()) {
                walk(name);
            } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
                found.push(name);
            }
        }
    };
    walk("src/webview/preview");
    return found;
}

describe("Select All in the model tree", () => {
    it("is a command of the manifest, under a title of the catalogue", () => {
        const command = manifest.contributes.commands.find((entry) => entry.command === COMMAND);
        assert.ok(command, `package.json declares no ${COMMAND}`);
        const key = /^%(.+)%$/.exec(command.title)?.[1];
        assert.ok(key && texts[key], `${COMMAND} has no title in package.nls.json`);
    });

    it("has its default binding in the manifest, on the preview's tab alone", () => {
        assert.deepEqual(
            (manifest.contributes.keybindings ?? []).filter((entry) => entry.command === COMMAND),
            [{command: COMMAND, key: "ctrl+a", mac: "cmd+a", when: ON_THE_TAB}],
        );
    });

    it("is offered in the palette on the preview's tab alone", () => {
        assert.deepEqual(
            manifest.contributes.menus.commandPalette.filter((entry) => entry.command === COMMAND),
            [{command: COMMAND, when: ON_THE_TAB}],
        );
    });

    it("is registered with the preview's commands and passed to the preview in front", () => {
        assert.ok(read("src/commands/preview.ts").includes(`"${COMMAND}"`), "src/commands/preview.ts does not register it");
        assert.match(read("src/modelPreviewPanel.ts"), /type: "selectAll"/);
    });

    it("is never a key the preview reads", () => {
        for (const file of previewSources()) {
            assert.doesNotMatch(read(file), /key(?:\.toLowerCase\(\))? === "a"|code === "KeyA"/, `${file} reads the key`);
        }
    });
});

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The extension's own icon font: every glyph is contributed to VS Code as an icon at its codepoint, every icon
// of the extension's own that the code names is contributed, and the font in the repository is the one the
// glyph list builds.

const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const { FONT_FILE, FONT_PATH, GLYPH_MODULE, ICON_PREFIX, buildFont, glyphModule, readGlyphs } = require("./icon-font");
const { sources } = require("./repoSources");

const CLIENT = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(CLIENT, "package.json"), "utf8"));
const contributed = manifest.contributes.icons ?? {};

describe("icon font", () => {
    it("contributes every glyph as an icon at its codepoint, and no icon besides", () => {
        const { glyphs } = readGlyphs();
        const expected = Object.fromEntries(
            glyphs.map((g) => [`${ICON_PREFIX}${g.id}`, { fontPath: FONT_PATH, fontCharacter: `\\${g.codepoint}` }]),
        );
        const actual = Object.fromEntries(
            Object.entries(contributed).map(([id, icon]) => [id, icon.default]),
        );
        assert.deepEqual(actual, expected);
        for (const [id, icon] of Object.entries(contributed)) {
            assert.match(icon.description, /^%icon\..+%$/, `${id} is described through package.nls.json`);
        }
    });

    it("contributes every icon of the extension's own that the code names", () => {
        const named = new Set();
        for (const file of sources(path.join(CLIENT, "src"), [".ts", ".tsx"])) {
            for (const m of fs.readFileSync(file, "utf8").matchAll(/["'`](aet-eaw-edit-[a-z0-9-]+)["'`]/g)) {
                named.add(m[1]);
            }
        }
        assert.ok(named.size > 0, "the code names no icon of the extension's own");
        assert.deepEqual([...named].filter((id) => !(id in contributed)), []);
    });

    it("holds the font the glyph list builds", () => {
        assert.ok(
            buildFont().equals(fs.readFileSync(FONT_FILE)),
            "resources/icons/font/aet-icons.woff is not built from the glyph list: run npm run icons",
        );
    });

    it("holds the glyph module the panels draw from, built from the same list", async () => {
        assert.equal(
            fs.readFileSync(GLYPH_MODULE, "utf8"),
            await glyphModule(),
            "src/webview/shared/iconGlyphs.ts is not built from the glyph list: run npm run icons",
        );
    });
});

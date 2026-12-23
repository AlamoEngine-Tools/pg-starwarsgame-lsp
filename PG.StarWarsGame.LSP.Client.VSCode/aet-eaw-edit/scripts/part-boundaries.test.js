// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A part of a page that fails says so in its own place, and the page around it stays.
//
// One throw anywhere took a whole page down: a tile that could not be drawn left a blank tab, and with
// it the tree and the tabs that lead away from the tile. The boundary sits in the shared frames every
// page draws its parts into, and around each page's root as the last of them. This holds the sources
// to that: a page entry that renders its root without it, or a frame that drops it, fails here.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const webview = path.join(__dirname, "..", "src", "webview");

/** The page entries: every webview module that mounts a React root. */
function pageEntries() {
    return fs
        .readdirSync(webview)
        .filter((name) => name.endsWith(".tsx") && !name.endsWith(".test.tsx"))
        .map((name) => ({name, text: fs.readFileSync(path.join(webview, name), "utf8")}))
        .filter((page) => /createRoot\(/.test(page.text));
}

describe("each page", () => {
    const pages = pageEntries();

    it("is one of the nine", () => {
        assert.equal(pages.length, 9, pages.map((page) => page.name).join(", "));
    });

    for (const page of pages) {
        it(`${page.name} renders its root inside the boundary`, () => {
            const render = page.text.slice(page.text.indexOf("createRoot("));
            assert.match(render, /\.render\(\s*<PartBoundary part="page">/);
        });
    }
});

describe("each shared frame a part is drawn into", () => {
    const frames = {
        "a tile": "shared/Panel.tsx",
        "a dock section": "shared/DockSection.tsx",
        "a list of problems": "shared/ProblemsBand.tsx",
        "a story node": "storyGraph/nodes/EventNode.tsx",
    };

    for (const [frame, file] of Object.entries(frames)) {
        it(`holds ${frame} in the boundary`, () => {
            const text = fs.readFileSync(path.join(webview, file), "utf8");
            assert.match(text, /<PartBoundary part=/);
        });
    }
});

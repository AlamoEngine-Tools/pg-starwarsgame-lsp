// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The Mod Browser stays in parts. Its page held the panel's styles, the rail's model, the list and
// entry pages, the search plate, and the state of the list, the rail and the tabs: 3,762 lines.
// Each part was cut by what it holds; this holds the cut.

const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const webview = path.join(__dirname, "..", "src", "webview");

function lines(file) {
    return fs.readFileSync(file, "utf8").split(/\r?\n/).length;
}

describe("the Mod Browser's components", () => {
    it("keep the page under 1,200 lines and each module beside it under 600", () => {
        const page = lines(path.join(webview, "modBrowser.tsx"));
        assert.ok(page < 1200, `modBrowser.tsx has ${page} lines`);
        const folder = path.join(webview, "modBrowser");
        const large = fs
            .readdirSync(folder)
            .map((name) => ({ name, lines: lines(path.join(folder, name)) }))
            .filter((module) => module.lines > 600);
        assert.deepEqual(large, []);
    });
});

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The story graph is a component over a channel (#385).
//
// storyGraph.tsx was the page and the graph in one: it took the webview's transport at module level
// - a poster, a requester, the panel layout bridge - and mounted itself on the page's root when the
// bundle loaded. Imported by another bundle it would have mounted over that bundle's page, spoken
// on that page's transport as if every message were its own, and reset that page's html and body
// from its stylesheet. The graph becomes the page of a Story entry in the Mod Browser, so it has to
// be something a page MOUNTS: a component that is handed its channel, reaches the host through
// nothing else, and styles nothing above its own root. These hold that shape.

const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const webview = path.join(__dirname, "..", "src", "webview");
const graphDir = path.join(webview, "storyGraph");

const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "");

/** Every module of the graph, the editor's included, tests left out. */
function graphModules(dir = graphDir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            return graphModules(file);
        }
        return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
            ? [{ name: path.relative(graphDir, file).replace(/\\/g, "/"), text: read(file) }]
            : [];
    });
}

const componentFile = path.join(webview, "storyGraphView.tsx");
const component = read(componentFile);
const channel = read(path.join(graphDir, "channel.ts"));
const entry = read(path.join(webview, "storyGraph.tsx"));

/** The graph: its component and every module under storyGraph. */
const graph = () => [{ name: "storyGraphView.tsx", text: component }, ...graphModules()];

describe("story graph component", () => {
    it("is a module of its own that exports the component, taking its channel", () => {
        assert.match(component, /^export function StoryGraph\(/m);
        assert.match(component, /channel: StoryGraphChannel/);
        assert.match(channel, /^export interface StoryGraphChannel\b/m);
    });

    // The transport module calls acquireVsCodeApi when it is first imported, and its exports are
    // the page's own line to the host. Only the shape of a transport may be named.
    it("takes nothing of the webview's transport but its type, in any module of the graph", () => {
        assert.deepEqual(
            graph()
                .filter((module) =>
                    /import\s+\{[^}]*\b(?:transport|vscodeApi|poster|useHostMessages)\b[^}]*\}\s+from\s+"[./]+shared\/vscodeApi"/.test(
                        module.text.replace(/import type \{[^}]*\}[^;]*;/g, ""),
                    ),
                )
                .map((module) => module.name),
            [],
        );
        assert.deepEqual(
            graph()
                .filter((module) => /acquireVsCodeApi|initPanelLayout\(/.test(module.text))
                .map((module) => module.name),
            [],
        );
    });

    it("does not mount itself", () => {
        assert.doesNotMatch(component, /getElementById\("root"\)/);
    });

    // A global stylesheet reaches whatever page the graph is mounted in. The graph's may carry
    // rules for its own classes and for what is under its own root; one that names html, body, the
    // page's root or a bare element restyles the page.
    it("styles nothing above its own root", () => {
        // Only the global sheets: a rule for `input` inside a styled component is under that
        // component's own class already.
        const globalSheets = (text) =>
            [...text.matchAll(/createGlobalStyle`([\s\S]*?)`;/g)].map((match) => match[1]);
        assert.deepEqual(
            graph()
                .filter((module) =>
                    globalSheets(module.text).some((sheet) =>
                        /^\s*(?:html|body|#root|\*|input|textarea)\s*[,{]/m.test(sheet),
                    ),
                )
                .map((module) => module.name),
            [],
        );
    });

    it("leaves the standalone page to hand the graph the webview's transport and mount it", () => {
        assert.match(entry, /directChannel\(transport\)/);
        assert.match(entry, /initPanelLayout\(vscodeApi\)/);
        assert.match(entry, /<StoryGraph\b/);
        assert.match(entry, /getElementById\("root"\)/);
        assert.ok(entry.split("\n").length < 120, "the entry is the mount and nothing else");
    });
});

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The story editor's state belongs to the editor (#323).
//
// storyGraph.tsx once kept about 25 pieces of mutable state at module level: callbacks the page
// reassigned, and maps one graph filled. A callback nobody assigned was a silent no-op, the state
// outlived the page that filled it, and a second editor on one page was not possible. The callbacks
// are now the typed StoryEditorBus, the state is the EditorSession, and the editor itself is split
// by concern under storyGraph/editor. These hold that shape.

const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const webview = path.join(__dirname, "..", "src", "webview");
const editorDir = path.join(webview, "storyGraph", "editor");

const read = (file) => fs.readFileSync(file, "utf8");
// The graph's component (#385): storyGraph.tsx is the page that mounts it and holds no state.
const page = read(path.join(webview, "storyGraphView.tsx"));

/** The editor's modules, tests left out. */
function editorModules() {
    return fs
        .readdirSync(editorDir)
        .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
        .map((name) => ({ name, text: read(path.join(editorDir, name)) }));
}

/** The first words of every line the pattern matches, so a failure names what it found. */
const found = (pattern) =>
    [...page.matchAll(pattern)].map((match) =>
        match[0].split(/[:=]/)[0].trim(),
    );

describe("story editor state", () => {
    it("keeps no let at module level in storyGraph.tsx", () => {
        assert.deepEqual(found(/^let \w+.*$/gm), []);
    });

    // An empty collection or an instance made with no arguments is there to be filled later. A set or
    // a map written out with its members is a constant and stays.
    it("keeps no collection or instance to fill later at module level in storyGraph.tsx", () => {
        assert.deepEqual(
            found(
                /^const \w+(?:: [^=]+)? = (?:new [A-Z]\w*(?:<.*>)?\(\)|\[\]);$/gm,
            ),
            [],
        );
    });

    it("has the bus and the session among the editor's modules", () => {
        const names = editorModules().map((module) => module.name);
        assert.ok(names.includes("bus.ts"), "bus.ts is missing");
        assert.ok(names.includes("session.ts"), "session.ts is missing");
    });

    it("builds the editor under storyGraph/editor, from the page's bus", () => {
        assert.doesNotMatch(
            page,
            /^(?:export )?(?:async )?function createEditor\(/m,
        );
        assert.deepEqual(
            editorModules()
                .filter((module) =>
                    /^export (?:async )?function createEditor\(\s*container: HTMLElement,\s*bus: StoryEditorBus,/m.test(
                        module.text,
                    ),
                )
                .map((module) => module.name).length,
            1,
            "one module under storyGraph/editor exports createEditor(container, bus, ...)",
        );
    });

    it("keeps every module of the editor under 600 lines", () => {
        assert.deepEqual(
            editorModules()
                .map((module) => ({
                    name: module.name,
                    lines: module.text.split(/\r?\n/).length,
                }))
                .filter((module) => module.lines > 600),
            [],
        );
    });

    // The page's component was too large to change safely: 6,654 lines with its stylesheet, its
    // node and edge views, its simulation playback, its message handler and its canvas overlays.
    it("keeps the page under 2,000 lines and every module split from it under 600", () => {
        const lines = (text) => text.split(/\r?\n/).length;
        assert.ok(lines(page) < 2000, `storyGraphView.tsx has ${lines(page)} lines`);

        const graph = path.join(webview, "storyGraph");
        const inFolder = (folder) =>
            fs.existsSync(path.join(graph, folder))
                ? fs
                      .readdirSync(path.join(graph, folder))
                      .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
                      .map((name) => path.join(folder, name))
                : [];
        const split = [
            ...inFolder("styles"),
            ...inFolder("nodes"),
            ...inFolder("edges"),
            "useSimulationPlayback.ts",
            "useStoryGraphMessages.ts",
            "canvasOverlays.tsx",
            "NodePalette.tsx",
            "StoryProblemsBar.tsx",
        ];
        assert.ok(inFolder("styles").length > 0, "storyGraph/styles holds no module");
        assert.ok(inFolder("nodes").length > 0, "storyGraph/nodes holds no module");
        assert.deepEqual(
            split
                .map((name) => ({
                    name,
                    lines: fs.existsSync(path.join(graph, name))
                        ? lines(read(path.join(graph, name)))
                        : null,
                }))
                .filter((module) => module.lines === null || module.lines > 600),
            [],
        );
    });
});

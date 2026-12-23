// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Every panel belongs to exactly one project (#276).
//
// A panel that reached a server any other way than through its project - a gateway passed in on
// its own, or the window's routed gateway, which follows whatever editor is in front - showed one
// project's data and wrote through another's server once a second project ran. A panel kept as a
// single static instance served every project from one tab, reloading through whichever had opened
// it last. Both shapes are what this holds the panel sources against.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const src = process.env.PANEL_PROJECTS_SRC ?? path.join(__dirname, "..", "src");

/**
 * The panel classes: every concrete class extending the shared host, directly or through an abstract
 * base that extends it (a retargeting panel), with its file's text.
 */
function panelClasses() {
    const declarations = fs
        .readdirSync(src)
        .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
        .flatMap((name) => {
            const text = fs.readFileSync(path.join(src, name), "utf8");
            // The class's own type parameters are skipped, one level of nesting deep, to reach its base.
            return [...text.matchAll(/(abstract\s+)?class (\w+)\s*(?:<(?:[^<>]|<[^<>]*>)*>)?\s*extends (\w+)/g)].map(
                (m) => ({ abstract: m[1] !== undefined, name: m[2], base: m[3], file: name, text }),
            );
        });
    const hosts = new Set(["WebviewPanelHost"]);
    for (let grown = true; grown; ) {
        grown = false;
        for (const declaration of declarations) {
            if (declaration.abstract && hosts.has(declaration.base) && !hosts.has(declaration.name)) {
                hosts.add(declaration.name);
                grown = true;
            }
        }
    }
    return declarations
        .filter((declaration) => !declaration.abstract && hosts.has(declaration.base))
        .map(({ name, file, text }) => ({ name, file, text }));
}

// The Mod Browser is the one way in to a project (#386). Localisation files and campaigns had a view of
// their own beside it, which listed what it lists and offered actions it did not.
describe("the side bar's views", () => {
    const { contributes } = JSON.parse(fs.readFileSync(path.join(src, "..", "package.json"), "utf8"));

    it("are the Mod Browser alone", () => {
        assert.deepEqual(
            contributes.views["aet-eaw-edit"].map((view) => view.id),
            ["aet-eaw-edit.lsp.modBrowser"],
        );
    });

    it("leave no menu behind on a view that is gone", () => {
        const views = Object.values(contributes.views).flatMap((group) => group.map((view) => view.id));
        const named = Object.values(contributes.menus)
            .flat()
            .flatMap((item) => [...(item.when ?? "").matchAll(/view == ([\w.-]+)/g)].map((m) => m[1]));

        assert.deepEqual(
            named.filter((view) => !views.includes(view)),
            [],
        );
    });
});

describe("panel projects", () => {
    it("finds the panels", () => {
        assert.deepEqual(
            panelClasses()
                .map((panel) => panel.name)
                .sort(),
            [
                "CreditsPreviewPanel",
                "EncyclopediaPanel",
                "ModBrowserPanel",
                "ModelInspectorPanel",
                "ModelPreviewPanel",
                "SoundPlayerPanel",
                "StoryGraphPanel",
                "TextureViewerPanel",
            ],
        );
    });

    it("gives no panel a gateway of its own - only its project's", () => {
        assert.deepEqual(
            panelClasses()
                .filter((panel) => /\bLspGateway\b/.test(panel.text))
                .map((panel) => panel.name),
            [],
        );
    });

    it("keeps every panel in a registry filed by project, never as a single instance", () => {
        assert.deepEqual(
            panelClasses()
                .filter(
                    (panel) =>
                        !panel.text.includes(`new PanelRegistry<${panel.name}>`) ||
                        new RegExp(`static \\w+\\s*:\\s*${panel.name}\\s*\\|\\s*undefined`).test(panel.text),
                )
                .map((panel) => panel.name),
            [],
        );
    });

    it("keys a panel's per-subject state by project and subject, like its registry", () => {
        // A static map keyed by the subject alone served two projects' same-named objects from one
        // entry: the camera and selection left on one greeted the other.
        for (const panel of panelClasses()) {
            const staticMaps = [...panel.text.matchAll(/static readonly (\w+) = new Map<string/g)].map((m) => m[1]);
            for (const map of staticMaps) {
                const keyed = new RegExp(`${map}\\.(get|set|has|delete)\\(\\s*this\\.stateKey\\b`).test(panel.text);
                if (keyed) {
                    assert.match(
                        panel.text,
                        /stateKey\(\): string \{\s*return projectSubjectKey\(this\.project\.key,/,
                        `${panel.name}.${map} is keyed without the project`,
                    );
                }
            }
        }
    });

    it("builds a panel's project in one place", () => {
        const extension = fs.readFileSync(path.join(src, "extension.ts"), "utf8");
        // The one literal of a project is panelProject()'s; a second would be a panel bound some
        // other way, and the routed gateway handed to one is exactly the bug. A panel opened while
        // no project runs gets the pending gateway, which binds to the one project that starts and
        // never to the editor in front (#318).
        assert.equal(
            [...extension.matchAll(/\bgateway: resolved \? gatewayFor\(resolved\) : pendingProjectGateway\b/g)].length,
            1,
        );
        assert.equal([...extension.matchAll(/\bgateway: gatewayFor\(/g)].length, 0);
        assert.doesNotMatch(extension, /\bgateway: lsp\b/);
    });

    it("tells every gateway about a route change, through one event", () => {
        const extension = fs.readFileSync(path.join(src, "extension.ts"), "utf8");
        // Calling routesChanged() on one gateway by hand is how the project gateways were missed.
        assert.doesNotMatch(extension, /\.routesChanged\(\)/);
        assert.ok([...extension.matchAll(/\brouteChanges\.fire\(\)/g)].length >= 2);
        // Every routed gateway is built on the shared routes.
        const constructions = [...extension.matchAll(/new RoutedLspGateway\(([\s\S]*?)\);/g)];
        assert.ok(constructions.length >= 3);
        for (const [, args] of constructions) {
            assert.match(args, /\brouteChanges\b/);
        }
        // The pending gateway routes to the single project only, never through the editor.
        assert.match(
            extension,
            /const pendingProjectGateway = new RoutedLspGateway\(\s*\(\) =>\s*\(?clients\.size === 1 \? primaryClient\(\)\?\.gateway : undefined\)?,/,
        );
    });

    // A localisation file and a story are opened in their project's Mod Browser (#386): the
    // standalone localisation editor is gone, and the story graph is the editor a story's page opens.
    it("opens a localisation file and a story in the Mod Browser alone", () => {
        const files = (dir) =>
            fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
                const full = path.join(dir, entry.name);
                return entry.isDirectory() ? files(full) : /\.tsx?$/.test(entry.name) ? [full] : [];
            });
        const texts = files(src).map((file) => ({ file: path.relative(src, file), text: fs.readFileSync(file, "utf8") }));
        const root = path.join(src, "..");
        const manifest = fs.readFileSync(path.join(root, "package.json"), "utf8");
        const bundles = fs.readFileSync(path.join(root, "esbuild.js"), "utf8");

        const retired = /\bLocalisationEditorPanel\b|\baetCreditsEditor\b|\baetTranslationEditor\b/;
        assert.deepEqual(texts.filter((t) => retired.test(t.text)).map((t) => t.file), []);
        assert.doesNotMatch(manifest, retired);
        assert.doesNotMatch(bundles, /translationEditor\.tsx|creditsEditor\.tsx/);

        // The graph opens a battle's graph from its own; nothing else opens one but a story's page.
        assert.deepEqual(
            texts
                .filter((t) => /\bStoryGraphPanel\.show\(/.test(t.text))
                .map((t) => t.file),
            ["modBrowserPanel.ts", "storyGraphPanel.ts"],
        );
    });
});

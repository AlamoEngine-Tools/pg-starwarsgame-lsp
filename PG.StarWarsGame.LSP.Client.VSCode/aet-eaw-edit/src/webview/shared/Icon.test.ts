// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { CODICON_NAMES, codiconFor, Icon, type IconName } from "./Icon";

/** The glyph an icon draws, by the class Tabler gives it: `tabler-icon-<name>`. */
function glyphOf(name: IconName): string {
    const html = renderToStaticMarkup(createElement(Icon, { name }));
    return /tabler-icon-([a-z0-9-]+)/.exec(html)?.[1] ?? html;
}

describe("type icons", () => {
    // A type has one icon wherever it is drawn: its list in the Mod Browser, a relation holding it, a
    // tile, a dock section and a story event about it. The picks of 2026-12-21; the ones no icon
    // set held whole are glyphs of the extension's own icon font (aet-).
    it("draws every type with its picked icon", () => {
        const picks: [IconName, string][] = [
            ["gameObject", "aet-game-objects"],
            ["faction", "aet-faction"],
            ["effects", "aet-particles"],
            ["weather", "aet-weather"],
            ["dynamicTrack", "aet-dynamic-tracks"],
            ["heroClash", "aet-hero-clash"],
            ["storyScripts", "aet-story"],
            ["binkMovie", "movie"],
            ["campaign", "world"],
            ["commandBarComponent", "app-window"],
            ["gameConstants", "settings"],
            ["hardpoint", "crosshair"],
            ["lightning", "bolt"],
            ["lightSource", "sun"],
            ["mousePointer", "pointer"],
            ["musicEvent", "playlist"],
            ["radarMap", "radar-2"],
            ["sfxEvent", "speakerphone"],
            ["shadowBlob", "shadow"],
            ["speech", "messages"],
            ["targetingPriority", "target-arrow"],
            ["terrainDecal", "footsteps"],
            ["tradeRoute", "road"],
            ["tradeRouteLines", "timeline"],
            ["script", "script"],
            ["scriptLibrary", "books"],
            ["aiScripts", "robot"],
            ["evaluatorScripts", "math-function"],
            ["freeStoreScripts", "shopping-cart"],
            ["interventionScripts", "urgent"],
            ["miscScripts", "folder"],
            ["otherScripts", "folder-question"],
            ["model", "shape"],
            ["animation", "run"],
            ["texture", "texture"],
            ["audio", "music"],
            ["localisation", "language"],
            ["schemaType", "binary-tree"],
            ["enumeration", "list"],
            ["behaviour", "brain"],
        ];
        assert.deepEqual(
            picks.map(([name]) => [name, glyphOf(name)]),
            picks,
        );
    });
});

describe("codiconFor", () => {
    /**
     * The rule: an action the EDITOR already has a glyph for keeps the editor's glyph.
     *
     * Tabler was picked for this panel because codicons has no 3D vocabulary - no ground plane, no
     * skeleton, no LOD, no axes. That argument covers the domain and stops there. "Go to where this
     * is defined" is an editor action the story graph already draws as `go-to-file` in three places,
     * and answering it with a different picture here makes one action look like two.
     */
    it("uses the editor`s own glyph for going to a definition", () => {
        assert.equal(codiconFor("definition"), "go-to-file");
    });

    /** The story graph's tools are domain, so they keep Tabler like the rest of the vocabulary. */
    it("leaves the graph tools to Tabler", () => {
        for (const name of [
            "clearFilter",
            "arrange",
            "threadLanes",
            "chapterLanes",
        ] as const) {
            assert.equal(codiconFor(name), null, name);
        }
    });

    it("leaves the domain icons to Tabler", () => {
        // These are the reason this panel does not simply use codicons throughout.
        for (const name of [
            "skeleton",
            "mesh",
            "detail",
            "axes",
            "ground",
        ] as const) {
            assert.equal(codiconFor(name), null, name);
        }
    });

    it("names every meaning it answers, so the set can be read at a glance", () => {
        for (const name of CODICON_NAMES) {
            assert.notEqual(codiconFor(name), null, name);
        }
    });
});

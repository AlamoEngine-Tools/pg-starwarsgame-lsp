// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    graphTargets,
    panelKey,
    panelTitle,
    type StoryGraphTarget,
} from "./storyGraphTarget";

const campaigns = [
    {
        name: "Sandbox_Alderaans_Demise_Rebel",
        set: "Sandbox",
        factions: [
            {
                faction: "Rebel",
                manifestFile: "Story_Plots_Sandbox_10B_Rebel.xml",
                threads: [],
                luaScripts: [],
            },
            {
                faction: "Empire",
                manifestFile: "Story_Plots_Empire_AI_Heroes.xml",
                threads: [],
                luaScripts: [],
            },
        ],
    },
    {
        name: "Tutorial",
        factions: [
            {
                faction: "Rebel",
                manifestFile: "Story_Plots_Tutorial.xml",
                threads: [],
                luaScripts: [],
            },
        ],
    },
];

describe("panelKey", () => {
    /**
     * One panel per campaign FACTION. Keyed by the campaign alone, opening the Empire chain of a
     * campaign whose Rebel chain was already open just revealed the Rebel tab.
     */
    it("separates two factions of one campaign", () => {
        assert.notEqual(
            panelKey({ campaign: "GC", faction: "Rebel" }),
            panelKey({ campaign: "GC", faction: "Empire" }),
        );
    });

    it("is the same key however the XML cased either half", () => {
        assert.equal(
            panelKey({ campaign: "GC", faction: "Rebel" }),
            panelKey({ campaign: "gc", faction: "rebel" }),
        );
    });

    /**
     * A separator that cannot occur in either half, so `GC|Rebel` and a campaign literally named
     * `GC|Rebel` cannot collide. The XML forbids neither character in a name, so the pair is
     * encoded rather than concatenated.
     */
    it("cannot be spoofed by a campaign name that contains the separator", () => {
        assert.notEqual(
            panelKey({ campaign: "GC", faction: "Rebel" }),
            panelKey({ campaign: "GC\u0000Rebel", faction: "" }),
        );
    });
});

describe("panelKey with a scope", () => {
    /**
     * A battle is its own panel. Keyed by the faction alone, opening a battle from the galactic
     * graph would only have revealed the galactic tab it was opened from.
     */
    it("separates a battle from the galaxy it belongs to, and from another battle", () => {
        const galaxy = panelKey({ campaign: "GC", faction: "Rebel" });
        const m2 = panelKey({
            campaign: "GC",
            faction: "Rebel",
            scope: "story_plots_m2_land.xml",
        });
        const m5 = panelKey({
            campaign: "GC",
            faction: "Rebel",
            scope: "story_plots_m5_space.xml",
        });
        assert.notEqual(galaxy, m2);
        assert.notEqual(m2, m5);
    });

    it("finds the same battle tab however the scope key is cased", () => {
        assert.equal(
            panelKey({
                campaign: "GC",
                faction: "Rebel",
                scope: "Story_Plots_M2_Land.xml",
            }),
            panelKey({
                campaign: "GC",
                faction: "Rebel",
                scope: "story_plots_m2_land.xml",
            }),
        );
    });
});

describe("panelTitle", () => {
    it("names both halves, because the faction is what the tab shows", () => {
        assert.equal(
            panelTitle({ campaign: "GC", faction: "Rebel" }),
            "Story - GC - Rebel",
        );
    });

    it("names the battle on a battle panel, after the chain it belongs to", () => {
        assert.equal(
            panelTitle({
                campaign: "GC",
                faction: "Rebel",
                scope: "story_plots_m2_land.xml",
                scopeLabel: "Story_Plots_M2_Land",
            }),
            "Battle - GC - Rebel - Story_Plots_M2_Land",
        );
    });
});

describe("graphTargets", () => {
    /**
     * One flat list rather than a campaign prompt followed by a faction prompt. The tree opens the
     * graph from its faction node, so this palette fallback is the only place that has to ask, and
     * asking twice for one action is the thing it exists to avoid.
     */
    it("offers one pick per faction, labelled with both halves", () => {
        const items = graphTargets(campaigns);

        assert.equal(items.length, 3);
        assert.equal(items[0].label, "Sandbox_Alderaans_Demise_Rebel - Rebel");
        assert.equal(items[1].label, "Sandbox_Alderaans_Demise_Rebel - Empire");
    });

    it("shows the manifest each one reads, since that is what tells two factions apart", () => {
        assert.equal(
            graphTargets(campaigns)[0].description,
            "Story_Plots_Sandbox_10B_Rebel.xml",
        );
    });

    it("follows each faction with its battles in play order, as scoped targets", () => {
        const withBattles = [
            {
                name: "GC",
                factions: [
                    {
                        faction: "Rebel",
                        manifestFile: "Story_Plots_Rebel.xml",
                        threads: [],
                        luaScripts: [],
                        battles: [
                            {
                                key: "story_plots_m5.xml",
                                label: "Story_Plots_M5",
                                rank: 1,
                                threads: [],
                            },
                            {
                                key: "story_plots_m2.xml",
                                label: "Story_Plots_M2",
                                rank: 0,
                                threads: [],
                            },
                        ],
                    },
                ],
            },
        ];

        const items = graphTargets(withBattles);

        assert.deepEqual(
            items.map((i) => i.label),
            [
                "GC - Rebel",
                "GC - Rebel - Story_Plots_M2",
                "GC - Rebel - Story_Plots_M5",
            ],
        );
        assert.equal(items[1].description, "Battle 1 of 2");
        assert.deepEqual(items[1].target, {
            campaign: "GC",
            faction: "Rebel",
            scope: "story_plots_m2.xml",
            scopeLabel: "Story_Plots_M2",
        });
    });

    it("carries the target through, so the caller never re-parses the label", () => {
        const picked: StoryGraphTarget = graphTargets(campaigns)[1].target;

        assert.deepEqual(picked, {
            campaign: "Sandbox_Alderaans_Demise_Rebel",
            faction: "Empire",
        });
    });
});

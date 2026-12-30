// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    effectGroupTree,
    effectSelectionRows,
    type EffectTreeEntry,
} from "./effectGroupTree";
import type { ParticleGroup } from "./particleScene";
import type { TreeItem } from "./previewTree";

const bone = (id: string, name: string): TreeItem => ({
    id,
    kind: "bone",
    name,
    parentId: null,
    visible: true,
    gatedOff: false,
});

/** An effect's row in the model tree: a proxy bone under the bone it is anchored on. */
const effect = (
    id: string,
    name: string,
    parentId: string,
    systemId: string,
    visible: boolean,
): TreeItem => ({
    id,
    kind: "particle",
    name,
    parentId,
    visible,
    gatedOff: !visible,
    systemId,
});

// A cruiser's engines: two glows that play, and the two turbo glows a rule of the unit holds off.
const ITEMS: TreeItem[] = [
    bone("bone:0", "Root"),
    bone("bone:1", "engines_small"),
    bone("bone:2", "engines_big"),
    effect("bone:3", "pe_engine_sml", "bone:1", "hull#0", true),
    effect("bone:4", "pte_engine_sml", "bone:1", "hull#1", false),
    effect("bone:5", "pe_engine_lrg", "bone:2", "hull#2", true),
    effect("bone:6", "pte_engine_lrg", "bone:2", "hull#3", false),
];

const group = (id: string, label: string, ids: string[]): ParticleGroup => ({
    id,
    label,
    source: "family",
    ids,
});

const ENGINES = group("family:engines", "Engines", ["hull#0", "hull#2"]);
const TURBO = group("family:turbo", "Turbo engines", ["hull#1", "hull#3"]);

/** What the tree draws, a line each: a group by its label and count, an effect by its name and bone. */
const drawn = (entries: readonly EffectTreeEntry[]): string[] =>
    entries.map((entry) =>
        entry.kind === "group"
            ? `${entry.group.label} ${entry.shown}/${entry.total} ${entry.state}${entry.open ? " open" : ""}`
            : `  ${entry.item.name} @ ${entry.bone}`,
    );

describe("the Effect groups tree", () => {
    /** A search for plain text, as the section compiles one. */
    const finds =
        (pattern: string) =>
        (text: string): boolean =>
            text.toLowerCase().includes(pattern);

    // A folded group would hide the effects that were asked for, so a search unfolds what it lists,
    // as a filter of the model tree never folds the rows that lead to a match.
    it("lists the groups a search finds an effect of, unfolded to the effects found", () => {
        assert.deepEqual(
            drawn(
                effectGroupTree(
                    [ENGINES, TURBO],
                    ITEMS,
                    new Set(),
                    finds("pte_"),
                ),
            ),
            [
                "Turbo engines 0/2 none open",
                "  pte_engine_sml @ engines_small",
                "  pte_engine_lrg @ engines_big",
            ],
        );
    });

    it("finds an effect by the bone its row stands under", () => {
        assert.deepEqual(
            drawn(
                effectGroupTree(
                    [ENGINES, TURBO],
                    ITEMS,
                    new Set(),
                    finds("engines_big"),
                ),
            ),
            [
                "Engines 2/2 all open",
                "  pe_engine_lrg @ engines_big",
                "Turbo engines 0/2 none open",
                "  pte_engine_lrg @ engines_big",
            ],
        );
    });

    // No effect of the group holds the word: its name for them is the group's.
    it("finds every effect of a group by the group's label", () => {
        assert.deepEqual(
            drawn(
                effectGroupTree(
                    [ENGINES, TURBO],
                    ITEMS,
                    new Set(),
                    finds("turbo"),
                ),
            ),
            [
                "Turbo engines 0/2 none open",
                "  pte_engine_sml @ engines_small",
                "  pte_engine_lrg @ engines_big",
            ],
        );
    });

    it("lists nothing where a search finds nothing", () => {
        assert.deepEqual(
            effectGroupTree(
                [ENGINES, TURBO],
                ITEMS,
                new Set(["family:engines"]),
                finds("laser"),
            ),
            [],
        );
    });

    it("lists each group folded, with how many of its effects play", () => {
        assert.deepEqual(
            drawn(effectGroupTree([ENGINES, TURBO], ITEMS, new Set())),
            ["Engines 2/2 all", "Turbo engines 0/2 none"],
        );
    });

    it("lists an open group's effects below it, in the group's order, each with the bone its row stands under", () => {
        assert.deepEqual(
            drawn(
                effectGroupTree(
                    [ENGINES, TURBO],
                    ITEMS,
                    new Set(["family:turbo"]),
                ),
            ),
            [
                "Engines 2/2 all",
                "Turbo engines 0/2 none open",
                "  pte_engine_sml @ engines_small",
                "  pte_engine_lrg @ engines_big",
            ],
        );
    });

    it("says some play once one effect of a group is switched off", () => {
        const items = ITEMS.map((item) =>
            item.id === "bone:5" ? { ...item, visible: false } : item,
        );

        assert.deepEqual(drawn(effectGroupTree([ENGINES], items, new Set())), [
            "Engines 1/2 some",
        ]);
    });

    it("lists an effect of two open groups under both, as two rows of the one effect", () => {
        const glows = group("prefix:pe", "Pe", ["hull#0"]);
        const entries = effectGroupTree(
            [ENGINES, glows],
            ITEMS,
            new Set(["family:engines", "prefix:pe"]),
        );
        const rows = entries.filter((entry) => entry.kind === "effect");

        assert.deepEqual(
            rows.map((row) => row.item.id),
            ["bone:3", "bone:5", "bone:3"],
        );
        assert.equal(new Set(rows.map((row) => row.key)).size, 3);
    });

    it("counts an effect whose row is not there yet, and lists it once it is", () => {
        const loading = ITEMS.filter((item) => item.id !== "bone:5");

        assert.deepEqual(
            drawn(
                effectGroupTree(
                    [ENGINES],
                    loading,
                    new Set(["family:engines"]),
                ),
            ),
            ["Engines 1/2 some open", "  pe_engine_sml @ engines_small"],
        );
    });

    it("hands the effects drawn to a selection as rows, in the order drawn", () => {
        const entries = effectGroupTree(
            [ENGINES, TURBO],
            ITEMS,
            new Set(["family:engines", "family:turbo"]),
        );

        assert.deepEqual(
            effectSelectionRows(entries).map((row) => row.node.id),
            ["bone:3", "bone:5", "bone:4", "bone:6"],
        );
    });
});

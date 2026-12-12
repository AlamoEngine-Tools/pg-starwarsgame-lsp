// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { PreviewAnimationSets } from "../../protocol/modelPreview";
import {
    animationSetPill,
    currentSetRows,
    otherSetRows,
    setName,
} from "./animationSets";

/** The Rebel pilot: a model with no clips of its own that plays the infantry's through its override. */
const pilot: PreviewAnimationSets = {
    current: "RI_INFANTRY.ALO",
    own: { model: "RI_PILOT.ALO", clips: 0 },
    override: {
        model: "RI_INFANTRY.ALO",
        clips: 52,
        tag: "Land_Model_Anim_Override_Name",
    },
    chosen: false,
};

/** The pilot with another model's set picked. */
const picked: PreviewAnimationSets = {
    ...pilot,
    current: "ei_trooper.alo",
    chosen: true,
};

/** A model opened on its own. */
const bare: PreviewAnimationSets = {
    current: "ri_infantry.alo",
    own: { model: "ri_infantry.alo", clips: 52 },
    override: null,
    chosen: false,
};

const listed = [
    { model: "ei_trooper.alo", clips: 56 },
    { model: "ni_twilek_f.alo", clips: 48 },
    { model: "ri_infantry.alo", clips: 52 },
];

describe("setName", () => {
    it("is the model's file name without folder or extension, in capitals", () => {
        assert.equal(setName("ri_infantry.alo"), "RI_INFANTRY");
        assert.equal(
            setName("Data\\Art\\Models\\Ri_Infantry.ALO"),
            "RI_INFANTRY",
        );
        assert.equal(setName("data/art/models/ei_trooper"), "EI_TROOPER");
    });
});

describe("animationSetPill", () => {
    it("names the set the scene plays", () => {
        assert.deepEqual(animationSetPill(pilot), {
            name: "RI_INFANTRY",
            chosen: false,
            title: "Animation set - RI_INFANTRY",
        });
    });

    it("says what the game plays when another set is picked", () => {
        assert.deepEqual(animationSetPill(picked), {
            name: "EI_TROOPER",
            chosen: true,
            title: "Animation set - EI_TROOPER. The game plays RI_INFANTRY.",
        });
    });
});

describe("currentSetRows", () => {
    it("lists the override first and marks it, with its tag, where the game plays it", () => {
        const [override, own] = currentSetRows(pilot, true);

        assert.deepEqual(override, {
            set: "override",
            label: "Animation override",
            name: "RI_INFANTRY",
            detail: "Land_Model_Anim_Override_Name",
            count: 52,
            active: true,
            disabledReason: null,
            title: "Animation override - Land_Model_Anim_Override_Name",
            pick: null,
        });
        assert.deepEqual(own, {
            set: "own",
            label: "Animations",
            name: "RI_PILOT",
            detail: null,
            count: 0,
            active: false,
            disabledReason: null,
            title: "Animations - RI_PILOT",
            // Not what the game plays for the pilot, so it is asked for by name.
            pick: "RI_PILOT.ALO",
        });
    });

    it("marks neither while another model's set is picked", () => {
        assert.deepEqual(
            currentSetRows(picked, true).map((row) => row.active),
            [false, false],
        );
    });

    it("marks the model's own set when that is the one picked over the override", () => {
        const own = currentSetRows(
            { ...pilot, current: "RI_PILOT.ALO", chosen: true },
            true,
        );

        assert.deepEqual(
            own.map((row) => row.active),
            [false, true],
        );
    });

    it("keeps the override row for a model opened on its own, disabled, and says why", () => {
        const [override, own] = currentSetRows(bare, false);

        assert.equal(override.disabledReason, "No object on stage");
        assert.equal(override.title, "Animation override - No object on stage");
        assert.equal(override.name, "");
        assert.equal(override.count, null);
        assert.equal(own.active, true);
        // Its own set is what the game plays, so picking it asks for the game's choice.
        assert.equal(own.pick, null);
    });

    it("says an object that writes no override has none", () => {
        const [override] = currentSetRows(bare, true);

        assert.equal(override.disabledReason, "None written");
        assert.equal(override.title, "Animation override - None written");
    });
});

describe("otherSetRows", () => {
    it("lists every set by name with its count, and marks none while the game's set plays", () => {
        const rows = otherSetRows(listed, pilot, "");

        assert.deepEqual(
            rows.map((row) => [row.name, row.count, row.active, row.pick]),
            [
                ["EI_TROOPER", 56, false, "ei_trooper.alo"],
                ["NI_TWILEK_F", 48, false, "ni_twilek_f.alo"],
                ["RI_INFANTRY", 52, false, "ri_infantry.alo"],
            ],
        );
    });

    it("marks the picked set", () => {
        assert.deepEqual(
            otherSetRows(listed, picked, "")
                .filter((row) => row.active)
                .map((row) => row.name),
            ["EI_TROOPER"],
        );
    });

    it("narrows by any part of the name, whatever its case", () => {
        assert.deepEqual(
            otherSetRows(listed, pilot, " twi ").map((row) => row.name),
            ["NI_TWILEK_F"],
        );
        assert.deepEqual(otherSetRows(listed, pilot, "zz"), []);
    });
});

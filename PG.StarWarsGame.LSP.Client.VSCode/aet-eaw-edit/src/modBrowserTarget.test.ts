// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { localisationTarget, storyTarget } from "./modBrowserTarget";

describe("where an open command lands in the Mod Browser (#386)", () => {
    it("lands on a localisation file's page of the Localisation outline", () => {
        assert.deepEqual(
            localisationTarget("D:/mod/Data/Text/MasterTextFile.csv"),
            {
                outline: "localisation",
                list: "D:/mod/Data/Text/MasterTextFile.csv",
                steps: [],
            },
        );
    });

    it("lands on a story beneath its campaign in the Campaign list", () => {
        assert.deepEqual(
            storyTarget({ campaign: "Sandbox_Rebel", faction: "Rebel" }),
            {
                outline: "story",
                list: "xml:Campaign",
                steps: [
                    { id: "Sandbox_Rebel" },
                    { relation: "factions", id: "Sandbox_Rebel/Rebel" },
                ],
            },
        );
    });

    it("lands on a battle beneath its story", () => {
        assert.deepEqual(
            storyTarget({
                campaign: "Sandbox_Rebel",
                faction: "Rebel",
                scope: "Story_M5_Space",
            }).steps,
            [
                { id: "Sandbox_Rebel" },
                { relation: "factions", id: "Sandbox_Rebel/Rebel" },
                {
                    relation: "battles",
                    id: "Sandbox_Rebel/Rebel/Story_M5_Space",
                },
            ],
        );
    });
});

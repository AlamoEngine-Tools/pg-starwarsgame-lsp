// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { clipsToLoad } from "./previewClips";

const SCENE = ["hull_idle_00.ala", "hull_die_00.ala"];

describe("clipsToLoad", () => {
    it("gives a model the clips the scene found for it", () => {
        assert.deepEqual(
            clipsToLoad({ opened: null, setPicked: false, scene: SCENE }),
            SCENE,
        );
    });

    it("gives a part that names clips of its own those, whatever is on stage", () => {
        assert.deepEqual(
            clipsToLoad({
                own: ["clone_die_00.ala"],
                opened: "hull_idle_00.ala",
                setPicked: true,
                scene: SCENE,
            }),
            ["clone_die_00.ala"],
        );
    });

    it("reads an empty list of a part's own as none named", () => {
        assert.deepEqual(
            clipsToLoad({
                own: [],
                opened: null,
                setPicked: false,
                scene: SCENE,
            }),
            SCENE,
        );
    });

    it("gives an animation opened on its own that clip alone", () => {
        assert.deepEqual(
            clipsToLoad({
                opened: "hull_idle_00.ala",
                setPicked: false,
                scene: SCENE,
            }),
            ["hull_idle_00.ala"],
        );
    });

    // #164: the scene is built on the picked set, and the geometry went on asking for the opened clip.
    it("gives an opened animation the picked set's clips", () => {
        assert.deepEqual(
            clipsToLoad({
                opened: "hull_idle_00.ala",
                setPicked: true,
                scene: ["other_idle_00.ala"],
            }),
            ["other_idle_00.ala"],
        );
    });
});

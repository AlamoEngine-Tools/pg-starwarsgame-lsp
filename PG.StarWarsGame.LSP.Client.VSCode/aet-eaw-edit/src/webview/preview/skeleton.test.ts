// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    alamoBoneName,
    alamoNodeName,
    ancestorsOf,
    type FlatBone,
    labelCandidates,
} from "./skeleton";

function bone(
    index: number,
    name: string,
    parent: number,
    visible = true,
): FlatBone {
    return { index, name, parent, visible };
}

/** A miniature of the Star Destroyer's shape: hull, hardpoint bones, damage proxies under them. */
const DESTROYER: FlatBone[] = [
    bone(0, "ROOT", -1),
    bone(1, "HP_F-L_Bone", 0),
    bone(2, "HP_F-L_EmitDamage", 0),
    bone(3, "p_hp_imperial_damage", 2),
    bone(4, "HP_F-R_Bone", 0),
    bone(5, "Engine_Glow", 0, false),
];

describe("alamoNodeName", () => {
    /**
     * three's glTF loader deletes `[ ] . : /` from a node name and keeps the original in
     * `userData.name`. A bone called `Weap_Turbo_LS_03_170._FP01` showed as
     * `Weap_Turbo_LS_03_170_FP01`, an author copied that into the XML, and the server rightly said
     * no such bone exists (#265).
     */
    it("reads the name the exporter wrote when the loader changed it", () => {
        const node = {
            name: "Weap_Turbo_LS_03_170_FP01#12",
            userData: { name: "Weap_Turbo_LS_03_170._FP01#12" },
        };
        assert.equal(alamoNodeName(node), "Weap_Turbo_LS_03_170._FP01#12");
        assert.deepEqual(alamoBoneName(alamoNodeName(node)), {
            name: "Weap_Turbo_LS_03_170._FP01",
            index: 12,
        });
    });

    it("reads the node's own name when the loader kept it", () => {
        assert.equal(
            alamoNodeName({ name: "HP_F-L_Bone#1", userData: {} }),
            "HP_F-L_Bone#1",
        );
    });

    /** A node the preview made itself carries no glTF extras, and no `name` under userData. */
    it("ignores a userData name that is not a string", () => {
        assert.equal(
            alamoNodeName({ name: "made#3", userData: { name: 7 } }),
            "made#3",
        );
    });
});

describe("alamoBoneName", () => {
    /** The suffix exists because a hull carries twenty bones with the same name. */
    it("recovers the name the XML references from the unique node name", () => {
        assert.deepEqual(alamoBoneName("HP_F-L_Bone#1"), {
            name: "HP_F-L_Bone",
            index: 1,
        });
    });

    it("keeps a name that itself contains a hash", () => {
        assert.deepEqual(alamoBoneName("odd#name#7"), {
            name: "odd#name",
            index: 7,
        });
    });

    it("rejects a node name that carries no index", () => {
        assert.equal(alamoBoneName("HP_F-L_Bone"), null);
        assert.equal(alamoBoneName("#3"), null);
        assert.equal(alamoBoneName("bone#notanumber"), null);
    });
});

describe("labelCandidates", () => {
    it("labels nothing when off", () => {
        assert.equal(labelCandidates(DESTROYER, "none", new Set([3])).size, 0);
    });

    it("labels only the selection", () => {
        assert.deepEqual(
            [...labelCandidates(DESTROYER, "selected", new Set([3]))],
            [3],
        );
    });

    it("labels nothing in selected mode with no selection", () => {
        assert.equal(labelCandidates(DESTROYER, "selected", new Set()).size, 0);
    });

    it("labels every bone when asked for all", () => {
        assert.equal(
            labelCandidates(DESTROYER, "all", new Set()).size,
            DESTROYER.length,
        );
    });
});

describe("ancestorsOf", () => {
    /** Selecting a bone in the viewport has to reveal it in the tree, which means expanding its path. */
    it("gives the path from the root down to the bone", () => {
        assert.deepEqual(ancestorsOf(DESTROYER, 3), [0, 2]);
    });

    it("is empty for a root", () => {
        assert.deepEqual(ancestorsOf(DESTROYER, 0), []);
    });

    /** A malformed file could describe a parent cycle; the panel must not hang on it. */
    it("terminates on a cycle", () => {
        const cyclic = [bone(0, "A", 1), bone(1, "B", 0)];

        assert.ok(ancestorsOf(cyclic, 0).length <= cyclic.length + 1);
    });
});

describe("labelCandidates, over a selection of several", () => {
    const bones = [
        { index: 0, name: "Root" },
        { index: 1, name: "A" },
        { index: 2, name: "B" },
    ] as never;

    it("names every selected bone, not only one of them", () => {
        // The panel selects several at once - two fire bones, a shift-run in the tree - and one
        // label for a selection of three says the other two are not selected.
        assert.deepEqual(
            [...labelCandidates(bones, "selected", new Set([1, 2]))].sort(),
            [1, 2],
        );
    });

    it("names none when nothing is selected", () => {
        assert.equal(labelCandidates(bones, "selected", new Set()).size, 0);
    });

    it("still names everything in `all`, whatever is selected", () => {
        assert.equal(labelCandidates(bones, "all", new Set([1])).size, 3);
    });

    it("names nothing in `none`", () => {
        assert.equal(labelCandidates(bones, "none", new Set([1, 2])).size, 0);
    });
});

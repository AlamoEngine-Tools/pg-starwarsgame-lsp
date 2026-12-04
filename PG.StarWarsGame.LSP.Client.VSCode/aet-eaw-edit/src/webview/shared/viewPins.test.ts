// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { pinnedAt, restingPick, withPin } from "./viewPins";

describe("view pins (#381)", () => {
    const pins = [
        { path: "a/origin", values: ["game"] },
        { path: "b/branch", values: ["Rebel_Branch"] },
    ];

    it("reads the pick kept at a path, and none where nothing is", () => {
        assert.deepEqual(pinnedAt(pins, "b/branch"), ["Rebel_Branch"]);
        assert.equal(pinnedAt(pins, "c/scope"), null);
        assert.equal(pinnedAt(null, "a/origin"), null);
    });

    it("keeps a pick at a path, replacing the one there was and leaving the rest", () => {
        assert.deepEqual(withPin(pins, "b/branch", ["Empire_Branch"]), [
            { path: "a/origin", values: ["game"] },
            { path: "b/branch", values: ["Empire_Branch"] },
        ]);
        assert.deepEqual(withPin(pins, "c/scope", ["key"]), [
            ...pins,
            { path: "c/scope", values: ["key"] },
        ]);
    });

    it("lets a pin go when no values are kept", () => {
        assert.deepEqual(withPin(pins, "a/origin", null), [
            { path: "b/branch", values: ["Rebel_Branch"] },
        ]);
        assert.deepEqual(withPin(pins, "a/origin", []), [
            { path: "b/branch", values: ["Rebel_Branch"] },
        ]);
    });

    it("rests a single pick at its pin where this view can pick it", () => {
        const languages = (value: string): boolean =>
            ["key", "ENGLISH", "GERMAN"].includes(value);

        assert.equal(restingPick(["GERMAN"], "all", languages), "GERMAN");
        // A file without the language rests at the base; the pin stays for the files that have it.
        assert.equal(restingPick(["FRENCH"], "all", languages), "all");
        assert.equal(restingPick(null, "all", languages), "all");
    });
});

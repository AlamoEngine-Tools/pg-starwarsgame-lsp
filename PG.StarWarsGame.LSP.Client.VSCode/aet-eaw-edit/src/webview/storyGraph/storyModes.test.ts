// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { canEnter, storyModes } from "./storyModes";

const REASON = "Every thread here belongs to another project.";

describe("storyModes", () => {
    it("always lists all three modes, in the dial's order", () => {
        for (const simulator of [true, false]) {
            for (const editBlockedBy of [null, REASON]) {
                assert.deepEqual(
                    storyModes({ simulator, editBlockedBy }).map((m) => m.id),
                    ["view", "edit", "simulate"],
                );
            }
        }
    });

    it("disables Simulation with its reason while the simulator is off, and nothing else", () => {
        const modes = storyModes({ simulator: false, editBlockedBy: null });

        assert.deepEqual(
            modes.filter((m) => m.disabled).map((m) => m.disabledReason),
            ["Simulation - off in the experimental settings"],
        );
        assert.equal(canEnter(modes, "simulate"), false);
        assert.equal(canEnter(modes, "edit"), true);
        assert.equal(canEnter(modes, "view"), true);
    });

    it("disables Edit with the reason the graph gives, and nothing else", () => {
        const modes = storyModes({ simulator: true, editBlockedBy: REASON });

        assert.deepEqual(
            modes.filter((m) => m.disabled).map((m) => m.disabledReason),
            [REASON],
        );
        assert.equal(canEnter(modes, "edit"), false);
        assert.equal(canEnter(modes, "simulate"), true);
    });
});

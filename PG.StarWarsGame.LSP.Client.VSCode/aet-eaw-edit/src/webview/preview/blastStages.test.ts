// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { BlastStages } from "./blastStages";

describe("BlastStages", () => {
    it("builds up for the ability's charge time, then stays charged until it is switched off", () => {
        const blast = new BlastStages();
        assert.equal(blast.stage, "off");

        blast.set(5);
        assert.equal(blast.stage, "buildup");
        blast.step(4.9, 2);
        assert.equal(blast.stage, "buildup");
        blast.step(0.2, 2);
        assert.equal(blast.stage, "charged");
        blast.step(1000, 2);
        assert.equal(blast.stage, "charged");

        blast.set(null);
        assert.equal(blast.stage, "off");
    });

    it("counts the special weapons as the charge completes: one lost later leaves it charged", () => {
        const blast = new BlastStages();
        blast.set(1);
        blast.step(1, 1);

        blast.step(1, 0);

        assert.equal(blast.stage, "charged");
    });

    it("shows the charged stage for one frame where no special weapon is left to fire", () => {
        const blast = new BlastStages();
        blast.set(1);
        blast.step(1, 0);
        assert.equal(blast.stage, "charged");
        blast.step(0.01, 0);
        assert.equal(blast.stage, "charged");

        blast.step(0.03, 0);

        assert.equal(blast.stage, "off");
        blast.step(10, 2);
        assert.equal(blast.stage, "off", "until it is switched on again");
    });

    it("says whether a step changed the stage, and starts once per switch", () => {
        const blast = new BlastStages();

        assert.equal(blast.set(1), true);
        assert.equal(blast.set(1), false);
        assert.equal(blast.step(0.5, 1), false);
        assert.equal(blast.set(1), false);
        assert.equal(blast.step(0.6, 1), true);
        assert.equal(blast.set(null), true);
        assert.equal(blast.set(null), false);
    });
});

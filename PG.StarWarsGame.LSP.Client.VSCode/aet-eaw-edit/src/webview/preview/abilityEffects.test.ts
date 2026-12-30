// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    abilityEffect,
    effectBone,
    effectOnTarget,
    listedBones,
} from "./abilityEffects";

describe("the effect an ability's own record names", () => {
    // Measured in the game: four abilities read it, and each puts it somewhere else.
    it("is on one of the listed bones for a self-destruct, held while it counts down", () => {
        assert.deepEqual(
            abilityEffect({
                type: "SELF_DESTRUCT",
                particleEffect: "Pulse_Cannon_Tank_Overheat",
                ownerAttachmentBone: "b_overheat_00",
                expirationSeconds: 2,
            }),
            {
                name: "Pulse_Cannon_Tank_Overheat",
                bones: ["b_overheat_00"],
                once: false,
            },
        );
    });

    it("is none for a self-destruct with no time to count down, which the game does not start", () => {
        for (const expirationSeconds of [0, null, undefined]) {
            assert.equal(
                abilityEffect({
                    type: "SELF_DESTRUCT",
                    particleEffect: "Overheat",
                    expirationSeconds,
                }),
                null,
            );
        }
    });

    it("is on the unit itself for a lure, held while it runs, whatever bone the record lists", () => {
        assert.deepEqual(
            abilityEffect({
                type: "lure",
                particleEffect: " Lure_Ability_Particle ",
                ownerAttachmentBone: "B_Any",
            }),
            { name: "Lure_Ability_Particle", bones: [], once: false },
        );
    });

    it("is on the unit once for replenished wingmen", () => {
        assert.deepEqual(
            abilityEffect({
                type: "REPLENISH_WINGMEN",
                particleEffect: "Replenish_Wingmen_Particle_Effect",
            }),
            {
                name: "Replenish_Wingmen_Particle_Effect",
                bones: [],
                once: true,
            },
        );
    });

    it("is none on the unit for concentrate fire, whose effect goes on the target", () => {
        const fire = {
            type: "CONCENTRATE_FIRE",
            particleEffect: "Home_One_Target_Particles",
        };

        assert.equal(abilityEffect(fire), null);
        assert.equal(effectOnTarget(fire), true);
        assert.equal(effectOnTarget({ type: "CONCENTRATE_FIRE" }), false);
        assert.equal(
            effectOnTarget({ type: "LURE", particleEffect: "x" }),
            false,
        );
    });

    it("is none for an ability that reads no effect, and for a record that names none", () => {
        assert.equal(
            abilityEffect({ type: "TURBO", particleEffect: "Some_Effect" }),
            null,
        );
        assert.equal(
            abilityEffect({ type: "LURE", particleEffect: " " }),
            null,
        );
        assert.equal(abilityEffect({ type: "LURE" }), null);
    });
});

describe("the bones an ability lists", () => {
    it("are the names between the commas, with the blanks around them dropped", () => {
        assert.deepEqual(
            listedBones("B_Trooper_00, B_Trooper_01, B_Trooper_02 "),
            ["B_Trooper_00", "B_Trooper_01", "B_Trooper_02"],
        );
        assert.deepEqual(listedBones("b_overheat_00"), ["b_overheat_00"]);
        assert.deepEqual(listedBones(" , "), []);
        assert.deepEqual(listedBones(null), []);
    });

    it("give one of them to each use of the effect, by a roll, as the game picks one at random", () => {
        const effect = { name: "x", bones: ["a", "b", "c"], once: false };

        assert.equal(effectBone(effect, 0), "a");
        assert.equal(effectBone(effect, 0.34), "b");
        assert.equal(effectBone(effect, 0.999), "c");
        // A roll of exactly 1 is no index of its own.
        assert.equal(effectBone(effect, 1), "c");
    });

    it("give none for an effect that goes on the unit itself", () => {
        assert.equal(
            effectBone({ name: "x", bones: [], once: true }, 0.5),
            null,
        );
    });
});

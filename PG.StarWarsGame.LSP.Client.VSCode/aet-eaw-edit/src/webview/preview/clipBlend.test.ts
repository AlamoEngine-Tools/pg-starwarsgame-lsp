// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type PreviewClipSwitches } from "../../protocol/modelPreview";
import { blendSeconds, goesOver } from "./clipBlend";

const TIMES: PreviewClipSwitches = {
    attackIsOverlay: false,
    toMoveSeconds: 0.11,
    toMoveCrouchedSeconds: 0.12,
    toIdleSeconds: 0.13,
    toIdleCrouchedSeconds: 0.14,
    turnSeconds: 0.15,
    flinchSeconds: 0.16,
    cinematicSeconds: 0.17,
};

const between = (from: string, to: string): number =>
    blendSeconds("UNIT", `UNIT_${from}_00.ala`, `UNIT_${to}_00.ala`, TIMES);

describe("blendSeconds", () => {
    it("takes the game's time for each switch that was measured", () => {
        const measured: [string, string, number][] = [
            ["idle", "attack", 0.4],
            ["attack", "attack", 0.1],
            ["attackidle", "attack", 0.1],
            ["attack", "attackidle", 0],
            ["attack", "idle", 0.4],
            ["attackidle", "idle", 0.4],
            ["idle", "idle", 0],
            ["idle", "crouchidle", 0.4],
            ["idle", "move", 0.11],
            ["crouchidle", "crouchmove", 0.12],
            ["move", "idle", 0.13],
            ["crouchmove", "crouchidle", 0.14],
            ["idle", "turnl", 0.15],
            ["idle", "die", 0.5],
            ["move", "die", 0.5],
            ["idle", "flinch", 0.16],
            ["flinch", "idle", 0.16],
            ["idle", "cinematic", 0.17],
        ];

        for (const [from, to, seconds] of measured) {
            assert.equal(between(from, to), seconds, `${from} to ${to}`);
        }
    });

    it("cuts where no time was measured", () => {
        assert.equal(between("move", "move"), 0);
        assert.equal(between("idle", "deploy"), 0);
    });

    it("cuts for a bare model, which no unit plays", () => {
        assert.equal(
            blendSeconds("UNIT", "UNIT_idle_00", "UNIT_die_00", null),
            0,
        );
    });
});

describe("goesOver", () => {
    const overlay = { ...TIMES, attackIsOverlay: true };

    it("plays an attack over the clip that runs, for a type that says so", () => {
        assert.equal(
            goesOver("UNIT", "UNIT_idle_00", "UNIT_attack_00", overlay),
            true,
        );
        assert.equal(
            goesOver("UNIT", "UNIT_attackidle_00", "UNIT_attack_00", overlay),
            true,
        );
        assert.equal(
            goesOver("UNIT", "UNIT_idle_00", "UNIT_attack_00", TIMES),
            false,
        );
        assert.equal(
            goesOver("UNIT", "UNIT_idle_00", "UNIT_attack_00", null),
            false,
        );
    });

    it("plays any other clip, and an attack with nothing to go over, by itself", () => {
        assert.equal(
            goesOver("UNIT", "UNIT_idle_00", "UNIT_move_00", overlay),
            false,
        );
        assert.equal(goesOver("UNIT", null, "UNIT_attack_00", overlay), false);
        assert.equal(
            goesOver("UNIT", "UNIT_attack_01", "UNIT_attack_00", overlay),
            false,
        );
    });
});

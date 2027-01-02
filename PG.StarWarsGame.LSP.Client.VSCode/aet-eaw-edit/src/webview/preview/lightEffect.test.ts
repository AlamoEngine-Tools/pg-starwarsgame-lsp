// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type Look, PLAIN_LOOK } from "./cloakFade";
import {
    countdownClipStart,
    type LightEffect,
    lightEffectStrength,
    lightScaleAt,
    selfDestructCalledOff,
    selfDestructPulse,
    UnitLight,
} from "./lightEffect";

function close(actual: number | null, expected: number, what: string): void {
    assert.ok(
        actual !== null && Math.abs(actual - expected) < 1e-6,
        `${what}: ${actual} is not ${expected}`,
    );
}

function closeLook(actual: Look, expected: Look, what: string): void {
    for (const part of ["r", "g", "b", "a"] as const) {
        close(actual[part], expected[part], `${what}, ${part}`);
    }
}

const pulse = (kind: LightEffect["kind"], pulses = 1): LightEffect => ({
    kind,
    colour: [3, 0, 0],
    seconds: 4,
    pulses,
    start: 10,
});

describe("lightEffectStrength", () => {
    // Measured in the game: a linear pulse rises to full over the first half of a pulse and falls
    // over the second, and the effect is over when its time is.
    it("rises and falls in a straight line over one linear pulse", () => {
        close(lightEffectStrength(pulse("linearPulse"), 10), 0, "at its start");
        close(
            lightEffectStrength(pulse("linearPulse"), 11),
            0.5,
            "a quarter in",
        );
        close(lightEffectStrength(pulse("linearPulse"), 12), 1, "half way");
        close(
            lightEffectStrength(pulse("linearPulse"), 13),
            0.5,
            "three quarters",
        );
        assert.equal(lightEffectStrength(pulse("linearPulse"), 14), null);
    });

    it("runs each of several pulses in its share of the time", () => {
        close(lightEffectStrength(pulse("linearPulse", 2), 11), 1, "the first");
        close(lightEffectStrength(pulse("linearPulse", 2), 12), 0, "between");
        close(
            lightEffectStrength(pulse("linearPulse", 2), 13),
            1,
            "the second",
        );
    });

    it("follows half a sine over a smooth pulse", () => {
        close(
            lightEffectStrength(pulse("smoothPulse"), 11),
            Math.SQRT1_2,
            "a quarter in",
        );
        close(lightEffectStrength(pulse("smoothPulse"), 12), 1, "half way");
    });

    // A flash is the other way round: the colour at once, then back to the model's own light.
    it("starts a colour flash at full and lets it go over its time", () => {
        close(lightEffectStrength(pulse("colourFlash"), 10), 1, "at its start");
        close(lightEffectStrength(pulse("colourFlash"), 13), 0.25, "late");
        assert.equal(lightEffectStrength(pulse("colourFlash"), 14), null);
    });

    it("is nothing before the effect has started", () => {
        assert.equal(lightEffectStrength(pulse("linearPulse"), 9), null);
    });
});

describe("lightScaleAt", () => {
    it("takes the light towards the effect's colour by its strength, and leaves the alpha", () => {
        const faded: Look = { r: 1, g: 1, b: 1, a: 0.4 };

        closeLook(
            lightScaleAt(faded, pulse("linearPulse"), 11),
            { r: 2, g: 0.5, b: 0.5, a: 0.4 },
            "a quarter in",
        );
    });

    it("leaves the look as it is with no effect, and after one is over", () => {
        assert.equal(lightScaleAt(PLAIN_LOOK, null, 11), PLAIN_LOOK);
        assert.equal(
            lightScaleAt(PLAIN_LOOK, pulse("linearPulse"), 14),
            PLAIN_LOOK,
        );
    });
});

describe("a self-destruct's light", () => {
    // Measured in the game: one linear pulse to (3, 0, 0) over twice the countdown, so the light is
    // full red in the moment the countdown ends and the unit dies.
    it("is full red when the countdown ends", () => {
        const light = selfDestructPulse(2, 5);

        closeLook(
            lightScaleAt(PLAIN_LOOK, light, 6),
            { r: 2, g: 0.5, b: 0.5, a: 1 },
            "half way through the countdown",
        );
        closeLook(
            lightScaleAt(PLAIN_LOOK, light, 7),
            { r: 3, g: 0, b: 0, a: 1 },
            "at the countdown's end",
        );
    });

    // Measured in the game: switched off under way, the light flashes to the same colour and goes
    // back over what was left of the countdown.
    it("flashes and goes back over the rest of the countdown when it is called off", () => {
        const off = selfDestructCalledOff(selfDestructPulse(2, 5), 2, 5.5);

        assert.deepEqual(off, {
            kind: "colourFlash",
            colour: [3, 0, 0],
            seconds: 1.5,
            pulses: 1,
            start: 5.5,
        });
    });
});

describe("countdownClipStart", () => {
    // Measured in the game: the self-destruct's clip is started so far in that it ends with the
    // countdown, and at its start where it is the shorter of the two.
    it("starts a clip so that it ends with the countdown", () => {
        assert.equal(countdownClipStart(5, 2), 3);
        assert.equal(countdownClipStart(1.5, 2), 0);
    });
});

describe("UnitLight", () => {
    // Measured in the game: the unit is killed when the countdown is over, so the red is gone with
    // it and the falling half of the pulse is never seen.
    it("runs a self-destruct's pulse on its own clock and ends it with the countdown", () => {
        const light = new UnitLight();

        assert.equal(light.apply(PLAIN_LOOK), PLAIN_LOOK);

        light.step(3);
        light.startSelfDestruct(2);
        light.step(1);
        closeLook(
            light.apply(PLAIN_LOOK),
            { r: 2, g: 0.5, b: 0.5, a: 1 },
            "a second in",
        );

        light.step(0.9);
        closeLook(
            light.apply(PLAIN_LOOK),
            { r: 2.9, g: 0.05, b: 0.05, a: 1 },
            "just before the countdown ends",
        );

        light.step(0.2);
        assert.equal(light.apply(PLAIN_LOOK), PLAIN_LOOK);
    });

    it("turns a running pulse into its flash when the self-destruct is called off", () => {
        const light = new UnitLight();

        light.startSelfDestruct(2);
        light.step(0.5);
        light.callOffSelfDestruct(2);
        closeLook(
            light.apply(PLAIN_LOOK),
            { r: 3, g: 0, b: 0, a: 1 },
            "in the moment it is called off",
        );

        light.step(1.5);
        assert.equal(light.apply(PLAIN_LOOK), PLAIN_LOOK);
    });

    it("has nothing to call off where no pulse runs, and is plain after a reset", () => {
        const light = new UnitLight();

        light.callOffSelfDestruct(2);
        assert.equal(light.apply(PLAIN_LOOK), PLAIN_LOOK);

        light.startSelfDestruct(2);
        light.step(1);
        light.reset();
        assert.equal(light.apply(PLAIN_LOOK), PLAIN_LOOK);
    });

    // The countdown is half the pulse: the unit dies while the light is at its fullest, and what
    // its death sets off is drawn without the red.
    it("says once when a self-destruct has counted down, its light gone by then, and not when it was called off", () => {
        const light = new UnitLight();
        let counted = 0;
        let atTheEnd: unknown;

        light.startSelfDestruct(2, () => {
            counted++;
            atTheEnd = light.apply(PLAIN_LOOK);
        });
        light.step(1.9);
        assert.equal(counted, 0);
        light.step(0.2);
        light.step(0.5);
        assert.equal(counted, 1);
        assert.equal(atTheEnd, PLAIN_LOOK);

        light.startSelfDestruct(2, () => counted++);
        light.step(1);
        light.callOffSelfDestruct(2);
        light.step(3);
        assert.equal(counted, 1);
    });
});

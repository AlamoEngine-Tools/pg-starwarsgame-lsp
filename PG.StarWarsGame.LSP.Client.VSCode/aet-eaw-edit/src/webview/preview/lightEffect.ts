// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A unit's light effect: a colour the light its model is drawn with is taken to for a while.
//
// Measured in the game. Each frame a model's light starts at white, (1, 1, 1), and what the unit is
// in multiplies it: a cloak, a fade. A light effect comes after those and takes the red, green and
// blue of that light towards its own colour, by a strength from 0 to 1 that depends on its kind:
//
//   a linear pulse   rises in a straight line over the first half of a pulse and falls over the second
//   a smooth pulse   follows half a sine over a pulse
//   a colour flash   is at full at once and goes back to nothing over its time
//
// A pulse runs its count of pulses in its time, each in an equal share. The effect is over when its
// time is. The colour is a factor of the light, not a colour from 0 to 1: a self-destruct's is
// (3, 0, 0), three times the red and none of the rest. The alpha is not the effect's.

import { type Look } from "./cloakFade";

export type LightEffectKind = "colourFlash" | "linearPulse" | "smoothPulse";

export interface LightEffect {
    kind: LightEffectKind;
    /** The light's red, green and blue at the effect's full strength: factors of the light. */
    colour: readonly [number, number, number];
    /** How long the effect lasts. */
    seconds: number;
    /** How many pulses a pulse runs in that time. A flash has no use for it. */
    pulses: number;
    /** When it started, on the clock it is asked by. */
    start: number;
}

/** How far the light is taken to the effect's colour at `now`, or null where the effect is not on. */
export function lightEffectStrength(
    effect: LightEffect,
    now: number,
): number | null {
    const run = now - effect.start;

    if (run < 0 || run >= effect.seconds) {
        return null;
    }

    if (effect.kind === "colourFlash") {
        return 1 - run / effect.seconds;
    }

    const pulse = effect.seconds / effect.pulses;
    const within = (run - pulse * Math.floor(run / pulse)) / pulse;

    return effect.kind === "linearPulse"
        ? (within >= 0.5 ? 1 - within : within) * 2
        : Math.sin(within * Math.PI);
}

/** A look with its light taken towards the effect's colour as far as the effect is on at `now`. */
export function lightScaleAt(
    look: Look,
    effect: LightEffect | null,
    now: number,
): Look {
    const strength = effect === null ? null : lightEffectStrength(effect, now);

    if (effect === null || strength === null) {
        return look;
    }

    const towards = (from: number, to: number): number =>
        from + (to - from) * strength;

    return {
        r: towards(look.r, effect.colour[0]),
        g: towards(look.g, effect.colour[1]),
        b: towards(look.b, effect.colour[2]),
        a: look.a,
    };
}

/**
 * A self-destruct's light. Measured in the game: one linear pulse to (3, 0, 0) that lasts twice the
 * countdown, so the light is at full red in the moment the countdown ends and the unit dies.
 */
export function selfDestructPulse(
    countdownSeconds: number,
    now: number,
): LightEffect {
    return {
        kind: "linearPulse",
        colour: [3, 0, 0],
        seconds: countdownSeconds * 2,
        pulses: 1,
        start: now,
    };
}

/**
 * The light of a self-destruct that is switched off under way. Measured in the game: a flash of the
 * same colour, over what was left of the countdown.
 */
export function selfDestructCalledOff(
    running: LightEffect,
    countdownSeconds: number,
    now: number,
): LightEffect {
    const done = Math.min(
        1,
        Math.max(0, (now - running.start) / countdownSeconds),
    );

    return {
        kind: "colourFlash",
        colour: running.colour,
        seconds: countdownSeconds * (1 - done),
        pulses: 1,
        start: now,
    };
}

/**
 * Where a self-destruct's clip starts. Measured in the game: so far in that it ends with the
 * countdown, and at its start where the clip is the shorter of the two - it then ends first and
 * holds. The game counts in the clip's frames; this is that place to within half a frame.
 */
export function countdownClipStart(
    clipSeconds: number,
    countdownSeconds: number,
): number {
    return Math.max(0, clipSeconds - countdownSeconds);
}

/** The light effect of the unit on show, on a clock the viewport steps with its frames. */
export class UnitLight {
    private now = 0;
    private effect: LightEffect | null = null;
    /** When a running self-destruct has counted down, and what to call then, if anything. */
    private countdown: { at: number; done?: () => void } | null = null;

    step(dt: number): void {
        this.now += dt;

        if (this.countdown !== null && this.now >= this.countdown.at) {
            const { done } = this.countdown;

            this.countdown = null;
            // The light is the living unit's. Gone before the death is called, so that what the
            // death sets off and leaves is drawn without it.
            this.effect = null;
            done?.();
        }

        if (
            this.effect !== null &&
            lightEffectStrength(this.effect, this.now) === null
        ) {
            this.effect = null;
        }
    }

    /**
     * Starts a self-destruct's pulse over its countdown. When the countdown is over - half-way
     * through the pulse, with the light at its fullest - the light ends and `countedDown` is called
     * once. Measured in the game: the unit is killed then, so the falling half of the pulse is
     * never seen.
     */
    startSelfDestruct(
        countdownSeconds: number,
        countedDown?: () => void,
    ): void {
        this.effect = selfDestructPulse(countdownSeconds, this.now);
        this.countdown = {
            at: this.now + countdownSeconds,
            done: countedDown,
        };
    }

    /**
     * Turns a running pulse into the flash of a self-destruct called off, which then counts down
     * no more. Nothing where none runs.
     */
    callOffSelfDestruct(countdownSeconds: number): void {
        this.countdown = null;

        if (this.effect !== null) {
            this.effect = selfDestructCalledOff(
                this.effect,
                countdownSeconds,
                this.now,
            );
        }
    }

    /** No effect, as for a new subject. */
    reset(): void {
        this.effect = null;
        this.countdown = null;
    }

    /** The look with the running effect on it. */
    apply(look: Look): Look {
        return lightScaleAt(look, this.effect, this.now);
    }
}

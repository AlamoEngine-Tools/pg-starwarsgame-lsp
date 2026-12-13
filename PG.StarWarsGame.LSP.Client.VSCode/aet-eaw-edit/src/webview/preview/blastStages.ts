// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The stages of the blast ability, and the parts of the model each one shows.
//
// Measured in the game, off one counter the unit keeps:
//
// - Applied, the ability shows the parts named `buildup` for the Charge_Up_Seconds of its block.
// - Once they are over it hides those and shows the `charged` ones, in the same frame, and counts the
//   unit's live HARD_POINT_WEAPON_SPECIAL hardpoints. Nothing ends this stage but their shots, one each.
// - After the last of them both are hidden, and stay so through the recharge, which had been running since
//   the ability was applied. With no such hardpoint left they are hidden on the next frame.
//
// The preview's unit fires nothing, so the reader ends the charged stage: switching the ability off stands
// for the shots.

/** The type of the hardpoints whose shots the blast waits for. */
export const SPECIAL_WEAPON = "HARD_POINT_WEAPON_SPECIAL";

/** One step of the game's clock, which is how long a charge with nothing to fire it is seen. */
const LOGIC_FRAME = 1 / 30;

export type BlastStage = "off" | "buildup" | "charged";

/** Whether an ability is the blast. */
export function isBlast(abilityType: string): boolean {
    return abilityType.trim().toUpperCase() === "BLAST";
}

/** Whether the blast writes a part of this name - any part whose name contains the word, case ignored. */
export function blastTouches(name: string): boolean {
    return blastWrite("off", name, undefined) !== undefined;
}

/** What a stage writes to a part of this name, or `written` when it writes nothing there. */
export function blastWrite(
    stage: BlastStage,
    name: string,
    written: boolean | undefined,
): boolean | undefined {
    const lower = name.toLowerCase();
    let last = written;

    if (lower.includes("buildup")) {
        last = stage === "buildup";
    }
    if (lower.includes("charged")) {
        last = stage === "charged";
    }

    return last;
}

export class BlastStages {
    stage: BlastStage = "off";
    /** Whether the ability is switched on, which outlasts a charge that nothing could fire. */
    private on = false;
    /** What is left of the stage, in seconds; endless for a charge waiting for its shots. */
    private left = 0;

    /**
     * Applies the blast with this charge time, or - with null - ends it. One already applied runs on.
     *
     * Answers whether the stage changed.
     */
    set(chargeSeconds: number | null): boolean {
        if (this.on === (chargeSeconds !== null)) {
            return false;
        }

        this.on = chargeSeconds !== null;
        this.left = chargeSeconds ?? 0;
        return this.enter(this.on ? "buildup" : "off");
    }

    /**
     * Steps the stage on.
     *
     * @param specialWeapons How many of the unit's special weapons are live now. Read as the charge
     *     completes: one destroyed after that changes nothing.
     */
    step(dt: number, specialWeapons: number): boolean {
        if (this.stage === "off") {
            return false;
        }

        this.left -= dt;
        // A step or two of a float's width short of the end is the end.
        if (this.left > 1e-6) {
            return false;
        }

        if (this.stage === "charged") {
            return this.enter("off");
        }

        this.left = specialWeapons > 0 ? Infinity : LOGIC_FRAME;
        return this.enter("charged");
    }

    private enter(stage: BlastStage): boolean {
        const changed = this.stage !== stage;
        this.stage = stage;
        return changed;
    }
}

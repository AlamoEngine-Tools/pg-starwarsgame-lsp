// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// How the game goes from one of a unit's clips to the next (#445): how long the switch takes, and whether
// the next clip plays over the one that runs instead of taking its place.
//
// The times are the game's, measured switch by switch. The ones a file can change come from the server,
// which has the type's tags and GameConstants; the rest are constants of the game. A switch that was not
// measured cuts.

import { type PreviewClipSwitches } from "../../protocol/modelPreview";
import { type ClipName, readClip } from "./animationNames";

const IDLE_TO_ATTACK = 0.4;
const ATTACK_TO_ATTACK = 0.1;
const TO_IDLE = 0.4;
const TO_DEATH = 0.5;

/** Standing with the target still in its sights, between two attacks. */
const isAttackIdle = (clip: ClipName): boolean => clip.action === "attackidle";

const isTurn = (clip: ClipName): boolean => clip.action.startsWith("turn");

/**
 * How long the switch between two clips takes, in seconds; 0 is a cut.
 *
 * @param model The model the clips are named after.
 * @param switches The unit's own times, or null for a bare model: no unit plays it, so it cuts.
 */
export function blendSeconds(
    model: string,
    fromName: string,
    toName: string,
    switches: PreviewClipSwitches | null | undefined,
): number {
    if (switches === null || switches === undefined) {
        return 0;
    }

    const from = readClip(model, fromName);
    const to = readClip(model, toName);

    if (to.family === "death") {
        return TO_DEATH;
    }
    if (to.action === "flinch" || from.action === "flinch") {
        return switches.flinchSeconds;
    }
    if (to.family === "cinematic") {
        return switches.cinematicSeconds;
    }
    if (to.family === "attack") {
        return from.family === "attack" || isAttackIdle(from)
            ? ATTACK_TO_ATTACK
            : IDLE_TO_ATTACK;
    }
    if (to.action === "idle") {
        if (from.family === "move") {
            return from.stance === "crouched"
                ? switches.toIdleCrouchedSeconds
                : switches.toIdleSeconds;
        }
        // Another take of the same idle cuts in.
        return from.action === "idle" && from.stance === to.stance
            ? 0
            : TO_IDLE;
    }
    if (to.family === "move" && from.family !== "move") {
        if (isTurn(to)) {
            return switches.turnSeconds;
        }
        return to.stance === "crouched"
            ? switches.toMoveCrouchedSeconds
            : switches.toMoveSeconds;
    }

    return 0;
}

/**
 * Whether a clip plays over the one that runs: an attack of a type that says so, over anything but
 * another attack. With nothing running there is nothing to go over, and the attack plays by itself.
 */
export function goesOver(
    model: string,
    under: string | null,
    clip: string,
    switches: PreviewClipSwitches | null | undefined,
): boolean {
    return (
        switches?.attackIsOverlay === true &&
        under !== null &&
        readClip(model, clip).family === "attack" &&
        readClip(model, under).family !== "attack"
    );
}

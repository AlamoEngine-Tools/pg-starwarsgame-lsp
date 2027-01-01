// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The effect an ability's own record names, and where the game puts it.
//
// Measured in the game: four abilities read the effect a unit ability names, and each puts it
// somewhere else. A self-destruct puts it on the unit, on one of the bones the ability lists, picked
// at random for each use - or on the unit itself when it lists none - and only where it has a time to
// count down. A lure creates it at the unit and keeps it for as long as the lure runs. Replenished
// wingmen each get it once. Concentrate fire puts it on the TARGET, so nothing of it is on the unit.
// No other ability reads the tag, whatever its record writes.
//
// The bones a record lists are read by two abilities: the self-destruct above, and a troop deployment,
// which hangs its troopers on them. So a bone alone shows nothing on the unit.

import type { PreviewAbility } from "../../protocol/modelPreview";

/** What of an ability says which effect it has. */
export type AbilityEffectSource = Pick<PreviewAbility, "type"> &
    Partial<
        Pick<
            PreviewAbility,
            | "particleEffect"
            | "ownerAttachmentBone"
            | "expirationSeconds"
            | "blastEffect"
        >
    >;

/** An ability's effect on the unit that has it. */
export interface AbilityEffect {
    /** The effect's name: a particle object, started by name. */
    name: string;
    /** The bones it may be put on, one for each use. Empty for an effect on the unit itself. */
    bones: readonly string[];
    /** Played once when the ability is used, where a held one stays until the ability goes off. */
    once: boolean;
}

const SELF_DESTRUCT = "SELF_DESTRUCT";
const CONCENTRATE_FIRE = "CONCENTRATE_FIRE";

/** The abilities that put their effect on the unit: on a listed bone or the unit itself, held or once. */
const ON_THE_UNIT: ReadonlyMap<string, { listedBone: boolean; once: boolean }> =
    new Map([
        [SELF_DESTRUCT, { listedBone: true, once: false }],
        ["LURE", { listedBone: false, once: false }],
        ["REPLENISH_WINGMEN", { listedBone: false, once: true }],
    ]);

const typeOf = (ability: AbilityEffectSource): string =>
    ability.type.trim().toUpperCase();

const effectNameOf = (ability: AbilityEffectSource): string =>
    (ability.particleEffect ?? "").trim();

/**
 * How long the ability counts down before it destroys the unit, or null for one that does not: a
 * self-destruct with a time to count. Measured in the game: over that time the model's light turns
 * red and the ability's own clip runs to its end, and without one the self-destruct does nothing.
 */
export function countdownSeconds(ability: AbilityEffectSource): number | null {
    const seconds = ability.expirationSeconds ?? 0;

    return typeOf(ability) === SELF_DESTRUCT && seconds > 0 ? seconds : null;
}

/** The effect using the ability shows on the unit, or null where it shows none there. */
export function abilityEffect(
    ability: AbilityEffectSource,
): AbilityEffect | null {
    const type = typeOf(ability);
    const place = ON_THE_UNIT.get(type);
    const name = effectNameOf(ability);

    if (place === undefined || name === "") {
        return null;
    }

    if (type === SELF_DESTRUCT && countdownSeconds(ability) === null) {
        return null;
    }

    return {
        name,
        bones: place.listedBone ? listedBones(ability.ownerAttachmentBone) : [],
        once: place.once,
    };
}

/** Whether the ability names an effect that the game puts on its target, never on the unit. */
export function effectOnTarget(ability: AbilityEffectSource): boolean {
    return typeOf(ability) === CONCENTRATE_FIRE && effectNameOf(ability) !== "";
}

/** The bone names of a list as the file writes it: the names between its commas. */
export function listedBones(written: string | null | undefined): string[] {
    return (written ?? "")
        .split(",")
        .map((name) => name.trim())
        .filter((name) => name !== "");
}

/**
 * The bone one use of the effect is put on: an entry of its list by a roll from 0 up to 1, or null
 * for an effect on the unit itself. The roll comes in from the caller, so this stays a function of a
 * number and the panel is the only part that needs a random one.
 */
export function effectBone(effect: AbilityEffect, roll: number): string | null {
    if (effect.bones.length === 0) {
        return null;
    }

    return effect.bones[
        Math.min(
            effect.bones.length - 1,
            Math.floor(roll * effect.bones.length),
        )
    ];
}

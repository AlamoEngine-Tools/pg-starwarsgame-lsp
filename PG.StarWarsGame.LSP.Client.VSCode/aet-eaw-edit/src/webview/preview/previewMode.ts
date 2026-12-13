// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Which set of tools the dock is showing.
//
// Three LENSES on one subject, not three things you can open: Model is what the asset IS - geometry,
// materials, levels, colours - Animation is its clips, and Gameplay is what the game DOES to it,
// which is hardpoint destruction, death clones and the effects those drive.
//
// A particle FILE is not a lens. It has no meshes, no bones, no clips and no hardpoints, so every
// other lens would be empty; it gets a dock of its own instead, the way a graph editor is a
// different editor rather than a mode of the text one.
//
// The switch is SOFT. Changing lens never changes what is running or visible - an animation keeps
// playing while you hop into Model mode to hide a mesh - so each lens carries a one-line chip
// saying what the others are up to. Without that, a soft switch just hides state.

import * as l10n from "@vscode/l10n";
import type { RotaryMode } from "../shared/RotaryModeSwitch";

export type PreviewMode = "model" | "animation" | "gameplay";

/** What the subject has to work with, for the counts on the dial. */
export interface SubjectCounts {
    animations: number;
    hardpoints: number;
    particles: number;
    /** Weapon weapons, wherever declared - a fighter's guns are on the unit, not on a hardpoint. */
    weapons: number;
    abilities: number;
}

/** What the modes you are NOT in are currently doing. */
export interface ModeActivity {
    /** The clip playing, or null when nothing is. */
    playing: string | null;
    destroyed: number;
    particleSystems: number;
    /** Abilities switched on, which are holding their proxies visible. */
    abilities: number;
}

/**
 * The three positions, in a fixed order and at fixed angles.
 *
 * Fixed so a mode stays where the eye expects it whatever the subject carries, and Model at the top
 * because it is where most work starts.
 */
export function previewModes(counts: SubjectCounts): RotaryMode<PreviewMode>[] {
    return [
        // The dial meanings in Icon.tsx: thin, open glyphs, because a position is a 24px circle.
        {
            id: "animation",
            icon: "animationLens",
            label: l10n.t("Animation"),
            angle: 210,
            count: counts.animations,
        },
        { id: "model", icon: "modelLens", label: l10n.t("Model"), angle: 270 },
        {
            // Everything the lens can act on, not only the hardpoints. It counted hardpoints alone
            // until the lens grew weapons and abilities, which read 0 on a fighter that carries its
            // guns on the unit itself - a dial position claiming a subject has nothing to see.
            id: "gameplay",
            icon: "gameplayLens",
            label: l10n.t("Gameplay"),
            angle: 330,
            count: counts.hardpoints + counts.weapons + counts.abilities,
        },
    ];
}

/**
 * Where a subject opens.
 *
 * From what was opened rather than from what it turns out to contain: an `.ala` whose model has no
 * clips still opens in Animation mode, because the empty list is the answer to why nothing moves
 * and bouncing elsewhere would hide it.
 */
export function defaultMode(
    sceneKind: string,
    _counts: SubjectCounts,
): PreviewMode {
    return sceneKind === "Animation" ? "animation" : "model";
}

/**
 * The lens once a scene arrives: where the subject opens, or on a refresh the lens the reader is
 * in. A refresh is the subject already open - a saved edit, or the model of another map environment
 * (#294) - and it used to throw the reader back to where the subject opens.
 */
export function modeAfterScene(
    current: PreviewMode,
    sceneKind: string,
    counts: SubjectCounts,
    refresh: boolean,
): PreviewMode {
    return refresh ? current : defaultMode(sceneKind, counts);
}

/**
 * Whether this lens draws the gameplay ANNOTATIONS - firing cones and targeting marks.
 *
 * The soft switch above is about what is RUNNING: a clip keeps playing and an ability keeps holding
 * its proxies on while you hop into another lens, because stopping them would make the switch a
 * destructive act. An annotation is not running. It is a drawing over the model saying what the
 * game does with it, it belongs to the lens that can switch it off, and Model mode has no such
 * control - so cones latched on in Gameplay stayed on the hull with nothing to press. That is the
 * lens exception to disable-don't-hide: a control absent because you are looking through a
 * different lens is exactly what a lens is for.
 *
 * The pills were already gated this way; only the DRAWING was not, which is the whole of the fault.
 */
export function drawsAnnotations(mode: PreviewMode): boolean {
    return mode === "gameplay";
}

/** The Model lens's own state, which is what its Reset puts back. */
export interface ModelState {
    /** The ALT level on screen. 0 is where a model opens. */
    alt: number;
    /** Whether the LOD is the highest the model defines - the LAST one, since Alamo counts up. */
    lodIsHighest: boolean;
    hiddenEmitters: number;
    /** How many rows the reader has overridden by hand. */
    rowOverrides: number;
}

/**
 * Whether the MODEL has been moved off the state it opened in.
 *
 * Deliberately blind to what the Gameplay lens has done. A destroyed hardpoint and a hidden firing
 * arc are that lens's to undo, and folding them in here is what made the Model tree's Reset clear
 * `hiddenWeapons` - which revealed every firing arc on the hull, in a lens with no control to put
 * them away again.
 */
export function modelTouched(state: ModelState): boolean {
    return (
        state.alt !== 0 ||
        !state.lodIsHighest ||
        state.hiddenEmitters > 0 ||
        state.rowOverrides > 0
    );
}

/** One chip per other mode that has something running, in dial order. */
export function otherModeChips(
    mode: PreviewMode,
    activity: ModeActivity,
): { mode: PreviewMode; text: string }[] {
    const chips: { mode: PreviewMode; text: string }[] = [];

    if (mode !== "animation" && activity.playing !== null) {
        chips.push({
            mode: "animation",
            text: l10n.t("{0} playing", activity.playing),
        });
    }

    if (mode !== "gameplay" && activity.destroyed > 0) {
        chips.push({
            mode: "gameplay",
            text:
                activity.destroyed === 1
                    ? l10n.t("1 hardpoint destroyed")
                    : l10n.t("{0} hardpoints destroyed", activity.destroyed),
        });
    }

    // An active ability is holding proxies on. Without this the state is invisible from every other
    // lens, which is exactly what the chips exist to prevent.
    if (mode !== "gameplay" && activity.abilities > 0) {
        chips.push({
            mode: "gameplay",
            text:
                activity.abilities === 1
                    ? l10n.t("1 ability active")
                    : l10n.t("{0} abilities active", activity.abilities),
        });
    }

    return chips;
}

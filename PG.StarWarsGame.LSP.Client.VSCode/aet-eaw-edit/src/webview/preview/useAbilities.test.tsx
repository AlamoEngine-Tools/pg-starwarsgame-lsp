// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import "../shared/vscodeApiStandIn";

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import type { PreviewAbility, PreviewScene } from "../../protocol/modelPreview";
import { useSubjectView } from "./subjectView";
import { type Abilities, useAbilities } from "./useAbilities";
import { type PreviewViewport } from "./viewport";

/** What switching an ability asked of the rest of the preview, in the order it asked. */
type Asked =
    | ["cancel", string]
    | ["play", string, string, string | undefined, string | undefined, boolean]
    | ["run", readonly string[]]
    | ["clip", string | null]
    | ["endsAfter", string, number]
    | ["light", number]
    | ["calledOff", number]
    | ["dead"];

/** A viewport that notes what a countdown asks of it, and the end of the countdown to call. */
function countingViewport(
    asked: Asked[],
    clips: string[],
): { viewport: unknown; countedDown: () => void } {
    let counted: (() => void) | undefined;

    return {
        viewport: {
            rows: { releaseAbilityRows: () => undefined },
            animation: {
                animationNames: clips,
                endClipAfter: (name: string, seconds: number) => {
                    asked.push(["endsAfter", name, seconds]);
                },
                light: {
                    startSelfDestruct: (seconds: number, done: () => void) => {
                        asked.push(["light", seconds]);
                        counted = done;
                    },
                    callOffSelfDestruct: (seconds: number) => {
                        asked.push(["calledOff", seconds]);
                        counted = undefined;
                    },
                },
            },
        },
        countedDown: () => counted?.(),
    };
}

/**
 * What the abilities hold on the first render, through a component that only calls it, and what
 * they ask for when one is switched afterwards.
 */
function firstRender(
    abilities: PreviewAbility[] = [],
    clips: string[] = [],
): {
    abilities: Abilities;
    asked: Asked[];
    countedDown: () => void;
} {
    let seen: Abilities | undefined;
    const asked: Asked[] = [];
    const counting = countingViewport(asked, clips);
    const Probe = (): null => {
        const subject = useSubjectView();
        seen = useAbilities({
            scene:
                abilities.length === 0
                    ? null
                    : ({ abilities, particles: [] } as unknown as PreviewScene),
            setAnimation: (clip) => {
                asked.push(["clip", clip as string | null]);
            },
            subject,
            viewportRef: {
                current:
                    clips.length === 0
                        ? null
                        : (counting.viewport as PreviewViewport),
            },
            playSequence: (clips) => {
                asked.push(["run", clips]);
            },
            later: () => ({
                playEffect: (id, name, partId, bone, once) => {
                    asked.push(["play", id, name, partId, bone, once]);
                },
                cancelEffect: (id) => {
                    asked.push(["cancel", id]);
                },
                finishOff: () => {
                    asked.push(["dead"]);
                },
            }),
        });
        return null;
    };
    renderToStaticMarkup(<Probe />);
    assert.ok(seen);
    return { abilities: seen, asked, countedDown: counting.countedDown };
}

const ability = (
    over: Partial<PreviewAbility> & { type: string },
): PreviewAbility => ({
    proxyNames: [],
    modifiers: [],
    ...over,
});

describe("useAbilities", () => {
    it("has no abilities and none switched on without a scene", () => {
        const { abilities } = firstRender();

        assert.deepEqual(abilities.abilities, []);
        assert.equal(abilities.activeAbilities.size, 0);
        assert.equal(abilities.abilityProxyIds.size, 0);
    });

    it("starts a self-destruct's effect on its listed bone, and takes it away when it goes off", () => {
        const { abilities, asked } = firstRender([
            ability({
                type: "SELF_DESTRUCT",
                particleEffect: "Pulse_Cannon_Tank_Overheat",
                ownerAttachmentBone: "b_overheat_00",
                expirationSeconds: 2,
            }),
        ]);

        abilities.setAbilityActive("SELF_DESTRUCT", true);
        abilities.setAbilityActive("SELF_DESTRUCT", false);

        assert.deepEqual(asked, [
            ["cancel", "ability:SELF_DESTRUCT"],
            [
                "play",
                "ability:SELF_DESTRUCT",
                "Pulse_Cannon_Tank_Overheat",
                "hull",
                "b_overheat_00",
                false,
            ],
            ["cancel", "ability:SELF_DESTRUCT"],
        ]);
    });

    // Measured in the game: a self-destruct starts its own clip so far in that it ends with the
    // countdown, turns the model's light red over the countdown, and destroys the unit at its end.
    it("counts a self-destruct down: its clip timed to the countdown, its light, and the unit's death", () => {
        const { abilities, asked, countedDown } = firstRender(
            [
                ability({
                    type: "SELF_DESTRUCT",
                    expirationSeconds: 2,
                    countdownClip: "ev_tiecrawler_self_destruct_00.ala",
                }),
            ],
            ["Ev_tiecrawler_self_destruct_00"],
        );

        abilities.setAbilityActive("SELF_DESTRUCT", true);
        assert.deepEqual(asked, [
            ["endsAfter", "Ev_tiecrawler_self_destruct_00", 2],
            ["clip", "Ev_tiecrawler_self_destruct_00"],
            ["light", 2],
        ]);

        countedDown();
        assert.deepEqual(asked.slice(3), [["dead"]]);
    });

    // Measured in the game: when the countdown is over, the ability's spawned object is created
    // where the unit is, and the unit is killed after it. The object is a projectile that goes off
    // at once, with the particle the row carries.
    it("sets a self-destruct's blast off where the unit is when it has counted down, then destroys the unit", () => {
        const { abilities, asked, countedDown } = firstRender(
            [
                ability({
                    type: "SELF_DESTRUCT",
                    expirationSeconds: 2,
                    blastEffect: " Self_Destruct_Effect ",
                }),
            ],
            ["Idle"],
        );

        abilities.setAbilityActive("SELF_DESTRUCT", true);
        assert.deepEqual(asked, [["light", 2]]);

        countedDown();
        const [blast, dead, ...more] = asked.slice(1);

        assert.deepEqual(more, []);
        assert.deepEqual(dead, ["dead"]);
        // Once, on no part and no bone: where the unit stands.
        assert.deepEqual(
            [blast?.[0], ...(blast ?? []).slice(2)],
            ["play", "Self_Destruct_Effect", undefined, undefined, true],
        );
        assert.match(String(blast?.[1]), /^abilityblast:SELF_DESTRUCT:\d+$/);
    });

    // Measured in the game: switched off under way, the light flashes and goes back over what was
    // left, and nothing is destroyed.
    it("calls a self-destruct's light off when it is switched off under way", () => {
        const { abilities, asked, countedDown } = firstRender(
            [ability({ type: "SELF_DESTRUCT", expirationSeconds: 2 })],
            ["Idle"],
        );

        abilities.setAbilityActive("SELF_DESTRUCT", true);
        abilities.setAbilityActive("SELF_DESTRUCT", false);
        countedDown();

        assert.deepEqual(asked, [
            ["light", 2],
            ["calledOff", 2],
        ]);
    });

    it("starts a lure's effect on the unit itself, with no part and no bone", () => {
        const { abilities, asked } = firstRender([
            ability({ type: "LURE", particleEffect: "Lure_Ability_Particle" }),
        ]);

        abilities.setAbilityActive("LURE", true);

        assert.deepEqual(asked[1], [
            "play",
            "ability:LURE",
            "Lure_Ability_Particle",
            undefined,
            undefined,
            false,
        ]);
    });

    it("runs a troop deployment's clips when it is used, and ends the run when it is switched off", () => {
        // As the server names them: files. They are played by their stems.
        const clips = [
            "AT_Deploy_00.ala",
            "AT_Troopdrop_00.ala",
            "AT_Undeploy_00.ala",
        ];
        const { abilities, asked } = firstRender([
            ability({
                type: "DEPLOY_TROOPERS",
                ownerAttachmentBone: "B_Trooper_00, B_Trooper_01",
                sequenceClips: clips,
            }),
        ]);

        abilities.setAbilityActive("DEPLOY_TROOPERS", true);
        abilities.setAbilityActive("DEPLOY_TROOPERS", false);

        assert.deepEqual(asked, [
            ["run", ["AT_Deploy_00", "AT_Troopdrop_00", "AT_Undeploy_00"]],
            ["run", []],
        ]);
    });

    it("starts nothing on the unit for an ability whose effect goes on its target", () => {
        const { abilities, asked } = firstRender([
            ability({
                type: "CONCENTRATE_FIRE",
                particleEffect: "Home_One_Target_Particles",
            }),
        ]);

        abilities.setAbilityActive("CONCENTRATE_FIRE", true);

        assert.deepEqual(asked, []);
    });
});

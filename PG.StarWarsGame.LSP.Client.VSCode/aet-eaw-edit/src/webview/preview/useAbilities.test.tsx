// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import "../shared/vscodeApiStandIn";

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import type { PreviewAbility, PreviewScene } from "../../protocol/modelPreview";
import { useSubjectView } from "./subjectView";
import { type Abilities, useAbilities } from "./useAbilities";

/** What switching an ability asked of the rest of the preview, in the order it asked. */
type Asked =
    | ["cancel", string]
    | ["play", string, string, string | undefined, string | undefined, boolean]
    | ["run", readonly string[]];

/**
 * What the abilities hold on the first render, through a component that only calls it, and what
 * they ask for when one is switched afterwards.
 */
function firstRender(abilities: PreviewAbility[] = []): {
    abilities: Abilities;
    asked: Asked[];
} {
    let seen: Abilities | undefined;
    const asked: Asked[] = [];
    const Probe = (): null => {
        const subject = useSubjectView();
        seen = useAbilities({
            scene:
                abilities.length === 0
                    ? null
                    : ({ abilities, particles: [] } as unknown as PreviewScene),
            setAnimation: () => undefined,
            subject,
            viewportRef: { current: null },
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
            }),
        });
        return null;
    };
    renderToStaticMarkup(<Probe />);
    assert.ok(seen);
    return { abilities: seen, asked };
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

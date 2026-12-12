// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import type { AnimationTransport } from "../useAnimationTransport";
import type { PreviewAnimationSets } from "../../../protocol/modelPreview";
import { AnimationsSection } from "./AnimationsSection";

/** The library of a model with one clip, `Idle`, shown with `animation` as the current one. */
function library(animation: string | null): string {
    const player = {
        animations: ["ei_trooper_idle_00"],
        animation,
        playing: animation !== null,
        foldedFamilies: new Set<string>(),
        animationGroups: [
            {
                family: "idle",
                label: "Idle",
                actions: [
                    {
                        id: "idle",
                        label: "Idle",
                        loops: true,
                        takes: [{ name: "ei_trooper_idle_00", label: "00" }],
                    },
                ],
            },
        ],
        setAnimation: () => undefined,
        toggleFamily: () => undefined,
        playsOver: () => false,
        overlay: null,
        pressAction: () => undefined,
        pressTake: () => undefined,
    } as unknown as AnimationTransport;

    return renderToStaticMarkup(<AnimationsSection player={player} />);
}

/** The rest pose's entry: everything from the element that holds it to that element's end. */
function restPose(html: string): string {
    const card = html.match(
        /<div class="play-card[^"]*">(?:(?!<div class="play-card)[\s\S])*?Rest pose[\s\S]*?<\/div>/,
    )?.[0];
    assert.ok(card, `no rest pose card in ${html}`);

    return card;
}

describe("AnimationsSection, the rest pose (#294)", () => {
    it("is a card of the clips' shape: the stop in the play column, the name in the body", () => {
        const card = restPose(library("ei_trooper_idle_00"));

        assert.match(
            card,
            /<button type="button" class="play-card-button"[^>]*title="Stop - show the rest pose"/,
        );
        assert.match(
            card,
            /<span class="play-card-body"><span class="play-card-name">Rest pose<\/span><\/span>/,
        );
    });

    it("reads as the current one while no clip is", () => {
        assert.match(
            restPose(library(null)),
            /^<div class="play-card active">/,
        );
        assert.match(
            restPose(library("ei_trooper_idle_00")),
            /^<div class="play-card">/,
        );
    });
});

describe("AnimationsSection, the animation set (#164)", () => {
    const pilot: PreviewAnimationSets = {
        current: "RI_INFANTRY.ALO",
        own: { model: "RI_PILOT.ALO", clips: 0 },
        override: {
            model: "RI_INFANTRY.ALO",
            clips: 52,
            tag: "Land_Model_Anim_Override_Name",
        },
        chosen: false,
    };

    function section(
        sets: PreviewAnimationSets | null,
        animations: string[],
        open = false,
    ): string {
        const player = {
            animations,
            animation: null,
            playing: false,
            foldedFamilies: new Set<string>(),
            animationGroups: [],
            setAnimation: () => undefined,
            toggleFamily: () => undefined,
            pressAction: () => undefined,
            pressTake: () => undefined,
        } as unknown as AnimationTransport;

        return renderToStaticMarkup(
            <AnimationsSection
                player={player}
                sets={sets}
                setOpen={open}
                onToggleSet={() => undefined}
            />,
        );
    }

    it("names the set in the title, before the count, as a pill that opens its list", () => {
        const html = section(pilot, ["ri_infantry_idle_00"]);

        assert.match(
            html,
            /<span class="title-end"><button type="button" class="pill-select anim-set-pill" aria-haspopup="dialog" aria-expanded="false" title="Animation set - RI_INFANTRY"><span class="pill-value">RI_INFANTRY<\/span>.*?<\/button><span class="section-count">1<\/span><\/span>/,
        );
        // The game plays it through the object's override, which the pill marks.
        assert.match(html, /class="pill-flag declared"/);
    });

    it("marks a set picked in place of the game's, and shows its list is open", () => {
        const html = section(
            { ...pilot, current: "ei_trooper.alo", chosen: true },
            ["ei_trooper_idle_00"],
            true,
        );

        assert.match(
            html,
            /class="pill-select anim-set-pill chosen active" aria-haspopup="dialog" aria-expanded="true"/,
        );
        assert.match(html, /class="pill-flag chosen"/);
        assert.doesNotMatch(html, /class="pill-flag declared"/);
    });

    it("says no animation is named after the set when it has none", () => {
        const html = section(
            { ...pilot, current: "RI_PILOT.ALO", chosen: true },
            [],
        );

        assert.match(
            html,
            /<div class="field-note">No animations named after RI_PILOT<\/div>/,
        );
        // Still there to pick another from.
        assert.match(html, /anim-set-pill/);
    });

    it("has no pill for a scene that names no sets", () => {
        assert.doesNotMatch(section(null, []), /anim-set-pill/);
    });
});

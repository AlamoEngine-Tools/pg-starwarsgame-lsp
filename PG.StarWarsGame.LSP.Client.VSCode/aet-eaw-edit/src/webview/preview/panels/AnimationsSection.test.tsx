// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import type { AnimationTransport } from "../useAnimationTransport";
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

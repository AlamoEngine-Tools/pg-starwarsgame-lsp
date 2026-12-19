// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import "../../shared/vscodeApiStandIn";

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import { EffectsSection, type EffectsSectionProps } from "./EffectsSection";

/** The effects section as rendered. */
function effects(over: Partial<EffectsSectionProps> = {}): string {
    const props: EffectsSectionProps = {
        anyShaderSource: true,
        bloom: true,
        bloomReady: true,
        folded: new Set(),
        heatDebug: false,
        heatOn: true,
        scene: null,
        setBloom: () => undefined,
        setHeatDebug: () => undefined,
        setHeatOn: () => undefined,
        setTranslatedOn: () => undefined,
        toggleSection: () => undefined,
        translatedCount: { translated: 0, total: 0 },
        translatedOn: true,
        ...over,
    };
    return renderToStaticMarkup(<EffectsSection {...props} />);
}

/** The bloom checkbox's label, as rendered: the bloom asked for, its values in hand or not. */
function bloomLabel(bloom: boolean, bloomReady: boolean): string {
    const html = effects({ anyShaderSource: bloomReady, bloom, bloomReady });
    const label = /<label[^>]*>(?:(?!<\/label>)[\s\S])*Bloom<\/label>/.exec(
        html.slice(html.lastIndexOf("Debug")),
    );
    assert.ok(label, html);
    return label[0];
}

// #418: what the bloom draws with comes from the reader's own copy of the game's effect, so without
// the shader sources there is none to draw.
describe("EffectsSection, the bloom", () => {
    it("is disabled and off with the reason while the effect is not there", () => {
        const label = bloomLabel(true, false);

        assert.match(label, /disabled=""/);
        assert.doesNotMatch(label, /checked=""/);
        assert.match(label, /title="Bloom - No shader sources"/);
    });

    it("follows the setting once the effect is there", () => {
        assert.match(bloomLabel(true, true), /checked=""/);
        assert.doesNotMatch(bloomLabel(true, true), /disabled=""/);
        assert.doesNotMatch(bloomLabel(false, true), /checked=""/);
    });
});

// A control disabled says why.
describe("EffectsSection, the heat debug view", () => {
    it("is disabled with its reason while the frame is not bent", () => {
        const label = /<label[^>]*>(?:(?!<\/label>)[\s\S])*Debug<\/label>/.exec(
            effects({ heatOn: false }),
        );
        assert.ok(label);
        assert.match(label[0], /disabled=""/);
        assert.match(label[0], /title="Debug - Bend the frame is off"/);
    });
});

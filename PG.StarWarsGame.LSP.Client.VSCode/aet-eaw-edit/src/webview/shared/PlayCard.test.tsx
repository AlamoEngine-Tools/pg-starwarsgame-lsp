// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import { PlayCard } from "./PlayCard";

function card(active: boolean, pressed: boolean, detail?: string): string {
    return renderToStaticMarkup(
        <PlayCard
            name="Example_Blast_01.wav"
            title="Play Example_Blast_01.wav"
            icon={pressed ? "pause" : "play"}
            active={active}
            pressed={pressed}
            onPress={() => undefined}
        >
            {detail && <span className="play-card-detail">{detail}</span>}
        </PlayCard>,
    );
}

describe("PlayCard (#499)", () => {
    it("puts its play button in the left column, named after the card", () => {
        assert.match(
            card(false, false),
            /^<div class="play-card"><button type="button" class="play-card-button" aria-pressed="false" aria-label="Example_Blast_01.wav" title="Play Example_Blast_01.wav">/,
        );
    });

    it("reads as the current one when active, and as running while pressed", () => {
        const html = card(true, true);
        assert.match(html, /^<div class="play-card active">/);
        assert.match(html, /aria-pressed="true"/);
        assert.match(html, /player-pause/);
    });

    it("makes its body a button of its own when it selects, apart from the play button", () => {
        const html = renderToStaticMarkup(
            <PlayCard
                name="Example_Blast_01.wav"
                title="Play Example_Blast_01.wav"
                selectTitle="Go to Example_Blast_01.wav"
                icon="play"
                active={false}
                pressed={false}
                onPress={() => undefined}
                onSelect={() => undefined}
            />,
        );
        assert.match(
            html,
            /<button type="button" class="play-card-body" title="Go to Example_Blast_01\.wav"><span class="play-card-name">Example_Blast_01\.wav<\/span><\/button>/,
        );
        assert.equal(html.match(/<button /g)?.length, 2);
    });

    it("holds the name on its first row and what the host gives it below", () => {
        assert.match(
            card(false, false, "WAV - 22,050 Hz - Mono - 1.82 s"),
            /<span class="play-card-body"><span class="play-card-name">Example_Blast_01\.wav<\/span><span class="play-card-detail">WAV - 22,050 Hz - Mono - 1\.82 s<\/span><\/span>/,
        );
    });
});

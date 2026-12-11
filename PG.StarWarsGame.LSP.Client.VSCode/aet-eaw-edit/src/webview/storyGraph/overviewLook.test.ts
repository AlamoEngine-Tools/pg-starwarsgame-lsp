// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { StoryGraphNodeDto } from "../../protocol";
import { K_DETAIL, K_LABEL } from "./editor/constants";
import { blockLook, overviewLevel } from "./overviewLook";
import { JUNCTION_TOKEN, LIFECYCLE_TOKENS, stepToken } from "./palette";

const event = (
    partial: Partial<StoryGraphNodeDto> = {},
): StoryGraphNodeDto => ({
    id: "t#e",
    kind: "Event",
    label: "E",
    reachable: true,
    ...partial,
});

describe("stepToken", () => {
    it("names the colour family a type belongs to, as a token the canvas can resolve", () => {
        assert.equal(
            stepToken("trigger", "STORY_FLAG"),
            "--colour-data-orange",
        );
        assert.equal(
            stepToken("trigger", "STORY_ELAPSED"),
            "--colour-data-yellow",
        );
        assert.equal(stepToken("reward", "SPEECH"), "--colour-data-purple");
        assert.equal(stepToken("reward", "CREDITS"), "--colour-data-green");
        assert.equal(stepToken("trigger", null), "--colour-data-blue");
        assert.equal(stepToken("blank", null), "--colour-data-neutral");
    });
});

describe("overviewLevel", () => {
    it("is a plate between the label and detail zooms and a block below them", () => {
        assert.equal(overviewLevel(K_DETAIL - 0.01), "plate");
        assert.equal(overviewLevel(K_LABEL), "plate");
        assert.equal(overviewLevel(K_LABEL - 0.01), "block");
    });
});

describe("blockLook", () => {
    it("fills an event's block in its trigger's colour and draws its reward as a line", () => {
        assert.deepEqual(
            blockLook(
                event({ eventType: "STORY_FLAG", rewardType: "SPEECH" }),
                false,
            ),
            { fill: "--colour-data-orange", line: "--colour-data-purple" },
        );
    });

    it("draws no line for an event without a reward", () => {
        assert.equal(
            blockLook(event({ eventType: "STORY_FLAG" }), false).line,
            null,
        );
    });

    it("fills the block in the event's lifecycle colour while a simulation runs", () => {
        assert.equal(
            blockLook(
                event({ eventType: "STORY_FLAG", lifecycle: "Fired" }),
                true,
            ).fill,
            LIFECYCLE_TOKENS.Fired,
        );
    });

    it("keeps a junction's colour and draws no line", () => {
        assert.deepEqual(blockLook(event({ kind: "AndJunction" }), false), {
            fill: JUNCTION_TOKEN,
            line: null,
        });
    });
});

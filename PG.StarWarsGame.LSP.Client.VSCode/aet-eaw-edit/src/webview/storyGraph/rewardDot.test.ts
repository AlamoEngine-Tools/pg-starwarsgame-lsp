// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type {
    StoryGraphEdgeDto,
    StoryGraphNodeDto,
    StoryParamSchemaDto,
} from "../../protocol";
import {
    isRewardEdge,
    rewardCanLink,
    rewardDot,
    rewardLinkedIds,
} from "./rewardDot";

const slot = (
    position: number,
    referenceType?: string,
): StoryParamSchemaDto => ({
    position,
    valueType: "String",
    optional: false,
    referenceType,
});

function event(partial: Partial<StoryGraphNodeDto>): StoryGraphNodeDto {
    return {
        id: "t#e",
        kind: "Event",
        label: "E",
        ...partial,
    } as StoryGraphNodeDto;
}

const edge = (
    kind: string,
    label: string | null = null,
    fromId = "t#e",
    toId = "t#f",
): StoryGraphEdgeDto => ({ fromId, toId, kind, label });

describe("rewardCanLink", () => {
    it("is true for a reward with a parameter the graph draws an edge for", () => {
        for (const ref of [
            "StoryEventName",
            "StoryBranch",
            "StoryFlag",
            "StoryPlotFile",
        ]) {
            assert.equal(
                rewardCanLink("ANY", [slot(0), slot(1, ref)]),
                true,
                ref,
            );
        }
    });

    it("is false for a reward whose parameters reference nothing the graph draws", () => {
        assert.equal(rewardCanLink("CREDITS", [slot(0)]), false);
        assert.equal(
            rewardCanLink("SET_TECH_LEVEL", [slot(0, "Faction")]),
            false,
        );
    });

    /** The engine links these to the listeners that wait for them, whatever the schema says. */
    it("is true for a speech, a movie and the tutorial dialog, in any case", () => {
        for (const type of [
            "SPEECH",
            "multimedia",
            "Start_Movie",
            "TUTORIAL_DIALOG",
        ]) {
            assert.equal(rewardCanLink(type, []), true, type);
        }
    });

    it("is false without a reward type", () => {
        assert.equal(rewardCanLink(null, [slot(0, "StoryFlag")]), false);
    });
});

describe("isRewardEdge", () => {
    const typed = event({
        eventType: "STORY_FLAG",
        rewardType: "TRIGGER_EVENT",
    });

    it("takes a control or battle edge the reward made, by the type the edge names", () => {
        assert.equal(
            isRewardEdge(edge("Control", "trigger_event"), typed),
            true,
        );
        assert.equal(
            isRewardEdge(
                edge("Tactical", "LINK_TACTICAL"),
                event({ rewardType: "LINK_TACTICAL" }),
            ),
            true,
        );
    });

    it("leaves an edge the trigger made on the band", () => {
        assert.equal(isRewardEdge(edge("Control", "STORY_FLAG"), typed), false);
    });

    it("takes every flag write and engine link an event makes", () => {
        assert.equal(isRewardEdge(edge("Flag", "Ready"), typed), true);
        assert.equal(isRewardEdge(edge("Implicit", "speech"), typed), true);
    });

    it("leaves a requirement and a Lua link on the band", () => {
        assert.equal(isRewardEdge(edge("Prereq"), typed), false);
        assert.equal(
            isRewardEdge(edge("LuaLink", "Story_Event_Trigger"), typed),
            false,
        );
    });

    it("is false for an edge out of anything but an event with a reward", () => {
        const stub = {
            id: "b",
            kind: "TacticalPlot",
            label: "B",
        } as StoryGraphNodeDto;
        assert.equal(isRewardEdge(edge("Flag", "Ready", "b"), stub), false);
        assert.equal(isRewardEdge(edge("Flag", "Ready"), event({})), false);
        assert.equal(isRewardEdge(edge("Flag", "Ready"), undefined), false);
    });
});

describe("rewardLinkedIds", () => {
    it("names the events a reward edge leaves", () => {
        const nodes = new Map<string, StoryGraphNodeDto>([
            ["a", event({ id: "a", rewardType: "SET_FLAG" })],
            ["b", event({ id: "b", rewardType: "SET_FLAG" })],
            ["c", event({ id: "c" })],
        ]);
        const linked = rewardLinkedIds(
            [edge("Flag", "Ready", "a", "c"), edge("Prereq", null, "b", "c")],
            (id) => nodes.get(id),
        );
        assert.deepEqual([...linked], ["a"]);
    });
});

describe("rewardDot", () => {
    const flagParams = [slot(0, "StoryFlag"), slot(1)];

    it("is filled while a reward edge leaves it", () => {
        assert.equal(
            rewardDot(event({ rewardType: "SET_FLAG" }), flagParams, true),
            "linked",
        );
    });

    it("is hollow when the reward could link and nothing is at the other end", () => {
        assert.equal(
            rewardDot(event({ rewardType: "SET_FLAG" }), flagParams, false),
            "hollow",
        );
    });

    it("is absent for a reward that links nothing, and for an event without a reward", () => {
        assert.equal(
            rewardDot(event({ rewardType: "CREDITS" }), [slot(0)], false),
            "none",
        );
        assert.equal(rewardDot(event({}), flagParams, false), "none");
    });
});

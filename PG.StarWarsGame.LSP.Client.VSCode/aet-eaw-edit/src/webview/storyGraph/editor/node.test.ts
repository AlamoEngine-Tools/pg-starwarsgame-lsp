// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { StoryGraphNodeDto, StoryParamSchemaDto } from "../../../protocol";
import type { Session } from "./handle";
import {
    edgeEnds,
    estimateEventNodeHeight,
    EVENT_BAND_H,
    EVENT_BODY_PAD,
    EVENT_BORDER,
    EVENT_ROW_H,
    EVENT_STRIP_H,
    rewardDotY,
    StoryConnection,
    StoryNode,
} from "./node";

const slot = (position: number): StoryParamSchemaDto => ({
    position,
    valueType: "String",
    optional: false,
});

/** Just what the height reads from a session: the folds and the param schemas. */
function session(collapsed: string[] = []): Session {
    return {
        isSectionCollapsed: (_id: string, section: string) =>
            collapsed.includes(section),
        eventTypeParams: new Map([["STORY_ELAPSED", [slot(0)]]]),
        rewardTypeParams: new Map([["SET_FLAG", [slot(0), slot(1)]]]),
    } as unknown as Session;
}

function event(partial: Partial<StoryGraphNodeDto>): StoryGraphNodeDto {
    return {
        id: "t#e",
        kind: "Event",
        label: "E",
        ...partial,
    } as StoryGraphNodeDto;
}

describe("estimateEventNodeHeight", () => {
    it("is the band, the trigger's head and rows, the reward strip and rows, then General", () => {
        const typed = event({
            eventType: "STORY_ELAPSED",
            rewardType: "SET_FLAG",
        });
        assert.equal(
            estimateEventNodeHeight(session(), typed),
            EVENT_BAND_H +
                EVENT_ROW_H * (1 + 1) +
                EVENT_STRIP_H +
                EVENT_ROW_H * 2 +
                EVENT_ROW_H * (1 + 3) +
                EVENT_BODY_PAD,
        );
    });

    it("keeps the heads and the strip of folded sections", () => {
        const typed = event({
            eventType: "STORY_ELAPSED",
            rewardType: "SET_FLAG",
        });
        assert.equal(
            estimateEventNodeHeight(
                session(["general", "trigger", "reward"]),
                typed,
            ),
            EVENT_BAND_H +
                EVENT_ROW_H +
                EVENT_STRIP_H +
                EVENT_ROW_H +
                EVENT_BODY_PAD,
        );
    });

    /** The band takes a dropped trigger type, so an untyped event has no Trigger head yet. */
    it("draws an untyped event as the band, the empty strip and General", () => {
        assert.equal(
            estimateEventNodeHeight(session(), event({})),
            EVENT_BAND_H +
                EVENT_STRIP_H +
                EVENT_ROW_H * (1 + 3) +
                EVENT_BODY_PAD,
        );
    });
});

describe("rewardDotY", () => {
    const typed = event({ eventType: "STORY_ELAPSED", rewardType: "SET_FLAG" });

    it("is the middle of the reward strip, under the band and the Trigger section", () => {
        assert.equal(
            rewardDotY(session(), typed),
            EVENT_BAND_H + EVENT_ROW_H * (1 + 1) + EVENT_STRIP_H / 2,
        );
    });

    it("moves up with a folded Trigger section", () => {
        assert.equal(
            rewardDotY(session(["trigger"]), typed),
            EVENT_BAND_H + EVENT_ROW_H + EVENT_STRIP_H / 2,
        );
    });
});

describe("StoryNode sockets", () => {
    it("gives an event its band's in and out and the reward strip's dot", () => {
        const node = new StoryNode(session(), event({}), false, false);
        assert.deepEqual(Object.keys(node.inputs), ["in"]);
        assert.deepEqual(Object.keys(node.outputs).sort(), ["out", "reward"]);
    });

    it("gives a junction no reward dot", () => {
        const junction = new StoryNode(
            session(),
            { id: "j", kind: "AndJunction", label: "AND" } as StoryGraphNodeDto,
            true,
            true,
        );
        assert.deepEqual(Object.keys(junction.outputs), ["out"]);
    });

    it("leaves a reward edge from the reward dot and every other edge from the band", () => {
        const a = new StoryNode(session(), event({ id: "a" }), false, false);
        const b = new StoryNode(session(), event({ id: "b" }), false, false);
        assert.equal(new StoryConnection(a, b, "Prereq").sourceOutput, "out");
        assert.equal(
            new StoryConnection(a, b, "Flag", null, "reward").sourceOutput,
            "reward",
        );
    });
});

describe("edgeEnds", () => {
    const box = (dto: StoryGraphNodeDto, x: number, y: number) => ({
        dto,
        x,
        y,
        w: 280,
        h: 300,
    });
    const writer = box(
        event({ id: "a", eventType: "STORY_ELAPSED", rewardType: "SET_FLAG" }),
        0,
        100,
    );
    const reader = box(event({ id: "b" }), 500, 40);

    it("runs a requirement from the band's out to the band's in", () => {
        const ends = edgeEnds(
            session(),
            { fromId: "a", toId: "b", kind: "Prereq" },
            writer,
            reader,
        );
        assert.deepEqual(ends, {
            x1: 280 + 12,
            y1: 100 + EVENT_BORDER + EVENT_BAND_H / 2,
            x2: 500 - 12,
            y2: 40 + EVENT_BORDER + EVENT_BAND_H / 2,
        });
    });

    it("runs a reward edge from the reward dot", () => {
        const ends = edgeEnds(
            session(),
            { fromId: "a", toId: "b", kind: "Flag", label: "Ready" },
            writer,
            reader,
        );
        assert.equal(
            ends.y1,
            100 + EVENT_BORDER + rewardDotY(session(), writer.dto),
        );
    });

    it("meets anything but an event at its middle", () => {
        const junction = box(
            { id: "j", kind: "AndJunction", label: "AND" } as StoryGraphNodeDto,
            400,
            0,
        );
        const ends = edgeEnds(
            session(),
            { fromId: "a", toId: "j", kind: "Prereq" },
            writer,
            { ...junction, w: 48, h: 48 },
        );
        assert.equal(ends.y2, 24);
    });
});

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { StoryGraphNodeDto, StoryParamSchemaDto } from "../../protocol";
import {
    type ReachSchemas,
    reachOf,
    rewardNewTargets,
    rewardReachSummary,
} from "./rewardReach";

const slot = (
    position: number,
    referenceType?: string,
): StoryParamSchemaDto => ({
    position,
    valueType: "String",
    optional: false,
    referenceType,
});

const REWARDS: Record<string, StoryParamSchemaDto[]> = {
    DISABLE_STORY_EVENT: [slot(0, "StoryEventName"), slot(1), slot(2)],
    TRIGGER_EVENT: [slot(0, "StoryEventName")],
    SET_FLAG: [slot(0, "StoryFlag"), slot(1)],
    ENABLE_BRANCH: [slot(0, "StoryBranch")],
    LINK_TACTICAL: [slot(0, "StoryPlotFile")],
    MIXED: [slot(0, "StoryPlotFile"), slot(1, "StoryEventName")],
    SPEECH: [slot(0)],
    MULTIMEDIA: [0, 1, 2, 3, 4, 5, 6, 7].map((p) => slot(p)),
    START_MOVIE: [slot(0)],
    TUTORIAL_DIALOG: [slot(0)],
};

const EVENTS: Record<string, StoryParamSchemaDto[]> = {
    A_FLAG_READER: [slot(0, "StoryFlag")],
    STORY_FLAG: [slot(0, "StoryFlag"), slot(1)],
    STORY_ELAPSED: [slot(0)],
    STORY_SPEECH_DONE: [slot(0)],
    STORY_MOVIE_DONE: [slot(0)],
};

const schemas: ReachSchemas = {
    reward: (type) => REWARDS[type] ?? [],
    event: (type) => EVENTS[type] ?? [],
    eventTypes: () => Object.keys(EVENTS),
};

function event(
    label: string,
    partial: Partial<StoryGraphNodeDto> = {},
): StoryGraphNodeDto {
    const threadUri = partial.threadUri ?? "file:///a.xml";
    return {
        id: `${threadUri}#${label.toLowerCase()}`,
        kind: "Event",
        label,
        threadUri,
        reachable: true,
        ...partial,
    };
}

const reward = (
    rewardType: string,
    params: { position: number; value: string }[] = [],
    partial: Partial<StoryGraphNodeDto> = {},
): StoryGraphNodeDto =>
    event("Source", { rewardType, rewardParams: params, ...partial });

const battle = (file: string): StoryGraphNodeDto => ({
    id: `tactical#${file.toLowerCase()}`,
    kind: "TacticalPlot",
    label: file,
    reachable: true,
});

const other = { threadUri: "file:///b.xml" };

describe("reachOf, an event-name reward", () => {
    it("reaches an event in its own plot file and writes its name", () => {
        assert.deepEqual(
            reachOf(reward("DISABLE_STORY_EVENT"), event("Target"), schemas),
            { ok: true, position: 0, value: "Target" },
        );
    });

    it("does not reach an event in another plot file", () => {
        assert.deepEqual(
            reachOf(
                reward("DISABLE_STORY_EVENT"),
                event("Target", other),
                schemas,
            ),
            { ok: false, refusal: "otherPlotFile" },
        );
    });

    it("reaches every plot file for TRIGGER_EVENT", () => {
        assert.equal(
            reachOf(reward("TRIGGER_EVENT"), event("Target", other), schemas)
                .ok,
            true,
        );
    });

    it("reaches every plot file for DISABLE_STORY_EVENT whose third parameter is not zero", () => {
        const source = reward("DISABLE_STORY_EVENT", [
            { position: 2, value: "1" },
        ]);
        assert.equal(reachOf(source, event("Target", other), schemas).ok, true);
        const zero = reward("DISABLE_STORY_EVENT", [
            { position: 2, value: "0" },
        ]);
        assert.equal(reachOf(zero, event("Target", other), schemas).ok, false);
    });

    it("does not reach a battle", () => {
        assert.deepEqual(
            reachOf(reward("TRIGGER_EVENT"), battle("Plot.xml"), schemas),
            { ok: false, refusal: "notAnEvent" },
        );
    });
});

describe("reachOf, a branch reward", () => {
    it("writes the branch of an event in its own plot file", () => {
        assert.deepEqual(
            reachOf(
                reward("ENABLE_BRANCH"),
                event("Target", { branch: "Act_2" }),
                schemas,
            ),
            { ok: true, position: 0, value: "Act_2" },
        );
    });

    it("does not reach an event without a branch", () => {
        assert.deepEqual(
            reachOf(reward("ENABLE_BRANCH"), event("Target"), schemas),
            { ok: false, refusal: "noBranch" },
        );
    });

    it("does not reach a branch in another plot file", () => {
        assert.deepEqual(
            reachOf(
                reward("ENABLE_BRANCH"),
                event("Target", { branch: "Act_2", ...other }),
                schemas,
            ),
            { ok: false, refusal: "otherPlotFile" },
        );
    });
});

describe("reachOf, a flag reward", () => {
    const reader = (flags: string, partial: Partial<StoryGraphNodeDto> = {}) =>
        event("Reader", {
            eventType: "STORY_FLAG",
            eventParams: [{ position: 0, value: flags }],
            ...partial,
        });

    it("writes the first flag a reader reads, in any plot file", () => {
        assert.deepEqual(
            reachOf(reward("SET_FLAG"), reader("READY, OTHER", other), schemas),
            { ok: true, position: 0, value: "READY" },
        );
    });

    it("does not reach an event that reads no flag", () => {
        assert.deepEqual(
            reachOf(
                reward("SET_FLAG"),
                event("Target", { eventType: "STORY_ELAPSED" }),
                schemas,
            ),
            { ok: false, refusal: "readsNoFlag" },
        );
    });

    it("does not reach itself", () => {
        const self = reward("SET_FLAG", [], {
            eventType: "STORY_FLAG",
            eventParams: [{ position: 0, value: "READY" }],
        });
        assert.deepEqual(reachOf(self, self, schemas), {
            ok: false,
            refusal: "self",
        });
    });
});

describe("reachOf, a plot-file reward", () => {
    it("writes the plot file of a battle", () => {
        assert.deepEqual(
            reachOf(reward("LINK_TACTICAL"), battle("Plot_Hoth.xml"), schemas),
            { ok: true, position: 0, value: "Plot_Hoth.xml" },
        );
    });

    it("does not reach an event", () => {
        assert.deepEqual(
            reachOf(reward("LINK_TACTICAL"), event("Target"), schemas),
            { ok: false, refusal: "notABattle" },
        );
    });

    it("takes the first parameter that accepts the target", () => {
        assert.deepEqual(reachOf(reward("MIXED"), event("Target"), schemas), {
            ok: true,
            position: 1,
            value: "Target",
        });
        assert.deepEqual(
            reachOf(reward("MIXED"), event("Target", other), schemas),
            {
                ok: false,
                refusal: "notABattle",
            },
        );
    });
});

describe("reachOf, a reward someone listens for", () => {
    const listener = (eventType: string, names: string) =>
        event("Listener", {
            eventType,
            eventParams: [{ position: 0, value: names }],
            ...other,
        });

    it("writes the speech a listener waits for", () => {
        assert.deepEqual(
            reachOf(
                reward("SPEECH"),
                listener("STORY_SPEECH_DONE", "Speech_A Speech_B"),
                schemas,
            ),
            { ok: true, position: 0, value: "Speech_A" },
        );
        assert.deepEqual(
            reachOf(
                reward("MULTIMEDIA"),
                listener("STORY_SPEECH_DONE", "Speech_A"),
                schemas,
            ),
            { ok: true, position: 7, value: "Speech_A" },
        );
        assert.deepEqual(
            reachOf(
                reward("START_MOVIE"),
                listener("STORY_MOVIE_DONE", "Intro"),
                schemas,
            ),
            { ok: true, position: 0, value: "Intro" },
        );
    });

    it("does not reach an event that waits for something else", () => {
        assert.deepEqual(
            reachOf(
                reward("SPEECH"),
                listener("STORY_MOVIE_DONE", "Intro"),
                schemas,
            ),
            { ok: false, refusal: "notAListener" },
        );
    });

    it("reaches nothing for the tutorial dialog, which the game links", () => {
        assert.deepEqual(
            reachOf(
                reward("TUTORIAL_DIALOG"),
                listener("STORY_GENERIC", "Continue_Tutorial"),
                schemas,
            ),
            { ok: false, refusal: "linkedByTheGame" },
        );
    });
});

describe("rewardReachSummary", () => {
    it("lists the events and battles in reach and counts the rest by refusal", () => {
        const source = reward("DISABLE_STORY_EVENT");
        const junction: StoryGraphNodeDto = {
            id: "and#1",
            kind: "AndJunction",
            label: "",
            reachable: true,
        };
        const summary = rewardReachSummary(
            source,
            [
                source,
                event("Near"),
                event("Far", other),
                event("Farther", other),
                battle("Plot.xml"),
                junction,
            ],
            schemas,
        );
        assert.deepEqual(
            summary.reachable.map((r) => [r.node.label, r.position, r.value]),
            [["Near", 0, "Near"]],
        );
        assert.equal(summary.outOfReach, 3);
        assert.deepEqual(summary.refusals, ["otherPlotFile", "notAnEvent"]);
    });
});

describe("rewardNewTargets", () => {
    const none = (): boolean => false;

    it("offers an event that reads the flag the reward sets, by the schema's flag trigger", () => {
        assert.deepEqual(
            rewardNewTargets(
                reward("SET_FLAG", [{ position: 0, value: "READY" }]),
                schemas,
                none,
            ),
            [
                {
                    kind: "flagReader",
                    position: 0,
                    flag: "READY",
                    eventType: "STORY_FLAG",
                },
            ],
        );
    });

    it("offers the flag reader without a flag while the reward sets none", () => {
        const [target] = rewardNewTargets(reward("SET_FLAG"), schemas, none);
        assert.equal(target.kind, "flagReader");
        assert.equal(target.kind === "flagReader" && target.flag, null);
    });

    it("offers an untyped event named in the parameter, or a fresh name when that is taken", () => {
        assert.deepEqual(
            rewardNewTargets(
                reward("TRIGGER_EVENT", [{ position: 0, value: "Ambush" }]),
                schemas,
                none,
            ),
            [{ kind: "namedEvent", position: 0, name: "Ambush" }],
        );
        const taken = (name: string): boolean =>
            ["ambush", "new_event"].includes(name.toLowerCase());
        assert.deepEqual(
            rewardNewTargets(
                reward("TRIGGER_EVENT", [{ position: 0, value: "Ambush" }]),
                schemas,
                taken,
            ),
            [{ kind: "namedEvent", position: 0, name: "New_Event_2" }],
        );
    });

    it("offers a new battle for a plot-file reward and nothing for a branch", () => {
        assert.deepEqual(
            rewardNewTargets(reward("LINK_TACTICAL"), schemas, none),
            [{ kind: "battle", position: 0 }],
        );
        assert.deepEqual(
            rewardNewTargets(reward("ENABLE_BRANCH"), schemas, none),
            [],
        );
    });
});

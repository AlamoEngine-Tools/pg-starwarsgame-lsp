// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What a wire drawn from a reward's dot can land on, and what it writes there.
//
// The rules are the ones the server applies when it draws a reward's edges (StoryGraphBuilder): an
// event name reaches the events of the reward's own plot file, or every plot file for TRIGGER_EVENT
// and for DISABLE_STORY_EVENT with a third parameter that is not zero; a branch names a branch of
// the reward's own plot file; a flag reaches the events that read it, campaign-wide; a plot file
// names a battle; a speech or a movie reaches the events that wait for it to end, campaign-wide.
// The tutorial dialog links to its listeners by the game alone, so a wire from it writes nothing.

import type { StoryGraphNodeDto, StoryParamSchemaDto } from "../../protocol";
import { freshName, NEW_EVENT_NAME } from "./eventNames";

/** Why a target cannot take the reward. */
export type ReachRefusal =
    | "otherPlotFile"
    | "noBranch"
    | "readsNoFlag"
    | "notABattle"
    | "notAnEvent"
    | "notAListener"
    | "linkedByTheGame"
    | "self";

/** The parameter schemas the rules read. */
export interface ReachSchemas {
    reward(type: string): readonly StoryParamSchemaDto[];
    event(type: string): readonly StoryParamSchemaDto[];
    eventTypes(): Iterable<string>;
}

/** In reach: the reward parameter to write and the value; out of reach: why. */
export type Reach =
    | { ok: true; position: number; value: string }
    | { ok: false; refusal: ReachRefusal };

type SlotRule = "event" | "branch" | "flag" | "plotFile" | "speech" | "movie";

interface RewardSlot {
    position: number;
    rule: SlotRule;
}

const RULE_OF_REFERENCE: Readonly<Record<string, SlotRule>> = {
    StoryEventName: "event",
    StoryBranch: "branch",
    StoryFlag: "flag",
    StoryPlotFile: "plotFile",
};

/** The listened rewards: what their listeners wait for and which parameter names it. */
const LISTENED_SLOTS: Readonly<Record<string, RewardSlot>> = {
    SPEECH: { position: 0, rule: "speech" },
    MULTIMEDIA: { position: 7, rule: "speech" },
    START_MOVIE: { position: 0, rule: "movie" },
};

const LISTENER_TYPE: Readonly<Record<string, string>> = {
    speech: "STORY_SPEECH_DONE",
    movie: "STORY_MOVIE_DONE",
};

/**
 * The reference types of a reward parameter the server draws an edge for - the ones a wire can
 * write. The reward's dot is shown by the same table (see rewardDot), so a reward never shows a dot
 * no wire can leave.
 */
export const REWARD_EDGE_REFERENCE_TYPES: ReadonlySet<string> = new Set(
    Object.keys(RULE_OF_REFERENCE),
);

/**
 * Rewards that start something a listener waits for: the server links them to those listeners.
 * The tutorial dialog is among them and has no parameter a wire could write - the game links it.
 */
export const LISTENED_REWARDS: ReadonlySet<string> = new Set([
    ...Object.keys(LISTENED_SLOTS),
    "TUTORIAL_DIALOG",
]);

/** The list separators the server splits a flag list and a listener's names on. */
const tokens = (raw: string | null | undefined): string[] =>
    (raw ?? "").split(/[\s,]+/).filter((t) => t.length > 0);

const paramValue = (
    params: StoryGraphNodeDto["rewardParams"],
    position: number,
): string =>
    (params ?? []).find((p) => p.position === position)?.value.trim() ?? "";

/** atoi: the leading integer of the text, or 0. */
function leadingInt(text: string): number {
    const match = /^[+-]?\d+/.exec(text);
    return match ? Number.parseInt(match[0], 10) : 0;
}

function slotsOf(
    source: StoryGraphNodeDto,
    schemas: ReachSchemas,
): RewardSlot[] {
    const type = source.rewardType ?? "";
    const slots: RewardSlot[] = [];
    const listened = LISTENED_SLOTS[type.toUpperCase()];
    if (listened) {
        slots.push(listened);
    }
    for (const param of schemas.reward(type)) {
        const rule = RULE_OF_REFERENCE[param.referenceType ?? ""];
        if (rule) {
            slots.push({ position: param.position, rule });
        }
    }
    return slots;
}

function reachesEveryPlotFile(source: StoryGraphNodeDto): boolean {
    switch ((source.rewardType ?? "").toUpperCase()) {
        case "TRIGGER_EVENT":
            return true;
        case "DISABLE_STORY_EVENT":
            return leadingInt(paramValue(source.rewardParams, 2)) !== 0;
        default:
            return false;
    }
}

/** The first flag a target's trigger reads, if it reads one. */
function flagRead(
    target: StoryGraphNodeDto,
    schemas: ReachSchemas,
): string | undefined {
    for (const param of schemas.event(target.eventType ?? "")) {
        if (param.referenceType === "StoryFlag") {
            const [flag] = tokens(
                paramValue(target.eventParams, param.position),
            );
            if (flag) {
                return flag;
            }
        }
    }
    return undefined;
}

function reachBySlot(
    source: StoryGraphNodeDto,
    target: StoryGraphNodeDto,
    slot: RewardSlot,
    schemas: ReachSchemas,
): Reach {
    const refuse = (refusal: ReachRefusal): Reach => ({ ok: false, refusal });
    const write = (value: string): Reach => ({
        ok: true,
        position: slot.position,
        value,
    });
    if (slot.rule === "plotFile") {
        return target.kind === "TacticalPlot"
            ? write(target.label)
            : refuse("notABattle");
    }
    if (target.kind !== "Event") {
        return refuse("notAnEvent");
    }
    const samePlotFile = target.threadUri === source.threadUri;
    switch (slot.rule) {
        case "event":
            return samePlotFile || reachesEveryPlotFile(source)
                ? write(target.label)
                : refuse("otherPlotFile");
        case "branch":
            if (!samePlotFile) {
                return refuse("otherPlotFile");
            }
            return target.branch ? write(target.branch) : refuse("noBranch");
        case "flag": {
            if (target.id === source.id) {
                return refuse("self");
            }
            const flag = flagRead(target, schemas);
            return flag ? write(flag) : refuse("readsNoFlag");
        }
        case "speech":
        case "movie": {
            if (target.id === source.id) {
                return refuse("self");
            }
            const listens =
                (target.eventType ?? "").toUpperCase() ===
                LISTENER_TYPE[slot.rule];
            const [name] = tokens(paramValue(target.eventParams, 0));
            return listens && name ? write(name) : refuse("notAListener");
        }
    }
}

/**
 * Whether a reward's wire can land on a target, and what it writes. The first of the reward's
 * parameters that takes the target wins; when none does, the first parameter's refusal is the one
 * given.
 */
export function reachOf(
    source: StoryGraphNodeDto,
    target: StoryGraphNodeDto,
    schemas: ReachSchemas,
): Reach {
    const slots = slotsOf(source, schemas);
    if (slots.length === 0) {
        return { ok: false, refusal: "linkedByTheGame" };
    }
    let first: Reach | undefined;
    for (const slot of slots) {
        const reach = reachBySlot(source, target, slot, schemas);
        if (reach.ok) {
            return reach;
        }
        first ??= reach;
    }
    return first!;
}

/** One target a reward's wire can land on. */
export interface ReachableTarget {
    node: StoryGraphNodeDto;
    position: number;
    value: string;
}

/** The events and battles a reward reaches, and how many it does not, with their refusals. */
export interface ReachSummary {
    reachable: ReachableTarget[];
    outOfReach: number;
    /** Each refusal once, in the order first met. */
    refusals: ReachRefusal[];
}

/** Whether a node is a target a reward's wire is meant for: an event or a battle. */
export const isWireTarget = (node: StoryGraphNodeDto): boolean =>
    node.kind === "Event" || node.kind === "TacticalPlot";

export function rewardReachSummary(
    source: StoryGraphNodeDto,
    nodes: Iterable<StoryGraphNodeDto>,
    schemas: ReachSchemas,
): ReachSummary {
    const summary: ReachSummary = {
        reachable: [],
        outOfReach: 0,
        refusals: [],
    };
    for (const node of nodes) {
        if (node.id === source.id || !isWireTarget(node)) {
            continue;
        }
        const reach = reachOf(source, node, schemas);
        if (reach.ok) {
            summary.reachable.push({
                node,
                position: reach.position,
                value: reach.value,
            });
        } else {
            summary.outOfReach++;
            if (!summary.refusals.includes(reach.refusal)) {
                summary.refusals.push(reach.refusal);
            }
        }
    }
    return summary;
}

/** Something a reward's wire can create where nothing stands yet. */
export type NewTarget =
    /** An event in the reward's plot file whose trigger reads the flag; no flag while none is set. */
    | {
          kind: "flagReader";
          position: number;
          flag: string | null;
          eventType: string;
      }
    /** An untyped event in the reward's plot file, named in the parameter. */
    | { kind: "namedEvent"; position: number; name: string }
    /** A battle, through the tactical link form. */
    | { kind: "battle"; position: number };

/** The trigger that reads a flag: STORY_FLAG where the schema has it, else the first that does. */
function flagTrigger(schemas: ReachSchemas): string | undefined {
    const readers = [...schemas.eventTypes()].filter((type) =>
        schemas.event(type).some((p) => p.referenceType === "StoryFlag"),
    );
    return (
        readers.find((type) => type.toUpperCase() === "STORY_FLAG") ??
        readers[0]
    );
}

/** What a reward's wire can create, one entry per parameter that can make something. */
export function rewardNewTargets(
    source: StoryGraphNodeDto,
    schemas: ReachSchemas,
    taken: (name: string) => boolean,
): NewTarget[] {
    const created: NewTarget[] = [];
    for (const slot of slotsOf(source, schemas)) {
        const value = paramValue(source.rewardParams, slot.position);
        switch (slot.rule) {
            case "flag": {
                const eventType = flagTrigger(schemas);
                if (eventType) {
                    created.push({
                        kind: "flagReader",
                        position: slot.position,
                        flag: tokens(value)[0] ?? null,
                        eventType,
                    });
                }
                break;
            }
            case "event":
                created.push({
                    kind: "namedEvent",
                    position: slot.position,
                    name:
                        value && !taken(value)
                            ? value
                            : freshName(NEW_EVENT_NAME, taken),
                });
                break;
            case "plotFile":
                created.push({ kind: "battle", position: slot.position });
                break;
            default:
                break;
        }
    }
    return created;
}

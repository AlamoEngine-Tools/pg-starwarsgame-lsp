// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The reward's dot: which edges leave an event from its reward strip rather than from its band, and
// whether the strip shows a dot at all.
//
// The server draws an edge from a reward for each parameter whose reference type names something on
// the graph (StoryGraphBuilder.AddParamEdges) and for a speech, a movie or the tutorial dialog the
// engine links to its listeners. A reward that can make neither has no dot - a dot on every strip
// would offer a connection that cannot exist. One that can, with nothing at the other end yet, shows
// its dot hollow.

import type {
    StoryGraphEdgeDto,
    StoryGraphNodeDto,
    StoryParamSchemaDto,
} from "../../protocol";

/** The reference types of a reward parameter the server draws an edge for. */
export const REWARD_EDGE_REFERENCE_TYPES: ReadonlySet<string> = new Set([
    "StoryEventName",
    "StoryBranch",
    "StoryFlag",
    "StoryPlotFile",
]);

/** Rewards that start something a listener waits for: the server links them to those listeners. */
export const LISTENED_REWARDS: ReadonlySet<string> = new Set([
    "SPEECH",
    "MULTIMEDIA",
    "START_MOVIE",
    "TUTORIAL_DIALOG",
]);

/** No dot, a dot with nothing at the other end, or a dot an edge leaves from. */
export type RewardDot = "none" | "hollow" | "linked";

/** Whether a reward of this type can make an edge at all, by its parameters' reference types. */
export function rewardCanLink(
    rewardType: string | null | undefined,
    params: readonly StoryParamSchemaDto[],
): boolean {
    if (!rewardType) {
        return false;
    }
    return (
        LISTENED_REWARDS.has(rewardType.toUpperCase()) ||
        params.some(
            (p) =>
                typeof p.referenceType === "string" &&
                REWARD_EDGE_REFERENCE_TYPES.has(p.referenceType),
        )
    );
}

/**
 * Whether an edge leaves its source from the reward dot. A flag write and an engine link always come
 * from a reward; a control or battle edge names the type that made it, so one the trigger made stays on
 * the band. A requirement and a Lua link are the event's own and stay on the band too.
 */
export function isRewardEdge(
    edge: Pick<StoryGraphEdgeDto, "kind" | "label">,
    source: StoryGraphNodeDto | undefined,
): boolean {
    if (source?.kind !== "Event" || !source.rewardType) {
        return false;
    }
    switch (edge.kind) {
        case "Flag":
        case "Implicit":
            return true;
        case "Control":
        case "Tactical":
            return (
                (edge.label ?? "").toUpperCase() ===
                source.rewardType.toUpperCase()
            );
        default:
            return false;
    }
}

/** The ids of the events a reward edge leaves. */
export function rewardLinkedIds(
    edges: readonly StoryGraphEdgeDto[],
    nodeOf: (id: string) => StoryGraphNodeDto | undefined,
): Set<string> {
    const linked = new Set<string>();
    for (const edge of edges) {
        if (
            !linked.has(edge.fromId) &&
            isRewardEdge(edge, nodeOf(edge.fromId))
        ) {
            linked.add(edge.fromId);
        }
    }
    return linked;
}

/** What the reward strip of this event shows: no dot, a hollow one, or one an edge leaves. */
export function rewardDot(
    dto: StoryGraphNodeDto,
    params: readonly StoryParamSchemaDto[],
    linked: boolean,
): RewardDot {
    if (!dto.rewardType) {
        return "none";
    }
    if (linked) {
        return "linked";
    }
    return rewardCanLink(dto.rewardType, params) ? "hollow" : "none";
}

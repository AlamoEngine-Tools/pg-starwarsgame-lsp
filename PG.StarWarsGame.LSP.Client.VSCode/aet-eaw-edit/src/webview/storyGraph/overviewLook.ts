// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// How an event looks when it is too small to mount, on the overview canvas and in the minimap.
//
// Between the label and detail zooms it is a PLATE: the card's outline with its band in the trigger's
// colour and the event name, the reward strip and the dots, at the places the mounted card has them,
// so the edges still meet their dots. Below the label zoom it is a BLOCK in the trigger's colour with
// a line in the reward's colour where the strip is. While a simulation runs the block takes the
// lifecycle colour instead, which is what the simulation is about. The minimap draws the blocks.

import type { StoryGraphNodeDto } from "../../protocol";
import { K_LABEL } from "./editor/constants";
import { JUNCTION_TOKEN, lifecycleToken, stepToken } from "./palette";

/** What an unmounted event is drawn as at zoom `k`, below the detail zoom. */
export function overviewLevel(k: number): "plate" | "block" {
    return k >= K_LABEL ? "plate" : "block";
}

/** A block's colours, as tokens: its fill, and the reward's line or none. */
export interface BlockLook {
    fill: string;
    line: string | null;
}

export function blockLook(
    dto: StoryGraphNodeDto,
    simulating: boolean,
): BlockLook {
    if (dto.kind !== "Event") {
        return { fill: JUNCTION_TOKEN, line: null };
    }
    return {
        fill: simulating
            ? lifecycleToken(dto.lifecycle)
            : stepToken("trigger", dto.eventType ?? null),
        line: dto.rewardType ? stepToken("reward", dto.rewardType) : null,
    };
}

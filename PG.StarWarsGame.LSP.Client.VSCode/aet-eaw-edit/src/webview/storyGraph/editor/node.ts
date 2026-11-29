// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The graph's node and connection as rete holds them, their sizes, and the colour token a
// node has in the overview.

import { ClassicPreset, GetSchemes } from "rete";
import { ReactArea2D } from "rete-react-plugin";
import { StoryGraphNodeDto } from "../../../protocol";
import { boxNodeSize } from "../battleOrder";
import {
    JUNCTION_TOKEN,
    LIFECYCLE_TOKENS,
    UNKNOWN_LIFECYCLE_TOKEN,
} from "../palette";
import { paramRowSpecs } from "../paramRows";
import { type Session } from "./handle";

export const EVENT_NODE_WIDTH = 280;

export const EVENT_ROW_H = 22;

export const EVENT_HEADER_H = 30;

// Slack added to the measured row height: the header's margin-bottom plus each section head's
// margin-top plus the body's own top/bottom padding aren't counted row-by-row, so without enough
// here the last field sits right on (and just barely clips against) the bottom border.
export const EVENT_BODY_PAD = 26;

/** Row count → pixel height for an Event node body - kept in lockstep with what EventNodeView renders. */
export function estimateEventNodeHeight(
    session: Session,
    dto: StoryGraphNodeDto,
): number {
    // Expanded General = branch/perpetual/dialog; expanded Trigger/Reward = type chip row + params.
    const generalRows = session.isSectionCollapsed(dto.id, "general") ? 0 : 3;
    const eventRows = session.isSectionCollapsed(dto.id, "trigger")
        ? 0
        : 1 +
          paramRowSpecs(
              dto.eventParams,
              session.eventTypeParams.get(dto.eventType ?? "") ?? [],
          ).length;
    const rewardRows = session.isSectionCollapsed(dto.id, "reward")
        ? 0
        : 1 +
          paramRowSpecs(
              dto.rewardParams,
              session.rewardTypeParams.get(dto.rewardType ?? "") ?? [],
          ).length;
    // three section heads + their expanded contents.
    const rows = 3 + generalRows + eventRows + rewardRows;
    return EVENT_HEADER_H + EVENT_BODY_PAD + rows * EVENT_ROW_H;
}

// ── Rete setup ───────────────────────────────────────────────────────────────────────────────────

export const flowSocket = new ClassicPreset.Socket("flow");

export class StoryNode extends ClassicPreset.Node {
    width = 0;
    height = 0;
    dto: StoryGraphNodeDto;
    /** Branch name this node belongs to, for the sankey glow - null when unbranched. */
    branchGlow: string | null = null;
    /** Simulation overlay: how often this event fired since Start; 0 hides the badge. */
    simFireCount = 0;
    /** Simulation overlay: an armed clock or flag gate's label and 0..1 progress; null hides the meter. */
    simGate: { label: string; progress: number | null } | null = null;
    /** Simulation overlay: the clock halts after this event fires. */
    simBreakpoint = false;
    /** A tactical stub's battle as the galactic simulation sees it; null outside Simulation. */
    simBattle: { status: string; tick: number } | null = null;

    constructor(
        private readonly session: Session,
        dto: StoryGraphNodeDto,
        hasInputs: boolean,
        hasOutputs: boolean,
    ) {
        super(dto.label);
        // ClassicPreset.Node otherwise self-assigns a random UID here, unrelated to the server's
        // dto id - patch()'s whole reconciliation (editor.getNode(dto.id), connection endpoint
        // matching, incoming.has(node.id)) depends on rete's node identity being the dto id.
        this.id = dto.id;
        this.dto = dto;
        // Event nodes always expose sockets so prereq edges can be drawn to/from them.
        // multipleConnections must be explicit: ClassicPreset.Input defaults it to false (Output
        // defaults to true), so rete-connection-plugin's syncConnections() silently evicts any
        // existing prereq edge into this socket the moment a second one is dropped on it - the
        // AND/OR junction never gets a chance to materialise; the prior source just vanishes.
        if (hasInputs || dto.kind === "Event") {
            this.addInput(
                "in",
                new ClassicPreset.Input(flowSocket, undefined, true),
            );
        }
        if (hasOutputs || dto.kind === "Event") {
            this.addOutput("out", new ClassicPreset.Output(flowSocket));
        }
        this.applyDto(dto);
    }

    /** Refreshes label/size/state from a newer server dto - the in-place update path. */
    applyDto(dto: StoryGraphNodeDto): void {
        this.dto = dto;
        this.label = dto.label;
        // Events carry their own branch; junctions are stamped separately (owner-inherited).
        if (dto.kind === "Event") {
            this.branchGlow = dto.branch ?? null;
        }
        if (
            dto.kind === "AndJunction" ||
            dto.kind === "OrJunction" ||
            dto.kind === "StagingAnd" ||
            dto.kind === "StagingOr"
        ) {
            this.width = 48;
            this.height = 48;
        } else if (dto.kind === "Event") {
            this.width = EVENT_NODE_WIDTH;
            this.height = estimateEventNodeHeight(this.session, dto);
        } else {
            const box = boxNodeSize(dto);
            this.width = box.w;
            this.height = box.h;
        }
    }
}

export class StoryConnection extends ClassicPreset.Connection<
    StoryNode,
    StoryNode
> {
    /**
     * Simulation overlay: 'active' while a step is flowing along this edge, 'spent' once it has,
     * so the path the story took stays readable after the animation.
     */
    flow: "idle" | "active" | "spent" = "idle";

    /** <param name="branch">Branch this prereq edge feeds - drives the sankey-style glow.</param> */
    constructor(
        source: StoryNode,
        target: StoryNode,
        public readonly kind: string,
        public readonly branch: string | null = null,
    ) {
        super(source, "out", target, "in");
    }
}

export type Schemes = GetSchemes<StoryNode, StoryConnection>;

export type AreaExtra = ReactArea2D<Schemes>;

// Overview colour for a node: events by lifecycle (matching the node border + colour key), junctions
// a neutral - they have no lifecycle, and the overview tells them apart by SHAPE instead (see
// lodShape), which is what the mounted view already does.
export function lodToken(dto: StoryGraphNodeDto): string {
    if (dto.kind !== "Event") {
        return JUNCTION_TOKEN;
    }
    return (
        LIFECYCLE_TOKENS[dto.lifecycle as keyof typeof LIFECYCLE_TOKENS] ??
        UNKNOWN_LIFECYCLE_TOKEN
    );
}

/**
 * Overview colour for a node: its branch colour (matching the real node's glow) if it has a branch,
 * otherwise the lifecycle colour.
 *
 * A TOKEN, not a colour. It is stored on the model and resolved in the draw pass, so a theme switch
 * repaints the overview without the model being rebuilt - which is also why the hex mirror of the
 * branch palette this used to index is gone.
 */
export function overviewToken(
    session: Session,
    dto: StoryGraphNodeDto,
    branch: string | null,
): string {
    return branch ? session.branchColourOf(branch) : lodToken(dto);
}

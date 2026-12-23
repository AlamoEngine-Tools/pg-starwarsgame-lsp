// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The graph's node and connection as rete holds them, their sizes, and the colour token a
// node has in the overview.

import { ClassicPreset, GetSchemes } from "rete";
import { ReactArea2D } from "rete-react-plugin";
import { StoryGraphEdgeDto, StoryGraphNodeDto } from "../../../protocol";
import { boxNodeSize } from "../battleOrder";
import { type RoutePoint } from "../edgeRoute";
import { JUNCTION_TOKEN, lifecycleToken } from "../palette";
import { paramRowCount } from "../paramRows";
import { isRewardEdge } from "../rewardDot";
import { type Session } from "./handle";

export const EVENT_NODE_WIDTH = 280;

export const EVENT_ROW_H = 22;

/** The headband: the trigger's glyph and type over the event's name, and the node's buttons. */
export const EVENT_BAND_H = 40;

/** The reward's strip: its glyph, name and remove button, washed in its colour. */
export const EVENT_STRIP_H = 26;

// Slack added to the counted rows: the card's border and the body's bottom padding, which no row
// counts. Without it the last field sits right on (and just barely clips against) the bottom border.
export const EVENT_BODY_PAD = 12;

/** The card's border, outside the box its band, sections and strip are laid out in. */
export const EVENT_BORDER = 2;

/** The rows of the Trigger section: its head and, unfolded, its params; none until a trigger is attached. */
function triggerRows(session: Session, dto: StoryGraphNodeDto): number {
    if (!dto.eventType) {
        return 0;
    }
    return (
        1 +
        (session.isSectionCollapsed(dto.id, "trigger")
            ? 0
            : paramRowCount(
                  dto.eventParams,
                  session.eventTypeParams.get(dto.eventType) ?? [],
              ))
    );
}

/** Row count -> pixel height for an Event node body - kept in lockstep with what EventNodeView renders. */
export function estimateEventNodeHeight(
    session: Session,
    dto: StoryGraphNodeDto,
): number {
    // The band names the trigger, so the Trigger section is its head and params, and only once a
    // trigger is attached. The reward's strip is drawn either way - empty, it takes the drop.
    // General is its head and, unfolded, Branch, Perpetual and Dialog.
    const rewardRows =
        !dto.rewardType || session.isSectionCollapsed(dto.id, "reward")
            ? 0
            : paramRowCount(
                  dto.rewardParams,
                  session.rewardTypeParams.get(dto.rewardType) ?? [],
              );
    const generalRows =
        1 + (session.isSectionCollapsed(dto.id, "general") ? 0 : 3);
    return (
        EVENT_BAND_H +
        EVENT_STRIP_H +
        EVENT_BODY_PAD +
        (triggerRows(session, dto) + rewardRows + generalRows) * EVENT_ROW_H
    );
}

/**
 * How far down the card's content box the reward dot sits: the middle of the reward strip, which
 * follows the band and the Trigger section. The mounted node puts the dot in the strip itself; this
 * is for what draws the edges without one, the overview canvas.
 */
export function rewardDotY(session: Session, dto: StoryGraphNodeDto): number {
    return rewardStripTop(session, dto) + EVENT_STRIP_H / 2;
}

/** How far down the card's content box the reward strip begins: under the band and the Trigger section. */
export function rewardStripTop(
    session: Session,
    dto: StoryGraphNodeDto,
): number {
    return EVENT_BAND_H + triggerRows(session, dto) * EVENT_ROW_H;
}

/** A node as the overview places it. */
export interface PlacedNode {
    readonly dto: StoryGraphNodeDto;
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
}

/** How far from a dot's middle a line starts and ends: rete's own offset for a socket. */
const DOT_RUN = 12;

/**
 * Where an edge leaves its source and meets its target, in graph coordinates, as the mounted node's
 * dots place it: out of the right side and into the left, at an event's band - or, for an edge its
 * reward made, at the reward dot - and at the middle of anything else. A line stops DOT_RUN short of
 * the dot's middle, as rete ends a mounted one, so the arrowhead stands in front of the dot.
 */
export function edgeEnds(
    session: Session,
    edge: Pick<StoryGraphEdgeDto, "fromId" | "toId" | "kind" | "label">,
    source: PlacedNode,
    target: PlacedNode,
): { x1: number; y1: number; x2: number; y2: number } {
    const band = EVENT_BORDER + EVENT_BAND_H / 2;
    const y1 =
        source.dto.kind !== "Event"
            ? source.y + source.h / 2
            : isRewardEdge(edge, source.dto)
              ? source.y + EVENT_BORDER + rewardDotY(session, source.dto)
              : source.y + band;
    const y2 =
        target.dto.kind === "Event" ? target.y + band : target.y + target.h / 2;
    return {
        x1: source.x + source.w + DOT_RUN,
        y1,
        x2: target.x - DOT_RUN,
        y2,
    };
}

// ── Rete setup ───────────────────────────────────────────────────────────────────────────────────

export const flowSocket = new ClassicPreset.Socket("flow");

/** Which of an event's two outputs an edge leaves from: the band's, or the reward strip's. */
export type SourceOutput = "out" | "reward";

/** The output an edge leaves its source from. */
export function sourceOutputOf(
    edge: Pick<StoryGraphEdgeDto, "kind" | "label">,
    source: StoryGraphNodeDto | undefined,
): SourceOutput {
    return isRewardEdge(edge, source) ? "reward" : "out";
}

export class StoryNode extends ClassicPreset.Node {
    width = 0;
    height = 0;
    dto: StoryGraphNodeDto;
    /** Branch name this node belongs to, for the sankey glow - null when unbranched. */
    branchGlow: string | null = null;
    /** Whether an edge the reward made leaves this event - the reward dot is filled, not hollow. */
    rewardLinked = false;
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
        // An event's reward edges leave from the reward strip's own dot. The socket is always there
        // so the node's shape does not change with its reward; whether the strip shows the dot is
        // the view's call (see rewardDot), and an edge only ever leaves a dot that is shown.
        if (dto.kind === "Event") {
            this.addOutput("reward", new ClassicPreset.Output(flowSocket));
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

    /**
     * Whether this edge joins others of its kind at its target's merge point (see `edgeRoute`): it
     * turns there instead of halfway, and the point carries a hollow merge dot.
     */
    merges = false;

    /** The corners an author set on this edge, in the order it passes them (see `edgeRoute`). */
    waypoints: readonly RoutePoint[] = [];

    /**
     * <param name="branch">Branch this prereq edge feeds - drives the sankey-style glow.</param>
     * <param name="sourceOutput">The output it leaves from: the reward dot for an edge the reward made.</param>
     */
    constructor(
        source: StoryNode,
        target: StoryNode,
        public readonly kind: string,
        public readonly branch: string | null = null,
        sourceOutput: SourceOutput = "out",
    ) {
        super(source, sourceOutput, target, "in");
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
    return lifecycleToken(dto.lifecycle);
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

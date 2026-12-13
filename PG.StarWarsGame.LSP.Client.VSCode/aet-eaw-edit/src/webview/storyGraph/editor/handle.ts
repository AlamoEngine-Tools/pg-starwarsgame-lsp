// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What the page asks of the editor, and the session that holds one.

import {
    StoryGraphEdgeDto,
    StoryGraphNodeDto,
    StoryLayoutEntryDto,
    StorySimBattleDto,
    StorySimNodeStateDto,
    StorySimStepDto,
} from "../../../protocol";
import { type SimLenses } from "../../../shared/simulationView";
import { type RewardOptions } from "./rewardWiring";
import { EditorSession } from "./session";

export interface EditorHandle {
    /**
     * Applies a server graph. `full` clears and auto-arranges (first load, filter changes);
     * otherwise the graph is patched in place - the viewport and node positions stay put.
     */
    setGraph(
        nodes: StoryGraphNodeDto[],
        edges: StoryGraphEdgeDto[],
        layout: StoryLayoutEntryDto[],
        full: boolean,
    ): Promise<void>;

    /** Overrides node lifecycles from the simulation (null restores the static analysis view). */
    applyLifecycles(byNodeId: ReadonlyMap<string, string> | null): void;

    /** Paints the fire-count badges from the simulation state (null clears them). */
    applyFireCounts(byNodeId: ReadonlyMap<string, number> | null): void;

    /** Paints the gate meters and breakpoint marks from the simulation state (null clears them). */
    applySimMarks(
        byNodeId: ReadonlyMap<string, StorySimNodeStateDto> | null,
        breakpoints: ReadonlySet<string>,
    ): void;

    /** The galactic session's battle statuses onto the tactical stubs; null takes them off. */
    applyBattles(battles: readonly StorySimBattleDto[] | null): void;

    /** Recomputes the paths taken from the whole trace, without animating - for a graph rebuilt under a running simulation. */
    applyFlow(steps: readonly StorySimStepDto[]): void;

    /** The canvas lenses the overview has to honour as well as the mounted nodes. */
    setSimLenses(lenses: SimLenses): void;

    /**
     * Plays a trace delta tick by tick: the edge from a step's source to its node flows for
     * `tickMs`, then the node takes the step's lifecycle and the edge stays tinted. Zero ms
     * applies everything at once (a fresh start, a rewind, reduced motion).
     */
    playSimSteps(
        steps: readonly StorySimStepDto[],
        tickMs: number,
    ): Promise<void>;

    /** Clears every flow tint and fire badge (simulation stopped or rewound). */
    resetSimVisuals(): void;

    fit(): void;

    /**
     * Recomputes the automatic layout for the current graph, discarding manual positions - the
     * new positions are persisted, so the arrangement survives re-renders and reopening.
     */
    autoArrange(): Promise<void>;

    /** Converts a browser client point (e.g. a drop event) to graph coordinates. */
    toGraphPosition(clientX: number, clientY: number): { x: number; y: number };

    /**
     * Remembers where a not-yet-created event should land once the server confirms it - used by
     * palette drag-and-drop, where the drop position is known well before the event exists.
     */
    presetPosition(
        threadUri: string,
        eventName: string,
        position: { x: number; y: number },
    ): void;

    /**
     * Carries a renamed node's current position to its new name, so the renamed event (which gets a
     * new node id derived from its name) reappears exactly where it was instead of being re-placed
     * beside a neighbour. No-op if the old node isn't currently laid out.
     */
    carryPosition(
        oldNodeId: string,
        threadUri: string | null | undefined,
        newName: string,
    ): void;

    /**
     * Resolves an Event node's identity and current types from its id - used by the
     * drag-a-type-onto-a-node gesture, which only has a `data-node-id` DOM attribute to go on,
     * not a rete node reference. Null for an unknown id or a non-Event (virtual) node.
     */
    getEventNode(nodeId: string): {
        threadUri: string | null;
        eventName: string;
        eventType: string | null;
        rewardType: string | null;
    } | null;

    /** Brings one node into view and flashes it - the problems list's jump-to. */
    centerNode(nodeId: string): void;

    /** What a reward's wire can reach and create, for the list on empty canvas. */
    rewardOptions(sourceId: string): RewardOptions | null;

    /** Writes a reward's parameter, staged, and asks for the graph the new edge is part of. */
    linkReward(sourceId: string, position: number, value: string): void;

    /**
     * The thread file a new event dropped at `position` should belong to: the nearest existing
     * event node's thread, else the first thread. Null only when the campaign has no thread.
     */
    nearestEventThread(
        position: { x: number; y: number },
        threads: string[],
    ): string | null;

    /**
     * Every event's name on the graph, mounted or not - what a new event's name is picked against
     * (see eventNames).
     */
    eventLabels(): string[];

    /** The current viewport centre in graph coordinates - where a toolbar-created node lands. */
    viewportCentre(): { x: number; y: number };

    /** Node rects + the current viewport rect, all in graph coordinates, for the dock minimap. */
    /**
     * What the minimap draws, in graph coordinates: each node as its far-view block (its fill and
     * reward line tokens, the line's top within the node), the thread regions when `showThreads`,
     * and the viewport.
     */
    getMinimap(showThreads: boolean): {
        nodes: {
            x: number;
            y: number;
            w: number;
            h: number;
            fill: string;
            line: string | null;
            lineY: number;
        }[];
        regions: {
            x: number;
            y: number;
            w: number;
            h: number;
            token: string;
        }[];
        viewport: { x: number; y: number; w: number; h: number };
    };

    /** Pans the viewport so (graphX, graphY) sits at the centre - the minimap's click-to-navigate. */
    panTo(graphX: number, graphY: number): void;

    /** The canvas's zoom, as a factor: 1 is 100%. */
    zoomLevel(): number;

    /** Zooms the canvas to `zoom`, keeping the middle of the view where it is - the dock foot's zoom. */
    zoomTo(zoom: number): void;

    /** Whether the graph is in windowed/LOD mode (big graph): the LOD overview is drawn and only the
     * visible window mounts into rete. The overview stays up at all zoom levels so edges (and off-
     * window nodes) remain visible; real nodes overlay the window when zoomed in. */
    isWindowed(): boolean;

    /** Paints the LOD overview (all nodes as coloured rects + all edges as lines) into a screen-space
     * canvas sized to the viewport, using the current pan/zoom transform. No-op clear when not
     * windowed (a small graph is fully mounted, so the real nodes are the view). */
    drawLodTo(canvas: HTMLCanvasElement): void;

    /**
     * Paints the simulation's flow - the edges the story has run along - onto a screen-space
     * canvas, when rete is not drawing the edges itself (a windowed graph, or any graph zoomed out
     * to the overview). `phase` is elapsed milliseconds and drives the marching dash. Returns
     * whether any flow exists, so the caller knows whether to keep animating.
     */
    drawFlowTo(canvas: HTMLCanvasElement, phase: number): boolean;

    /** Bounding boxes (graph coords) of Event nodes grouped by thread or chapter - the swimlanes. */
    getGroupBounds(by: "thread" | "chapter"): {
        key: string;
        title: string;
        x: number;
        y: number;
        w: number;
        h: number;
    }[];

    /**
     * Paints what lies behind the nodes into a screen-space canvas, under the current pan and zoom:
     * the dotted grid, then the groups - see `canvasGround` for how each grouping is drawn.
     */
    drawSwimlanesTo(
        canvas: HTMLCanvasElement,
        showThread: boolean,
        showChapter: boolean,
        showGrid: boolean,
    ): void;

    /**
     * Drops a local-only staging AND/OR-junction at the given position - no server round trip.
     * The user wires Event outputs into its input to accumulate prereq sources, then drags its
     * output onto a target Event to commit them: AND = all sources as one new AND-line, OR = one
     * new prereq line per source (see the `connectioncreate` pipe).
     */
    createStagingJunction(
        position: { x: number; y: number },
        kind: "and" | "or",
    ): void;

    /** Discards an unattached staging junction (its own "×" button) - never sent to the server. */
    discardStagingJunction(nodeId: string): void;

    /**
     * Re-renders every node's body - needed on top of `applyLifecycles`' targeted updates because
     * switching Edit/View/Simulate mode changes an Event node's own layout (the blank "add a new
     * param" row appears/disappears, inputs enable/disable), not just its lifecycle border.
     */
    refreshMode(): void;

    /** Re-measures and re-renders one node - e.g. after its section collapse state changed. */
    refreshNode(nodeId: string): void;

    /**
     * Optimistically updates one Event node's dto and re-renders it - the Edit-mode staging path,
     * so a property change shows instantly without a server round trip. No-op for unknown ids.
     */
    patchEventNode(
        nodeId: string,
        update: (dto: StoryGraphNodeDto) => StoryGraphNodeDto,
    ): void;

    /**
     * Repaints only the given nodes (no re-measure - diagnostics don't change height). Used by the
     * diagnostics push so a validation refresh touches just the nodes whose markers changed,
     * instead of re-rendering every node like `refreshMode`.
     */
    repaintNodes(nodeIds: Iterable<string>): void;

    /**
     * Repaints every mounted node, without a re-measure. For a change every node draws the same way
     * and that does not move a row: which name a type chip shows.
     */
    repaintAllNodes(): void;

    /**
     * Repaints everything drawn in a branch colour, after the campaign's branch list changed and so
     * moved branches to other slots. Nodes that stay alive through a patch would otherwise keep the
     * colour they were rendered with. Walks the whole graph, so it is for that change only.
     */
    repaintBranchColours(): void;

    destroy(): void;
}

/** This page's session: the editor it holds is the full handle. */
export type Session = EditorSession<EditorHandle>;

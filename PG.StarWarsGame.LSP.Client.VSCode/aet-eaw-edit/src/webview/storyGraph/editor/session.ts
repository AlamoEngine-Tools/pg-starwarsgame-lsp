// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What one story editor holds between renders: the staged commands, the folded sections and the
// rest of the per-graph state.
//
// It used to live at module level, where it outlived the page that filled it and was shared by
// every editor on the page. A session belongs to one editor and goes when that editor goes.
//
// It is state beside React rather than React state for one reason throughout: the rete pipes are
// created once, outside React, and the node views render through rete's own roots, where the page's
// state is out of reach. Both read the session instead.

import {
    type StoryDiagnosticDto,
    type StoryLayoutEdgeDto,
    type StoryParamSchemaDto,
} from "../../../protocol";
import {
    optimisticEdit,
    type OptimisticEdit,
    PREVIEW_KINDS,
} from "../../staging";
import { readOnlyOwnerOf } from "../dependencyEdit";
import { edgeKey, type RoutePoint } from "../edgeRoute";
import { FrameNotifier } from "../frameNotifier";
import { type BranchColour, branchColours } from "../palette";
import { type PathDirection } from "../pathDirection";
import { StagedRenames } from "../stagedRenames";
import { type TypeNames } from "../typeNames";
import { type StoryNote } from "../typeNotes";
import { overlayWaypoints } from "../waypointOverlay";
import { type StoryEditorBus } from "./bus";

export type EditorMode = "view" | "edit" | "simulate";

export type NodeSection = "general" | "trigger" | "reward";

/** The part of the editor a session calls into. */
export interface SessionEditor {
    /** Replaces an event node's dto and shows the result. */
    patchEventNode(nodeId: string, update: OptimisticEdit["apply"]): void;
    /** Measures and renders one node again. */
    refreshNode(nodeId: string): void;
}

/** How long a structural command waits for the next one before the preview is asked for. */
const PREVIEW_DELAY_MS = 40;

export class EditorSession<TEditor extends SessionEditor = SessionEditor> {
    /** The page's mode, kept in step by the page so the pipes can gate gestures on it. */
    mode: EditorMode = "view";

    /** The event the graph is filtered to and which way, so a node's menu can mark its own direction. */
    reachable: { from: string; direction: PathDirection } = {
        from: "",
        direction: "Downstream",
    };

    /**
     * The seq after the last trace step the page has played. Every state-returning sim request
     * carries it, so the response holds only the steps still to play; a stop or a rewind resets it.
     */
    simLastSeq = 0;

    /**
     * The branch colour assignment every branch-coloured thing reads: the node glow, the Requires
     * edge stroke, the overview rect and the colour key.
     *
     * Built from the campaign's branch list, and replaced only when that list changes - which a
     * filter never does. The graph message sets it before the graph is applied, so a build reads the
     * new assignment; a patch that keeps nodes alive also repaints the branch colours.
     */
    branchColourOf: BranchColour = branchColours([]);
    branchColourList: readonly string[] = [];

    /** Event or reward type name to what the schema says about it. Set from the schema message. */
    readonly typeNotes = new Map<string, StoryNote[]>();

    /**
     * What a node's type chip calls a type: the name the type names setting picks, from the
     * schema's display names. The page sets it from the schema message and the setting, as it does
     * the palette's, and repaints the nodes; an empty map is the technical names.
     */
    typeNames: { event: TypeNames; reward: TypeNames } = {
        event: { mode: "display", labels: new Map() },
        reward: { mode: "display", labels: new Map() },
    };

    /** Event or reward type name to its param schema. Set from the schema message. */
    readonly eventTypeParams = new Map<string, StoryParamSchemaDto[]>();
    readonly rewardTypeParams = new Map<string, StoryParamSchemaDto[]>();

    /**
     * The corners set on the graph's edges, by `edgeKey`: what the layout sidecar holds, as every
     * graph message carries it, under the corners set here that it has not confirmed (see
     * `takeWaypoints`). A connection and the canvases read an edge's from here.
     */
    readonly waypoints = new Map<string, readonly RoutePoint[]>();

    /** Corners set here that the layout has not answered with yet, by `edgeKey`. */
    readonly unsavedWaypoints = new Map<string, StoryLayoutEdgeDto>();

    /** Diagnostics per node id, from the Validate action. */
    readonly nodeDiagnostics = new Map<string, StoryDiagnosticDto[]>();

    /**
     * `{threadUri}|{name}` keys for events just created by drag and drop whose node opens its rename
     * box the moment it mounts, so naming a new event is one gesture. Each is consumed once, on the
     * first mount of the matching node.
     */
    readonly pendingAutoRename = new Set<string>();

    /**
     * Rename drafts in progress, keyed by node id, so an open rename and its typed text survive a
     * re-mount of the node's view. A graph refresh rebuilds the node views, and a controlled input's
     * own state is lost on re-mount. A key present means that node is being renamed; the value is
     * the draft.
     */
    readonly renameDrafts = new Map<string, string>();

    /** Notified (the minimap) when the viewport pans or zooms or a node moves. */
    readonly areaChanged = new FrameNotifier();

    /**
     * Notified when node geometry changes (a node moved, or the graph was rebuilt) - deliberately
     * not on pan or zoom. The swimlane overlay lives inside rete's transformed content holder, so
     * panning moves it for free; recomputing its bounds per pan frame would walk every node for
     * nothing.
     */
    readonly geometryChanged = new FrameNotifier();

    private attached: TEditor | null = null;

    // In Edit mode a gesture does not round-trip per change. Each staged command changes the local
    // graph at once and is queued here; the queue goes to the server on Save, or through a dry run on
    // Validate. The payloads are the server's own command envelopes.
    private readonly staged: Record<string, unknown>[] = [];

    // A gesture reads the node's label, which lags a staged rename until the preview lands, so every
    // staged command is retargeted through this to the event's latest name.
    private readonly stagedRenames = new StagedRenames();

    /**
     * Fold state of the General, Trigger and Reward sections per node. Never pruned: ids are stable
     * per campaign and the value is three booleans.
     */
    private readonly collapsedSections = new Map<
        string,
        Record<NodeSection, boolean>
    >();

    private readOnlyThreads: ReadonlyMap<string, string> = new Map();

    private previewTimer: ReturnType<typeof setTimeout> | null = null;

    /** @param bus What the editor asks of its page; the session's own requests go through it too. */
    constructor(readonly bus: StoryEditorBus) {}

    /** The editor this session mirrors its staged commands on, or null while there is none. */
    get editor(): TEditor | null {
        return this.attached;
    }

    attach(editor: TEditor | null): void {
        this.attached = editor;
    }

    /** The staged command envelopes, in gesture order. Sent to the server only on Save. */
    get pendingCommands(): readonly Record<string, unknown>[] {
        return this.staged;
    }

    /** Whether there are unsaved staged changes. Drives the leave prompt and the Save button. */
    hasPendingChanges(): boolean {
        return this.staged.length > 0;
    }

    /** Mirrors a command on the graph, queues it, and asks for a preview of a structural one. */
    stage(payload: Record<string, unknown>): void {
        // Retarget to the event's latest staged name: the label may still show the name before.
        if (typeof payload.eventName === "string") {
            const resolved = this.stagedRenames.resolve(payload.eventName);
            if (resolved !== payload.eventName) {
                payload = { ...payload, eventName: resolved };
            }
        }
        if (
            payload.kind === "renameEvent" &&
            typeof payload.newName === "string"
        ) {
            this.stagedRenames.record(
                payload.eventName as string,
                payload.newName,
            );
        }

        this.mirror(payload);
        this.staged.push(payload);
        this.bus.emit("pendingChanged");

        // A structural gesture has no cheap local form: the server builds the graph from the composed
        // working copy, with no disk write, and the page renders that.
        if (PREVIEW_KINDS.has(payload.kind as string)) {
            this.schedulePreview();
        }
    }

    clearPending(): void {
        this.staged.length = 0;
        this.stagedRenames.clear();
        this.bus.emit("pendingChanged");
    }

    /** Asks for a preview graph for a staged edit whose edges only the server can derive. */
    requestPreview(): void {
        if (this.mode === "edit") {
            this.schedulePreview();
        }
    }

    /**
     * Keeps an edge's corners: they are drawn from now on, handed to the host for the layout, and
     * remembered until the layout answers with them - it cannot hold them for an edge that is
     * staged and not saved (see `waypointOverlay`).
     */
    keepWaypoints(edge: StoryLayoutEdgeDto): void {
        const key = edgeKey(edge.fromId, edge.toId, edge.kind);
        if (edge.waypoints.length > 0) {
            this.waypoints.set(key, edge.waypoints);
        } else {
            this.waypoints.delete(key);
        }
        this.unsavedWaypoints.set(key, edge);
        this.bus.emit("waypointsChanged", [edge]);
    }

    /**
     * Takes the corners a graph message carried, before its graph is applied: the build hands each
     * connection its own as it creates it. What was set here and is not confirmed stays over them,
     * and goes to the host again with a graph that is not a preview.
     */
    takeWaypoints(
        stored: readonly StoryLayoutEdgeDto[],
        edges: readonly { fromId: string; toId: string; kind: string }[],
        live: boolean,
    ): void {
        const overlay = overlayWaypoints(stored, this.unsavedWaypoints, edges, {
            live,
            staged: this.hasPendingChanges(),
        });
        this.waypoints.clear();
        for (const [key, points] of overlay.shown) {
            this.waypoints.set(key, points);
        }
        this.unsavedWaypoints.clear();
        for (const [key, entry] of overlay.unsaved) {
            this.unsavedWaypoints.set(key, entry);
        }
        if (overlay.resend.length > 0) {
            this.bus.emit("waypointsChanged", overlay.resend);
        }
    }

    /**
     * Mirrors every staged command again, over a graph that was just built. Staged commands are not
     * committed, so a filter change, a preview or a push after a save would otherwise take the
     * property edits back. Replaying is idempotent, and a structural command is already part of a
     * preview graph, so its replay does nothing.
     */
    reapplyStaged(): void {
        for (const payload of this.staged) {
            this.mirror(payload);
        }
    }

    isSectionCollapsed(nodeId: string, section: NodeSection): boolean {
        return this.collapsedSections.get(nodeId)?.[section] ?? false;
    }

    toggleSection(nodeId: string, section: NodeSection): void {
        const state = this.collapsedSections.get(nodeId) ?? {
            general: false,
            trigger: false,
            reward: false,
        };
        state[section] = !state[section];
        this.collapsedSections.set(nodeId, state);
        this.attached?.refreshNode(nodeId);
    }

    /** Folds Trigger and Reward of a node whose sections nobody has folded or unfolded yet. */
    foldByDefault(nodeId: string): void {
        if (!this.collapsedSections.has(nodeId)) {
            this.collapsedSections.set(nodeId, {
                general: false,
                trigger: true,
                reward: true,
            });
        }
    }

    /** The threads the graph draws from a referenced project, keyed to the project owning each. */
    setReadOnlyThreads(index: ReadonlyMap<string, string>): void {
        this.readOnlyThreads = index;
    }

    /** The project blocking an edit to this thread, or null when the thread is the project's own. */
    threadReadOnlyOwner(threadUri: string | null | undefined): string | null {
        return readOnlyOwnerOf(this.readOnlyThreads, threadUri);
    }

    /** The editor is gone: nothing scheduled fires afterwards. */
    dispose(): void {
        if (this.previewTimer !== null) {
            clearTimeout(this.previewTimer);
            this.previewTimer = null;
        }
    }

    /** Shows a staged command on the local graph, so Edit mode answers at once. */
    private mirror(payload: Record<string, unknown>): void {
        const edit = this.attached ? optimisticEdit(payload) : null;
        if (edit) {
            this.attached?.patchEventNode(edit.nodeId, edit.apply);
        }
    }

    // One preview for a burst: a junction commit stages several structural commands in a row.
    private schedulePreview(): void {
        if (this.previewTimer !== null) {
            clearTimeout(this.previewTimer);
        }
        this.previewTimer = setTimeout(() => {
            this.previewTimer = null;
            this.bus.emit("previewRequested");
        }, PREVIEW_DELAY_MS);
    }
}

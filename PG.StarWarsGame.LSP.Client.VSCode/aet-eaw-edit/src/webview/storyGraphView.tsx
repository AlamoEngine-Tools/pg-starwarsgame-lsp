// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The story graph, as a component (#385): rete.js renders and lays out the graph (auto-arrange =
// elk.js), React renders toolbar/detail chrome. The host side (storyGraphSession.ts) owns all LSP
// traffic; this component only exchanges messages with it, over the channel the page that mounts
// it hands it. It takes nothing of the webview's transport itself, it does not mount itself, and
// it styles nothing above its own root - so a page that is not the graph's alone can mount it.
//
// Editing is mode-based. View/Simulate are read-only. In Edit mode NOTHING is written to disk until
// Save: every mutation is staged (STAGED_KINDS / staging.ts) and the whole queue is flushed to
// aet/applyEditBatch on Save (or dry-run through aet/validateEditBatch on Validate).
// Property edits are reflected instantly by an optimistic dto patch; structural gestures
// (create/delete/rename/edges) instead ask the server for a preview graph built from the composed
// working copy (aet/previewStoryGraph - the server does the graph build, the client never
// re-implements it). Staged edits are re-applied after each graph rebuild (EditorSession.reapplyStaged) so
// a reconcile never reverts them.

import "./shared/l10nSetup";
import * as l10n from "@vscode/l10n";
import {
    DragEvent,
    Fragment,
    PointerEvent as ReactPointerEvent,
    useCallback,
    useEffect,
    useMemo,
    useReducer,
    useRef,
    useState,
} from "react";
import { badgeIcon } from "./shared/badges";
import { Icon } from "./shared/Icon";
import { ModalLayerContext } from "./shared/Modal";
import { SearchPlate } from "./shared/SearchPlate";
import { compileMatcher, type SearchMode } from "./shared/searchPattern";
import { onThemeChange } from "./shared/themeChange";
import { RotaryModeSwitch } from "./shared/RotaryModeSwitch";
import { RightDock } from "./shared/RightDock";
import { ProblemsBand, type ViewFilterItem } from "./shared/ProblemsBand";
import {
    fileOf,
    lineAndColumn,
    type ListedProblem,
    SERVER_SOURCE,
} from "./shared/problemList";
import { problemLook } from "./shared/problemLook";
import { filterProblems, resolveProblemJump } from "./shared/problemFilter";
import { GraphFilterPlate } from "./storyGraph/GraphFilterPlate";
import { branchKey, type BranchKeyEntry } from "./storyGraph/colourKey";
import { CanvasNote, type CanvasNoteText } from "./storyGraph/CanvasNote";
import { ColourKeyFlyout } from "./storyGraph/ColourKeyFlyout";
import { GraphStyle } from "./storyGraph/styles/graphStyle";
import { Shell } from "./storyGraph/styles/shell";
import { fadedBg, stepColor } from "./storyGraph/nodes/nodeLook";
import {
    StoryConnectionView,
    StorySocketView,
} from "./storyGraph/edges/StoryConnection";
import { autoRenameKey } from "./storyGraph/nodes/EventForm";
import { StoryNodeView } from "./storyGraph/nodes/EventNode";
import { startFlowLoop } from "./storyGraph/flowLoop";
import {
    StoryEditorBus,
    type StoryEditorHandlers,
} from "./storyGraph/editor/bus";
import { type EditorMode, EditorSession } from "./storyGraph/editor/session";
import {
    EditorSessionProvider,
    useEditorSession,
} from "./storyGraph/editor/sessionContext";
import { baseName } from "./storyGraph/baseName";
import { sendCommand } from "./storyGraph/editor/commands";
import { createEditor } from "./storyGraph/editor/createEditor";
import { type EditorHandle, type Session } from "./storyGraph/editor/handle";
import { EVENT_STRIP_H } from "./storyGraph/editor/node";
import { eventIcon } from "./storyGraph/eventIcons";
import { rewardIcon } from "./storyGraph/rewardIcons";
import { facetList } from "./storyGraph/facets";
import { RewardDropList } from "./storyGraph/RewardDropList";
import { newEventName } from "./storyGraph/eventNames";
import { type NewTarget } from "./storyGraph/rewardReach";
import { type StoryNote } from "./storyGraph/typeNotes";
import { noteLine, pillSeverity, type TypeDoc } from "./storyGraph/typeDocs";
import { TypeInfoFlyout, type TypeInfo } from "./storyGraph/TypeInfoFlyout";
import {
    breakPieces,
    matchesType,
    otherName,
    tileName,
    typeNameMode,
    type TypeNameMode,
    type TypeNames,
} from "./storyGraph/typeNames";
import { type PathDirection } from "./storyGraph/pathDirection";
import { stepZoom } from "./storyGraph/canvasZoom";
import { canEnter, storyModes } from "./storyGraph/storyModes";
import {
    editModeBlockedBy,
    readOnlyMessage,
} from "./storyGraph/dependencyEdit";
import { GRAPH_FILTER_DEBOUNCE_MS, useDebounced } from "./shared/useDebounced";
import { validateTitle, worstSeverity } from "./loc/validateState";

import {
    StoryDiagnosticDto,
    StoryGraphEdgeDto,
    StoryGraphNodeDto,
    StoryLayoutEdgeDto,
    StoryLayoutEntryDto,
    StoryParamOptionDto,
    StoryParamSchemaDto,
    StorySimStateDto,
    StorySimStepDto,
} from "../protocol";
import { battleKeyOfNode } from "../storyBattles";
import {
    DEFAULT_LENSES,
    DEFAULT_PACE,
    type SimLenses,
    type SimPace,
} from "../shared/simulationView";
import {
    readLegacySimulation,
    retireLegacySimulation,
} from "./storyGraph/legacySimulation";
import {
    galacticReturnNode,
    hangingDecision,
    paceIntervalMs,
    selectionAnswered,
    shouldResumeAfterAnswer,
} from "./storyGraph/simModel";
import {
    type SimActions,
    SimFlyout,
    SimInventory,
    type SimSelection,
    SimTransport,
    SimViewToggles,
    TracePanel,
} from "./storyGraph/SimDock";
import { createRequester, type Requester } from "./shared/hostRequest";
import { useViewPinStore } from "./shared/viewPins";
import { awayFromRest, restingGraphFilters } from "./storyGraph/graphFilters";
import { type StoryGraphChannel } from "./storyGraph/channel";
import { PageToolbar } from "./shared/PageToolbar";
import { requestDiscard } from "./shared/discardRequest";
import type { StoryGraphToWebview } from "../protocol/panels/storyGraph";
import { Button, IconButton } from "./shared/Button";
import { DockSection } from "./shared/DockSection";
import { SeverityTag } from "./shared/SeverityTag";
import { branchColours } from "./storyGraph/palette";
import { type MessageText, sentence } from "../shared/messageText";
import { useChannelMessages } from "./shared/channelMessages";

// The wire shapes come from ../protocol - one declaration shared with the extension host that
// forwards them. The copy that used to sit here had already drifted from the host'"'"'s: it carried
// storyChapter and the host'"'"'s did not.

/**
 * The complete filter state this view holds.
 *
 * Distinct from the protocol's FilterState, whose every field is optional: that one describes
 * what gets sent, and "no branch filter" travels as an absent field. Here every filter always has
 * a value, because every filter always has a control showing it.
 */
interface FilterState {
    nameFilter: string;
    /** How `nameFilter` is read, as the filter plate's field shows it. Not a filter: the reset keeps it. */
    nameFilterMode: SearchMode;
    branch: string;
    lifecycle: string;
    reachableFrom: string;
    /** Which way `reachableFrom` reaches - see pathDirection. Only meaningful with an event to anchor it. */
    reachableDirection: PathDirection;
    /** Active_Plot or Suspended_Plot, as the faction manifest registers the thread. */
    plotState: string;
}

function prefersReducedMotion(): boolean {
    return (
        typeof window !== "undefined" &&
        !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    );
}

/**
 * Completion candidates for one param slot, through the shared request relay (the panel adds the
 * campaign and faction). Empty on any failure, and after three seconds without an answer, so the
 * suggestion dropdown never hangs on a lost reply.
 */
async function fetchParamOptions(
    request: Requester,
    side: "event" | "reward",
    typeName: string,
    position: number,
    query: string,
): Promise<StoryParamOptionDto[]> {
    const result = await request(
        "aet/getStoryParamOptions",
        { side, typeName, position, query: query || undefined },
        3000,
    );
    return result && !result.error ? (result.options ?? []) : [];
}

const EMPTY_FILTERS: FilterState = {
    nameFilter: "",
    nameFilterMode: "text",
    branch: "",
    lifecycle: "",
    reachableFrom: "",
    reachableDirection: "Downstream",
    plotState: "",
};

/** Above this node count, Event nodes start with Trigger/Reward collapsed (perf on big campaigns). */
const LARGE_GRAPH_NODE_COUNT = 60;

/**
 * Event types that need the manifest-file form (`TacticalCreateBar`) instead of the generic
 * create flow: their manifest param is declared `optional: true` in the schema even though a
 * tactical trigger without one is useless, so generic mandatory-param enforcement can't catch a
 * missing file - this is a UX rule stricter than the schema, kept as an explicit exception.
 * `LINK_TACTICAL` (the reward) needs no such exception: every one of its params is schema-mandatory,
 * so it's just an ordinary reward in the palette's Rewards list.
 */
const TACTICAL_EVENT_TYPES = new Set([
    "STORY_LAND_TACTICAL",
    "STORY_SPACE_TACTICAL",
]);

/** What a palette drag carries; interpreted on drop to open the matching create form. */
interface PaletteDrag {
    category:
        | "trigger"
        | "reward"
        | "tactical"
        | "blank"
        | "andJunction"
        | "orJunction";
    type: string | null;
}

/** A pending create form: the dragged preset plus (if dropped on the canvas) its landing spot. */
interface CreateRequest extends PaletteDrag {
    position: { x: number; y: number } | null;
    /** A battle made from a reward's wire: the reward parameter that names its plot file. */
    reward?: {
        sourceId: string;
        position: number;
        threadUri: string | null;
    };
}

const PALETTE_DRAG_MIME = "application/x-story-palette";

// ── App chrome ───────────────────────────────────────────────────────────────────────────────────

const LIFECYCLES = ["Inactive", "Waiting", "Armed", "Fired", "Disabled"];

/**
 * How the faction's plot manifest registers a thread.
 *
 * Two stops and an 'any', so it is a dropdown rather than a slider - the two are not points on
 * an axis, they are the two lists a manifest keeps.
 */
const PLOT_STATES = ["Active", "Suspended"];

/**
 * The story graph of one campaign faction and scope, with its dock and its simulator: the page of
 * the standalone graph's tab, and of a Story entry in the Mod Browser.
 *
 * @param props.channel The graph's line to its host. It is the graph's for its life: the page that
 * mounts the graph hands it one channel and keeps it, and nothing here reaches the host otherwise.
 */
export function StoryGraph(props: {
    channel: StoryGraphChannel;
}): React.JSX.Element {
    const [host] = useState(() => props.channel);
    const [request] = useState(() => createRequester(host));
    /** The filter pills' pins, as the project's view state keeps them (#381). */
    const pins = useViewPinStore(request);
    const post = host.post;
    const sendSim = useCallback(
        (method: string, args?: Record<string, unknown>): void =>
            post({ type: "sim", method, args }),
        [post],
    );
    const simRequest = useCallback(
        (of: Session, method: string, args?: Record<string, unknown>): void =>
            sendSim(method, { sinceSeq: of.simLastSeq, ...(args ?? {}) }),
        [sendSim],
    );
    const containerRef = useRef<HTMLDivElement>(null);
    const editorRef = useRef<EditorHandle | null>(null);
    const filtersRef = useRef<FilterState>({ ...EMPTY_FILTERS });
    // User-driven fetches (filter changes) re-layout; edit-driven refreshes patch in place.
    const fullRenderRef = useRef(true);
    const pendingGraphRef = useRef<{
        nodes: StoryGraphNodeDto[];
        edges: StoryGraphEdgeDto[];
        layout: StoryLayoutEntryDto[];
        full: boolean;
    } | null>(null);

    // What the editor asks of this page. The pipes and node views live outside React, beside rete,
    // so a gesture reaches the page's state through the bus. It is built once and its handlers are
    // bound again after every render, so each closes over that render's state. Ahead of the page's
    // own callbacks, which list the session among what they read.
    const handlers: StoryEditorHandlers = {
        reachableFromRequested: (id, direction) =>
            setFilter({ reachableFrom: id, reachableDirection: direction }),
        // A portal pressed: opening or revealing another panel is the extension's to do.
        openBattleRequested: (battleKey, label, simulate) =>
            post({
                type: "openScope",
                scope: battleKey,
                label,
                simulate,
            }),
        revealGalacticRequested: (galacticNodeId) =>
            post({ type: "revealScope", nodeId: galacticNodeId }),
        // Re-fetch with the current filters; the incremental patch restores the view.
        graphDesynced: () =>
            post({ type: "fetch", filters: filtersRef.current }),
        // A node picked on the canvas while simulating opens its detail beside the dock.
        simNodePicked: (nodeId) => {
            const kind = simGraphRef.current.nodes.find(
                (n) => n.id === nodeId,
            )?.kind;
            const battleKey = battleKeyOfNode(nodeId);
            if (kind === "Event") {
                setSimSelection({ kind: "node", nodeId });
            } else if (kind === "TacticalPlot" && battleKey) {
                setSimSelection({ kind: "battle", key: battleKey });
            }
        },
        status: (message) => sayNote(message),
        pendingChanged: () => {
            setPendingCount(session.pendingCommands.length);
            setValidated(false); // the staged set changed -> the last validation is stale
            setCheckFailure(null);
            // Mirror the queue to the extension so it can offer to save if the tab is closed while
            // dirty (a disposed webview can't prompt - the panel owns that).
            post({
                type: "pendingSync",
                commands: [...session.pendingCommands],
            });
        },
        // Asks the extension for a preview graph over the staged commands.
        previewRequested: () =>
            post({
                type: "previewGraph",
                commands: [...session.pendingCommands],
                filters: filtersRef.current,
            }),
        // What the editor wants of the host: it holds no line to it, this page does.
        commandRequested: (payload, confirm) =>
            post({ type: "command", payload, confirm }),
        stageConfirmRequested: (payload, confirm) =>
            post({ type: "confirmStage", payload, confirm }),
        layoutChanged: (entries) => post({ type: "saveLayout", entries }),
        waypointsChanged: (edges) =>
            post({ type: "saveLayout", entries: [], edges }),
        rewardWireReleased: (sourceId, x, y) =>
            setRewardDrop({ sourceId, x, y }),
        xmlRequested: (threadUri, line) =>
            post({ type: "openXml", threadUri, line }),
        referenceRequested: (value, referenceType) =>
            post({ type: "resolveRef", value, referenceType }),
        paramOptions: (side, typeName, position, query) =>
            fetchParamOptions(request, side, typeName, position, query),
    };
    const [bus] = useState(() => new StoryEditorBus(handlers));
    useEffect(() => {
        bus.bind(handlers);
        return () => {
            bus.detach();
        };
    });
    const [session] = useState(() => new EditorSession<EditorHandle>(bus));
    useEffect(() => () => session.dispose(), [session]);

    const [filters, setFiltersState] = useState<FilterState>({
        ...EMPTY_FILTERS,
    });
    // What the filter box shows, ahead of what has been applied. Every applied pattern costs a server
    // request and a full rebuild, so a typed word must ask once, at the end of it (#131).
    const [nameDraft, setNameDraft] = useState("");
    const [branches, setBranches] = useState<string[]>([]);
    /** Whether a graph has said which branches the campaign has, which a branch's pin waits for. */
    const [branchesKnown, setBranchesKnown] = useState(false);
    /** Whether the graph has been taken to its pins once, which it is when it opens. */
    const pinsApplied = useRef(false);
    // The branches the graph on screen actually draws, for the colour key - not the campaign-wide
    // facet list above, which also names branches the current filter is hiding.
    const [branchEntries, setBranchEntries] = useState<BranchKeyEntry[]>([]);
    const [colourKeyOpen, setColourKeyOpen] = useState(false);
    /** The pill that opens the colour key, which is where the key opens. */
    const colourKeyPill = useRef<HTMLButtonElement | null>(null);
    const [threads, setThreads] = useState<string[]>([]);
    const [eventTypes, setEventTypes] = useState<string[]>([]);
    const [rewardTypes, setRewardTypes] = useState<string[]>([]);
    // What each type is called in words, and which of its two names the palette's tiles show. The
    // labels come with the schema, the choice is the reader's setting.
    const [eventTypeLabels, setEventTypeLabels] = useState<
        ReadonlyMap<string, string>
    >(new Map());
    const [rewardTypeLabels, setRewardTypeLabels] = useState<
        ReadonlyMap<string, string>
    >(new Map());
    const [typeNames, setTypeNames] = useState<TypeNameMode>("display");
    // The nodes' type chips follow the same names as the palette. A node reads them from the
    // session when it renders, so a change of either repaints the nodes already mounted.
    useEffect(() => {
        session.typeNames = {
            event: { mode: typeNames, labels: eventTypeLabels },
            reward: { mode: typeNames, labels: rewardTypeLabels },
        };
        editorRef.current?.repaintAllNodes();
    }, [typeNames, eventTypeLabels, rewardTypeLabels, session]);
    // What the schema says about each type in prose, and whose documentation is open beside the
    // palette - one at a time, like every row flyout.
    const [eventTypeDocs, setEventTypeDocs] = useState<
        ReadonlyMap<string, TypeDoc>
    >(new Map());
    const [rewardTypeDocs, setRewardTypeDocs] = useState<
        ReadonlyMap<string, TypeDoc>
    >(new Map());
    const [typeInfo, setTypeInfo] = useState<TypeInfo | null>(null);
    const [status, setStatus] = useState<string | null>(
        l10n.t("Loading story graph..."),
    );
    // True while a full rebuild's auto-arrange is in flight, so the canvas stays covered instead
    // of flashing the pre-layout node stack (every node starts at the same spot) before it settles.
    const [layouting, setLayouting] = useState(false);
    // Why the last gesture changed nothing. Not the status: that covers the graph, and a refused
    // gesture leaves the graph as it is.
    const [note, setNote] = useState<CanvasNoteText | null>(null);
    const sayNote = useCallback((text: MessageText) => setNote({ text }), []);
    const clearNote = useCallback(() => setNote(null), []);
    const [createRequest, setCreateRequest] = useState<CreateRequest | null>(
        null,
    );
    // A reward's wire let go on empty canvas: the list of what it can reach opens where it was.
    const [rewardDrop, setRewardDrop] = useState<{
        sourceId: string;
        x: number;
        y: number;
    } | null>(null);
    const [simState, setSimState] = useState<StorySimStateDto | null>(null);
    const simRef = useRef<StorySimStateDto | null>(null);
    // Playback: step deltas are played in order on one promise chain; the transport's timer only
    // sends the next tick once the previous response has landed (inFlight), and a halt or a
    // decision stops it.
    const playQueueRef = useRef<Promise<void>>(Promise.resolve());
    // The speed, auto-resume and the lenses are the person's, kept by the host (#505): the defaults
    // until it answers the first message.
    const [pace, setPaceState] = useState<SimPace>(DEFAULT_PACE);
    const paceRef = useRef(pace);
    const [playing, setPlaying] = useState(false);
    const playingRef = useRef(false);
    // Auto-resume: whether the last pause was the clock waiting on the author rather than the
    // reader pressing pause, and whether the state now arriving answers something - what decides
    // if play picks itself up again.
    const pausedForWaitRef = useRef(false);
    const [autoResume, setAutoResumeState] = useState(true);
    // Mirror for the state routine, which outlives the render that set it.
    const autoResumeRef = useRef(autoResume);
    autoResumeRef.current = autoResume;
    const [simLenses, setSimLensesState] = useState<SimLenses>(DEFAULT_LENSES);
    const simLensesRef = useRef(simLenses);
    simLensesRef.current = simLenses;
    // Whether the host has said how the simulator plays. Before that a change is made to the defaults,
    // and kept it would overwrite what the document holds.
    const simulationKnownRef = useRef(false);
    /** Has the host keep the three, as they are now. */
    const keepSimulation = useCallback(() => {
        if (simulationKnownRef.current) {
            post({
                type: "setSimulationView",
                view: {
                    pace: paceRef.current,
                    autoResume: autoResumeRef.current,
                    lenses: simLensesRef.current,
                },
            });
        }
    }, [post]);
    // What the server last refused, shown beside the chip until the next state arrives.
    const [simNotice, setSimNotice] = useState<string | null>(null);
    // Whether this battle panel already handed the reader back to the galaxy for its outcome.
    const resolvedOnceRef = useRef(false);
    // The decision the last state hung on, so it opens once when it becomes that and not per tick.
    const hangRef = useRef<string | null>(null);
    const answeredRef = useRef(false);
    const inFlightRef = useRef<number | null>(null);
    const setPace = useCallback(
        (next: SimPace) => {
            paceRef.current = next;
            setPaceState(next);
            keepSimulation();
        },
        [keepSimulation],
    );
    const setAutoResume = useCallback(
        (on: boolean) => {
            autoResumeRef.current = on;
            setAutoResumeState(on);
            keepSimulation();
        },
        [keepSimulation],
    );
    const setPlayingBoth = useCallback((next: boolean) => {
        playingRef.current = next;
        setPlaying(next);
    }, []);
    const [mode, setMode] = useState<EditorMode>("view");
    // Whether the simulator's setting is on. Off until the host says so, as the setting is by default.
    const [simulator, setSimulator] = useState(false);
    /** Why Edit is disabled for the graph on screen, or null when it can be entered. */
    const [editBlockedBy, setEditBlockedBy] = useState<string | null>(null);
    const modes = useMemo(
        () => storyModes({ simulator, editBlockedBy }),
        [simulator, editBlockedBy],
    );
    const [problems, setProblems] = useState<StoryDiagnosticDto[]>([]);

    /**
     * The nodes the graph currently holds, for narrowing the problems table to them.
     *
     * The graph is filtered on the SERVER - a filtered-out event is not in the response at all -
     * while diagnostics are computed for the whole campaign, so without this the table reports
     * findings about nodes that are not on screen. Null until the first graph arrives: filtering
     * against a set nobody has filled would empty the table for reasons that have nothing to do
     * with the filter.
     */
    const [graphNodeIds, setGraphNodeIds] = useState<Set<string> | null>(null);
    /**
     * A problem jump waiting for the graph that can show it (#129).
     *
     * Clicking a problem outside the current filter has to drop the filter and re-fetch before the
     * node exists to centre on, so the id is parked here and {@link runSetGraph} spends it once the
     * new graph has settled.
     */
    const pendingJumpRef = useRef<string | null>(null);

    /** The reader has asked to see the findings the view filter holds back. */
    const [showAllProblems, setShowAllProblems] = useState(false);
    const [showProblems, setShowProblems] = useState(false);
    const [showTrace, setShowTrace] = useState(true);
    const [simSteps, setSimSteps] = useState<StorySimStepDto[]>([]);
    // Mirrors for the paint after a graph rebuild, which runs from a promise chain rather than a
    // render: the accumulated trace and the overlay routine itself.
    const simStepsRef = useRef<StorySimStepDto[]>([]);
    const applySimOverlayRef = useRef<
        ((state: StorySimStateDto | null, replay?: boolean) => void) | null
    >(null);
    // What the simulation's detail dialog shows, and which lenses the canvas wears.
    const [simSelection, setSimSelection] = useState<SimSelection | null>(null);
    // Mirror for the overlay routine, which decides whether a wait already has its decision open.
    const simSelectionRef = useRef<SimSelection | null>(null);
    simSelectionRef.current = simSelection;
    const setSimLenses = useCallback(
        (next: SimLenses) => {
            simLensesRef.current = next;
            setSimLensesState(next);
            keepSimulation();
        },
        [keepSimulation],
    );
    // The overview honours the lenses too, so a zoom across the LOD threshold changes nothing.
    useEffect(() => {
        editorRef.current?.setSimLenses(simLenses);
    }, [simLenses]);
    // The graph as the server sent it, for the event dialog's arming lines and the trace's node names.
    // Refs rather than state: the graph changes rarely and the canvas already re-renders on it.
    const simGraphRef = useRef<{
        nodes: StoryGraphNodeDto[];
        edges: StoryGraphEdgeDto[];
    }>({ nodes: [], edges: [] });
    const [simGraphVersion, setSimGraphVersion] = useState(0);
    const labelOf = useCallback(
        (id: string): string | undefined =>
            simGraphRef.current.nodes.find((n) => n.id === id)?.label,
        [],
    );
    // Whether the current (possibly staged) state has been validated since it last changed.
    const [validated, setValidated] = useState(false);
    // Why the last validation could not check the story, while that is the verdict.
    const [checkFailure, setCheckFailure] = useState<string | null>(null);
    // Swimlane overlays, toggled independently (persisted per-workspace via WorkspaceSettings).
    const [showThreadLanes, setShowThreadLanes] = useState(false);
    const [showChapterLanes, setShowChapterLanes] = useState(false);
    // The dotted grid behind the nodes: the person's choice, on until turned off.
    const [showGrid, setShowGrid] = useState(true);
    /**
     * The battle this panel shows, or null at the galactic level. Told by the extension with every
     * graph, since the panel is one scope for its whole life; it decides what a thread lane means.
     */
    const [scope, setScope] = useState<string | null>(null);
    /**
     * Whether the last graph has finished mounting. A centre request that arrives mid-build parks
     * in {@link pendingJumpRef} for {@link runSetGraph} to spend; one that arrives after can go
     * straight to the editor.
     */
    const graphSettledRef = useRef(true);
    // Count of unsaved staged edits - drives the Save button's enabled/dirty state.
    const [pendingCount, setPendingCount] = useState(0);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        session.mode = mode;
        editorRef.current?.refreshMode();
    }, [mode, session]);

    const saveEdits = useCallback(() => {
        if (!session.hasPendingChanges()) {
            return;
        }
        setSaving(true);
        post({
            type: "saveBatch",
            commands: [...session.pendingCommands],
        });
    }, [post, session]);

    // Drops what is staged and stays in Edit: the graph is read again, which shows what is saved.
    const discardEdits = useCallback(() => {
        void requestDiscard(host, session.pendingCommands.length).then(
            (confirmed) => {
                if (!confirmed) {
                    return;
                }
                session.clearPending();
                post({ type: "fetch", filters: filtersRef.current });
            },
        );
    }, [host, post, session]);

    const validateEdits = useCallback(() => {
        post({
            type: "validateBatch",
            commands: [...session.pendingCommands],
        });
    }, [post, session]);

    // When a Save is triggered by leaving Edit with unsaved changes, the mode switch waits for the
    // save to land (View/Simulate must run against committed text) - this holds the target mode.
    const pendingModeAfterSave = useRef<EditorMode | null>(null);

    const doSwitchMode = useCallback(
        (next: EditorMode) => {
            setMode(next);
            if (next === "simulate") {
                setShowTrace(true); // re-show the trace each time simulation is entered
                if (!simRef.current?.running) {
                    session.simLastSeq = 0;
                    sendSim("start");
                }
            } else if (simRef.current?.running) {
                setPlayingBoth(false);
                setSimSelection(null);
                sendSim("stop");
            }
            if (next !== "edit") {
                setCreateRequest(null);
            }
        },
        [sendSim, session, setPlayingBoth],
    );

    const switchMode = useCallback(
        (next: EditorMode) => {
            // A disabled mode is not offered by the switch, but guard here too - this is the single
            // funnel every mode change goes through, including the centre-button cycle.
            if (!canEnter(modes, next)) {
                return;
            }
            // Leaving Edit with unsaved staged changes → ask (the panel shows the modal and replies with
            // 'dirtyExitChoice'); the switch happens then. Simulate/View therefore run on committed text.
            if (
                mode === "edit" &&
                next !== "edit" &&
                session.hasPendingChanges()
            ) {
                post({ type: "confirmDirtyExit", next });
                return;
            }
            doSwitchMode(next);
        },
        [mode, doSwitchMode, modes, post, session],
    );

    // The simulator switched off in the settings while it was open: its server is gone with it.
    useEffect(() => {
        if (mode === "simulate" && !simulator) {
            doSwitchMode("view");
        }
    }, [mode, simulator, doSwitchMode]);

    const onCanvasDragOver = useCallback(
        (e: DragEvent): void => {
            if (mode !== "edit") {
                return;
            }
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
        },
        [mode],
    );

    /**
     * Creates a new event node directly on the canvas (no toolbar form): a unique default name in
     * the nearest thread, at `position`, optionally pre-typed. Everything about it - the name,
     * Branch/Perpetual/Dialog, and trigger/reward types (dropped on) - is then editable in the node
     * body. The name is auto so the user can just drop and rename in place.
     */
    const createEventAt = useCallback(
        (
            position: { x: number; y: number },
            eventType: string | null,
        ): void => {
            const handle = editorRef.current;
            if (!handle) {
                return;
            }
            const thread = handle.nearestEventThread(position, threads);
            if (!thread) {
                sayNote(
                    sentence(
                        l10n.t(
                            "This campaign has no thread file to add events to - create a thread first.",
                        ),
                    ),
                );
                return;
            }
            // The landing thread is picked by proximity, so a drop near a referenced project's events
            // lands in a file this workspace cannot write. Say so here rather than at Save.
            const owner = session.threadReadOnlyOwner(thread);
            if (owner) {
                sayNote(
                    sentence(
                        l10n.t(
                            "{0} Drop the event beside this project's own events.",
                            readOnlyMessage(owner),
                        ),
                    ),
                );
                return;
            }
            const name = newEventName(handle.eventLabels());
            handle.presetPosition(thread, name, position);
            // Open the new node's rename box as soon as it materialises - drop then type the name.
            session.pendingAutoRename.add(autoRenameKey(thread, name));
            sendCommand(session, {
                kind: "createEvent",
                threadUri: thread,
                newName: name,
                eventType: eventType || null,
            });
        },
        [sayNote, threads, session],
    );

    const closeRewardDrop = useCallback(() => setRewardDrop(null), []);

    /**
     * Creates what a reward's list offers as New, where the wire was let go. The event lands in the
     * reward's own plot file, which a same-file reward needs and which the reward's author owns.
     */
    const createForReward = useCallback(
        (
            source: StoryGraphNodeDto,
            target: NewTarget,
            at: { x: number; y: number },
        ): void => {
            const handle = editorRef.current;
            const thread = source.threadUri;
            if (!handle || !thread) {
                return;
            }
            const position = handle.toGraphPosition(at.x, at.y);
            if (target.kind === "battle") {
                setCreateRequest({
                    category: "tactical",
                    type: null,
                    position,
                    reward: {
                        sourceId: source.id,
                        position: target.position,
                        threadUri: thread,
                    },
                });
                return;
            }
            if (target.kind === "flagReader") {
                if (!target.flag) {
                    return;
                }
                const flagSlot = (
                    session.eventTypeParams.get(target.eventType) ?? []
                ).find((p) => p.referenceType === "StoryFlag");
                const name = newEventName(handle.eventLabels());
                handle.presetPosition(thread, name, position);
                session.pendingAutoRename.add(autoRenameKey(thread, name));
                sendCommand(session, {
                    kind: "createEvent",
                    threadUri: thread,
                    newName: name,
                    eventType: target.eventType,
                    eventParams: [
                        {
                            position: flagSlot?.position ?? 0,
                            value: target.flag,
                        },
                    ],
                });
                return;
            }
            handle.presetPosition(thread, target.name, position);
            sendCommand(session, {
                kind: "createEvent",
                threadUri: thread,
                newName: target.name,
                eventType: null,
            });
            handle.linkReward(source.id, target.position, target.name);
        },
        [session],
    );

    const onCanvasDrop = useCallback(
        (e: DragEvent): void => {
            if (mode !== "edit") {
                return;
            }
            const raw = e.dataTransfer.getData(PALETTE_DRAG_MIME);
            if (!raw) {
                return;
            }
            e.preventDefault();
            const drag = JSON.parse(raw) as PaletteDrag;
            // Types attach by dropping onto a node (data-node-id lookup, not geometry) - and only
            // into an EMPTY slot: types are immutable, an occupied slot must be cleared (✕) first.
            const targetId =
                e.target instanceof HTMLElement
                    ? (e.target
                          .closest("[data-node-id]")
                          ?.getAttribute("data-node-id") ?? null)
                    : null;
            const target = targetId
                ? editorRef.current?.getEventNode(targetId)
                : null;
            if (drag.category === "reward") {
                // Dropped on blank canvas or a virtual node it's a no-op, not a create form.
                if (target && drag.type && !target.rewardType) {
                    sendCommand(session, {
                        kind: "setRewardType",
                        threadUri: target.threadUri,
                        eventName: target.eventName,
                        value: drag.type,
                    });
                }
                return;
            }
            if (drag.category === "trigger" && target) {
                // Tactical triggers need their manifest-file form - no drop-on-node shortcut for them.
                if (
                    drag.type &&
                    !target.eventType &&
                    !TACTICAL_EVENT_TYPES.has(drag.type)
                ) {
                    sendCommand(session, {
                        kind: "setEventType",
                        threadUri: target.threadUri,
                        eventName: target.eventName,
                        value: drag.type,
                    });
                }
                return;
            }
            if (
                drag.category === "andJunction" ||
                drag.category === "orJunction"
            ) {
                // Local-only - no server command, no create form. Wiring it up is itself the gesture.
                const position =
                    editorRef.current?.toGraphPosition(e.clientX, e.clientY) ??
                    null;
                if (position) {
                    editorRef.current?.createStagingJunction(
                        position,
                        drag.category === "orJunction" ? "or" : "and",
                    );
                }
                return;
            }
            const position =
                editorRef.current?.toGraphPosition(e.clientX, e.clientY) ??
                null;
            if (!position) {
                return;
            }
            // Land/space tactical triggers still need the dedicated manifest-file form (their plot
            // file is mandatory and can't be filled in-node later); everything else drops as an
            // editable node straight onto the canvas - no toolbar form.
            if (drag.type && TACTICAL_EVENT_TYPES.has(drag.type)) {
                setCreateRequest({ ...drag, category: "tactical", position });
                return;
            }
            createEventAt(
                position,
                drag.category === "trigger" ? drag.type : null,
            );
        },
        [mode, createEventAt, session],
    );

    /**
     * A fresh state from the server. `replay` plays the delta steps before painting the final
     * state; a re-render of the graph passes false and only repaints, since those steps were
     * played already.
     */
    const applySimOverlay = useCallback(
        (state: StorySimStateDto | null, replay = true) => {
            simRef.current = state;
            setSimState(state);
            inFlightRef.current = null;
            setSimNotice(null);
            // A battle that has resolved takes no more ticks: play stops here rather than being
            // refused once per interval - and the moment the outcome lands, the galaxy takes the
            // reader back on the event the story goes on from, as the game returns to the galactic map.
            if (state?.outcome) {
                setPlayingBoth(false);
                if (state.scope && !resolvedOnceRef.current) {
                    resolvedOnceRef.current = true;
                    const target = galacticReturnNode(
                        simGraphRef.current.nodes,
                        simGraphRef.current.edges,
                        state.outcome,
                    );
                    if (target) {
                        post({
                            type: "revealScope",
                            nodeId: target,
                        });
                    }
                }
            } else {
                resolvedOnceRef.current = false;
            }
            const handle = editorRef.current;
            if (!state?.running) {
                session.simLastSeq = 0;
                setPlayingBoth(false);
                setSimSteps([]);
                simStepsRef.current = [];
                setSimSelection(null);
                handle?.resetSimVisuals();
                handle?.applyLifecycles(null);
                handle?.applyFireCounts(null);
                handle?.applyBattles(null);
                return;
            }
            const lifecycles = new Map(
                state.nodes.map((n) => [n.nodeId, n.lifecycle]),
            );
            const fireCounts = new Map(
                state.nodes.map((n) => [n.nodeId, n.fireCount]),
            );
            const nodeStates = new Map(state.nodes.map((n) => [n.nodeId, n]));
            const breakpoints = new Set(state.breakpoints);
            // Every state, not only a rebuild: the lens effect can run before the editor exists, and
            // the overview must dim from the first state on. Measured: without this the zoomed-out
            // view drew every unreached event at full strength while the detail view greyed it.
            handle?.setSimLenses(simLensesRef.current);
            // Play pauses itself only where the clock cannot go on: a breakpoint, or nothing left for
            // the clock alone to change. Not on a new decision - on a real campaign one arms nearly
            // every tick (measured on Underworld: play stopped after each tick and read as broken),
            // and stopping there is what run-to-decision is for.
            const waiting =
                state.interventions.length > 0 &&
                (state.clockPending ?? 1) === 0;
            // The decision the story hangs on (simModel.hangingDecision): a pending or starting battle
            // whatever the clock still owes, else - once the clock has nothing left - the decision
            // armed last. It opens beside the dock with its node in view the moment it becomes that
            // decision, and not again while it stays so: a dialog the reader closed stays closed until
            // the story hangs on something else.
            // A decision's dialog closes once the decision is answered - by its own answer, or by a
            // battle's outcome landing - rather than staying up with nothing left to answer.
            if (
                simSelectionRef.current &&
                selectionAnswered(simSelectionRef.current, state)
            ) {
                setSimSelection(null);
            }
            const battleDecision = state.interventions.find(
                (i) => i.kind === "battle",
            );
            const hang =
                battleDecision ??
                (waiting
                    ? hangingDecision(state.interventions, simStepsRef.current)
                    : null);
            const hangId = hang?.nodeId ?? null;
            if (hangId && hangId !== hangRef.current) {
                const current = simSelectionRef.current;
                if (!(
                    current?.kind === "decision" && current.nodeId === hangId
                )) {
                    setSimSelection({ kind: "decision", nodeId: hangId });
                    editorRef.current?.centerNode(hangId);
                }
            }
            hangRef.current = hangId;
            if (state.haltedAt || waiting) {
                // Remember that it was the wait, not the reader, that stopped play: an answer resumes it.
                if (playingRef.current && !state.haltedAt) {
                    pausedForWaitRef.current = true;
                }
                setPlayingBoth(false);
            } else if (
                answeredRef.current &&
                shouldResumeAfterAnswer({
                    autoResume: autoResumeRef.current,
                    pausedForWait: pausedForWaitRef.current,
                    stillWaiting: waiting,
                    halted: !!state.haltedAt,
                })
            ) {
                pausedForWaitRef.current = false;
                setPlayingBoth(true);
            }
            answeredRef.current = false;
            if (!handle) {
                session.simLastSeq = state.totalSteps;
                return;
            }
            // The battles' standing is the galactic session's word, whole every time.
            handle.applyBattles(state.battles ?? null);
            if (!replay) {
                // The graph was rebuilt under the simulation: paint everything the server's state says,
                // paths taken included, from the whole trace seen so far.
                handle.setSimLenses(simLensesRef.current);
                handle.applyLifecycles(lifecycles);
                handle.applyFireCounts(fireCounts);
                handle.applySimMarks(nodeStates, breakpoints);
                handle.applyFlow(simStepsRef.current);
                return;
            }
            // A rewind (seek, restart) hands back the trace from the top: repaint from nothing.
            const rewind =
                state.totalSteps < session.simLastSeq ||
                state.steps.some((s) => s.seq < session.simLastSeq);
            const fresh = session.simLastSeq === 0;
            const delta = rewind
                ? state.steps
                : state.steps.filter((s) => s.seq >= session.simLastSeq);
            session.simLastSeq = state.totalSteps;
            // The trace panel shows the whole record; each response carries only the steps after the
            // last one played, so they accumulate here and a rewind starts the record over.
            setSimSteps((prev) => {
                const next =
                    rewind || fresh ? [...state.steps] : [...prev, ...delta];
                simStepsRef.current = next;
                return next;
            });
            const tickMs =
                fresh || rewind || prefersReducedMotion()
                    ? 0
                    : Math.min(600, paceIntervalMs(paceRef.current) * 0.6);
            playQueueRef.current = playQueueRef.current
                .then(() => {
                    if (rewind) {
                        handle.resetSimVisuals();
                    }
                    return handle.playSimSteps(delta, tickMs);
                })
                .then(() => {
                    // The state is authoritative; playback only staged the way there.
                    handle.applyLifecycles(lifecycles);
                    handle.applyFireCounts(fireCounts);
                    handle.applySimMarks(nodeStates, breakpoints);
                })
                .catch(() => undefined);
        },
        [post, session, setPlayingBoth],
    );
    applySimOverlayRef.current = applySimOverlay;

    // The transport timer: while playing in pulse or custom pace, request one tick per interval,
    // never more than one in flight. A response that never comes (an error dialog took it)
    // releases the slot after a few seconds so the timer cannot wedge.
    useEffect(() => {
        if (!playing || pace.mode === "step") {
            return;
        }
        const requestTick = (): void => {
            const now = Date.now();
            if (
                inFlightRef.current !== null &&
                now - inFlightRef.current < 5000
            ) {
                return;
            }
            inFlightRef.current = now;
            simRequest(session, "tick", { count: 1 });
        };
        requestTick();
        const id = setInterval(requestTick, paceIntervalMs(pace));
        return () => clearInterval(id);
    }, [playing, pace, session, simRequest]);

    // Every request the dock can make. Built once: the callbacks read refs, so a re-render of the
    // dock never has to wait for a new object.
    const simActions = useMemo<SimActions>(
        () => ({
            playPause: () => {
                if (paceRef.current.mode === "step") {
                    simRequest(session, "tick", { count: 1 });
                    return;
                }
                setPlayingBoth(!playingRef.current);
            },
            tick: () => {
                setPlayingBoth(false);
                simRequest(session, "tick", { count: 1 });
            },
            back: () => {
                setPlayingBoth(false);
                const tick = simRef.current?.tick ?? 0;
                if (tick > 0) {
                    sendSim("seek", { tick: tick - 1 });
                }
            },
            restart: () => {
                setPlayingBoth(false);
                sendSim("seek", { tick: 0 });
            },
            runToDecision: () => {
                setPlayingBoth(false);
                simRequest(session, "runToDecision");
            },
            satisfy: (nodeId) => {
                answeredRef.current = true;
                simRequest(session, "satisfyTrigger", { nodeId });
            },
            // Ruling a listener out answers the wait as much as firing it does; reconsidering does not.
            ruleOut: (nodeId, ruledOut) => {
                if (ruledOut) {
                    answeredRef.current = true;
                }
                simRequest(session, "ruleOut", { nodeId, ruledOut });
            },
            world: (change) => {
                answeredRef.current = true;
                simRequest(session, "world", { change });
            },
            // The battle's own panel, straight into Simulation when the reader is entering it; the
            // resolution names the battle, and the answer is this panel's own scope.
            openBattle: (battleKey, label, simulate) =>
                post({
                    type: "openScope",
                    scope: battleKey,
                    label,
                    simulate,
                }),
            resolveBattle: (battleKey, won, picks) => {
                answeredRef.current = true;
                simRequest(session, "resolveBattle", {
                    battle: battleKey,
                    won,
                    flags: picks?.length ? [...picks] : undefined,
                });
            },
            retryBattle: (battleKey) => {
                simRequest(session, "retryBattle", { battle: battleKey });
            },
            luaNotify: (id) => {
                answeredRef.current = true;
                simRequest(session, "luaNotify", { id });
            },
            setFlag: (flag, value) => {
                answeredRef.current = true;
                simRequest(session, "setFlag", { flag, value });
            },
            setBreakpoints: (nodeIds, onConditionalGates) =>
                sendSim("breakpoints", { nodeIds, onConditionalGates }),
            setMediaCompletes: (on) =>
                sendSim("options", { assumeMediaCompletes: on }),
            centerNode: (nodeId) => editorRef.current?.centerNode(nodeId),
            copy: (text) => post({ type: "copy", text }),
        }),
        [post, sendSim, session, setPlayingBoth, simRequest],
    );

    const fetchGraph = useCallback(
        (next: FilterState) => {
            filtersRef.current = next;
            // Node bodies render through rete's portal pipeline, where App state is out of reach, so the
            // active filter reaches their menus through the session, as the mode does.
            session.reachable = {
                from: next.reachableFrom,
                direction: next.reachableDirection,
            };
            setFiltersState(next);
            fullRenderRef.current = true;
            post({ type: "fetch", filters: next });
        },
        [post, session],
    );

    /** Runs setGraph, keeping the canvas covered for the duration of a full rebuild's auto-arrange. */
    const runSetGraph = useCallback(
        (
            handle: EditorHandle,
            g: {
                nodes: StoryGraphNodeDto[];
                edges: StoryGraphEdgeDto[];
                layout: StoryLayoutEntryDto[];
                full: boolean;
            },
        ) => {
            if (g.full) {
                setLayouting(true);
            }
            graphSettledRef.current = false;
            // Re-apply staged edits once the (re)built graph settles, so a reconcile never reverts them.
            const done = handle
                .setGraph(g.nodes, g.edges, g.layout, g.full)
                .then(() => session.reapplyStaged())
                .then(() => {
                    // A running simulation is painted over the settled graph, not over the one that
                    // was there when its last state arrived - a filter or relayout replaces the nodes.
                    if (simRef.current?.running) {
                        applySimOverlayRef.current?.(simRef.current, false);
                    }
                })
                .then(() => {
                    graphSettledRef.current = true;
                    // A jump parked by a problem click or a portal, now that its node is mounted and
                    // centreable.
                    const queued = pendingJumpRef.current;
                    if (queued === null) {
                        return;
                    }
                    pendingJumpRef.current = null;
                    handle.centerNode(queued);
                });
            if (g.full) {
                void done.finally(() => setLayouting(false));
            }
        },
        [session],
    );

    const applyGraph = useCallback(
        (
            nodes: StoryGraphNodeDto[],
            edges: StoryGraphEdgeDto[],
            layout: StoryLayoutEntryDto[],
            full: boolean,
            facets: { branches?: string[]; threads?: string[] } = {},
        ) => {
            // Both lists describe the campaign, not this filtered result - see facetList. The thread
            // list is not a filter, it backs the picker for placing a NEW event, which likewise has to
            // be able to target a thread the current filter is hiding.
            setBranches(
                facetList(
                    facets.branches,
                    nodes.map((n) => n.branch),
                    filtersRef.current.branch,
                ),
            );
            setBranchesKnown(true);
            setThreads(
                facetList(
                    facets.threads,
                    nodes.map((n) => n.threadUri),
                    "",
                ),
            );
            // A graph with nothing of this project's own in it cannot be edited at all, and the switch
            // has to say so BEFORE anything is dragged onto the canvas - disabling the fields on each
            // node still leaves the canvas taking drops.
            setEditBlockedBy(editModeBlockedBy(nodes));
            if (!nodes.length) {
                setStatus(l10n.t("No events match the current filters."));
                return;
            }
            setStatus(null);
            const handle = editorRef.current;
            if (handle) {
                pendingGraphRef.current = null;
                runSetGraph(handle, { nodes, edges, layout, full });
            } else {
                pendingGraphRef.current = { nodes, edges, layout, full };
            }
        },
        [runSetGraph],
    );

    useChannelMessages<StoryGraphToWebview>(host, (msg) => {
        switch (msg.type) {
            case "schema": {
                session.typeNotes.clear();
                for (const [name, notes] of Object.entries(
                    (msg.typeNotes as
                        Record<string, StoryNote[]> | undefined) ?? {},
                )) {
                    session.typeNotes.set(name, notes);
                }
                setEventTypes((msg.eventTypes as string[] | undefined) ?? []);
                setRewardTypes((msg.rewardTypes as string[] | undefined) ?? []);
                setEventTypeLabels(
                    new Map(
                        Object.entries(
                            (msg.eventTypeLabels as
                                Record<string, string> | undefined) ?? {},
                        ),
                    ),
                );
                setRewardTypeLabels(
                    new Map(
                        Object.entries(
                            (msg.rewardTypeLabels as
                                Record<string, string> | undefined) ?? {},
                        ),
                    ),
                );
                setEventTypeDocs(
                    new Map(
                        Object.entries(
                            (msg.eventTypeDocs as
                                Record<string, TypeDoc> | undefined) ?? {},
                        ),
                    ),
                );
                setRewardTypeDocs(
                    new Map(
                        Object.entries(
                            (msg.rewardTypeDocs as
                                Record<string, TypeDoc> | undefined) ?? {},
                        ),
                    ),
                );
                // EventNodeView is rendered by rete's own portal pipeline, not as an App
                // child, so it can't receive these as React props - they are kept on the
                // session (eventTypeParams, rewardTypeParams) for that reason.
                session.eventTypeParams.clear();
                for (const [name, params] of Object.entries(
                    (msg.eventTypeParams as
                        Record<string, StoryParamSchemaDto[]> | undefined) ??
                        {},
                )) {
                    session.eventTypeParams.set(name, params);
                }
                session.rewardTypeParams.clear();
                for (const [name, params] of Object.entries(
                    (msg.rewardTypeParams as
                        Record<string, StoryParamSchemaDto[]> | undefined) ??
                        {},
                )) {
                    session.rewardTypeParams.set(name, params);
                }
                editorRef.current?.refreshMode(); // param schema changed → row counts may have too
                break;
            }
            case "graph": {
                // A preview (staged structural change) always patches in place - never re-layout,
                // so the viewport and node positions stay put - and must not consume a pending
                // full render queued by a real fetch/filter change.
                const full = msg.preview ? false : fullRenderRef.current;
                if (!msg.preview) {
                    fullRenderRef.current = false;
                }
                const graphNodes =
                    (msg.nodes as StoryGraphNodeDto[] | undefined) ?? [];
                setScope(
                    typeof msg.scope === "string" && msg.scope
                        ? msg.scope
                        : null,
                );
                // Big campaigns render hundreds of full form nodes - collapse the Trigger and
                // Reward sections by default past a threshold so first paint (and every later
                // measure) touches far less DOM. Only seeds nodes with no explicit choice yet,
                // so a user's expand/collapse persists across refreshes. Must run BEFORE the
                // graph is applied - buildFull reads collapse state when it measures heights.
                if (graphNodes.length > LARGE_GRAPH_NODE_COUNT) {
                    for (const dto of graphNodes) {
                        if (dto.kind === "Event") {
                            session.foldByDefault(dto.id);
                        }
                    }
                }
                setGraphNodeIds(new Set(graphNodes.map((n) => n.id)));
                simGraphRef.current = {
                    nodes: graphNodes,
                    edges: (msg.edges as StoryGraphEdgeDto[] | undefined) ?? [],
                };
                setSimGraphVersion((v) => v + 1);
                // The stored corners, before the graph is applied: the build hands each
                // connection its own as it creates it.
                session.takeWaypoints(
                    (msg.waypoints as StoryLayoutEdgeDto[] | undefined) ?? [],
                    (msg.edges as StoryGraphEdgeDto[] | undefined) ?? [],
                    !msg.preview,
                );
                // Colours follow the CAMPAIGN's branches, so a filter leaves them alone. Set
                // before the graph is applied: the build reads the assignment as it goes.
                const campaignBranches = facetList(
                    msg.branches as string[] | undefined,
                    graphNodes.map((n) => n.branch),
                    filtersRef.current.branch,
                );
                const coloursMoved =
                    campaignBranches.join("\n") !==
                    session.branchColourList.join("\n");
                if (coloursMoved) {
                    session.branchColourList = campaignBranches;
                    session.branchColourOf = branchColours(campaignBranches);
                }
                setBranchEntries(branchKey(graphNodes, session.branchColourOf));
                applyGraph(
                    graphNodes,
                    (msg.edges as StoryGraphEdgeDto[] | undefined) ?? [],
                    (msg.layout as StoryLayoutEntryDto[] | undefined) ?? [],
                    full,
                    {
                        branches: msg.branches as string[] | undefined,
                        threads: msg.threads as string[] | undefined,
                    },
                );
                // A full build repaints everything anyway; a patch keeps nodes that were
                // rendered in the old slots.
                if (coloursMoved && !full) {
                    editorRef.current?.repaintBranchColours();
                }
                // A running simulation keeps painting its lifecycles over fresh renders.
                if (simRef.current?.running) {
                    applySimOverlay(simRef.current, false);
                }
                break;
            }
            case "simState":
                applySimOverlay((msg.state as StorySimStateDto | null) ?? null);
                break;
            case "simError":
                // The server refused the command: the slot is free, play stops - the next
                // tick would be refused the same way - and the dock says why until the next
                // state arrives.
                inFlightRef.current = null;
                setPlayingBoth(false);
                setSimNotice(String(msg.message ?? ""));
                break;
            case "simChanged":
                simRequest(session, "getState");
                break;
            case "enterMode":
                // A battle entered from the galactic simulation opens into its own session.
                if (
                    msg.mode === "simulate" ||
                    msg.mode === "edit" ||
                    msg.mode === "view"
                ) {
                    doSwitchMode(msg.mode);
                }
                break;
            case "centerNode": {
                // A portal's landing spot. Outside the current filter the node was never sent,
                // so the filter goes and the jump waits for the fuller graph; mid-build it waits
                // for the nodes to mount; otherwise it goes straight to the editor.
                const id = String(msg.nodeId ?? "");
                if (!id) {
                    break;
                }
                const inView = new Set(
                    simGraphRef.current.nodes.map((n) => n.id),
                );
                if (resolveProblemJump(id, inView) === "unfilter") {
                    pendingJumpRef.current = id;
                    setNameDraft("");
                    fetchGraph({ ...EMPTY_FILTERS });
                } else if (!graphSettledRef.current) {
                    pendingJumpRef.current = id;
                } else {
                    editorRef.current?.centerNode(id);
                }
                break;
            }
            case "diagnostics": {
                const diags =
                    (msg.diagnostics as StoryDiagnosticDto[] | undefined) ?? [];
                // Repaint only the nodes whose marker set actually changed (union of before
                // and after), not every node - a whole-graph refreshMode() here was a real
                // hitch on large campaigns.
                const affected = new Set<string>(
                    session.nodeDiagnostics.keys(),
                );
                session.nodeDiagnostics.clear();
                for (const d of diags) {
                    if (!d.nodeId) {
                        continue;
                    }
                    const list = session.nodeDiagnostics.get(d.nodeId) ?? [];
                    list.push(d);
                    session.nodeDiagnostics.set(d.nodeId, list);
                    affected.add(d.nodeId);
                }
                setProblems(diags);
                setValidated(true); // a validation run just completed
                setCheckFailure(msg.error ?? null);
                // Validate is the only source of diagnostics now - auto-open the bottom panel
                // when there's something to show (clean run just greens the Validate button). A
                // run that failed says so there, and the button asks again.
                setShowProblems(diags.length > 0 || !!msg.error);
                editorRef.current?.repaintNodes(affected);
                break;
            }
            case "invalidate":
                post({
                    type: "fetch",
                    filters: filtersRef.current,
                });
                break;
            case "workspaceSettings":
                setShowThreadLanes(msg.showThreadLanes === true);
                setShowChapterLanes(msg.showChapterLanes === true);
                break;
            case "canvasView":
                setShowGrid(msg.grid !== false);
                break;
            case "simulationView":
                simulationKnownRef.current = true;
                paceRef.current = msg.view.pace;
                setPaceState(msg.view.pace);
                setAutoResumeState(msg.view.autoResume);
                setSimLensesState(msg.view.lenses);
                if (msg.carried) {
                    retireLegacySimulation();
                }
                break;
            case "simulatorSetting":
                setSimulator(msg.on);
                break;
            case "typeNames":
                setTypeNames(typeNameMode(msg.mode));
                break;
            case "confirmStageResult":
                if (msg.proceed) {
                    session.stage(msg.payload as Record<string, unknown>);
                }
                break;
            case "saveResult":
                setSaving(false);
                // Success clears the queue; the server's storyGraphChanged then reconciles the
                // graph to committed truth. Failure keeps the queue - the panel surfaced the
                // error and named the offending change, so the user can fix and re-save.
                if (msg.success) {
                    session.clearPending();
                    // A successful save returns to View mode (a dirty-exit save targets whatever
                    // mode the user was switching to - View or Simulate).
                    doSwitchMode(pendingModeAfterSave.current ?? "view");
                    pendingModeAfterSave.current = null;
                } else {
                    pendingModeAfterSave.current = null; // save failed → stay in Edit to fix it
                }
                break;
            case "dirtyExitChoice": {
                const next = msg.next as EditorMode;
                if (msg.choice === "save") {
                    pendingModeAfterSave.current = next; // switch once the save lands
                    saveEdits();
                } else if (msg.choice === "discard") {
                    session.clearPending();
                    // Staged edits were local-only - re-fetch to drop them and show committed state.
                    post({
                        type: "fetch",
                        filters: filtersRef.current,
                    });
                    doSwitchMode(next);
                }
                // 'cancel' → stay in Edit with the queue intact
                break;
            }
            case "error":
                setStatus(l10n.t("Warning: {0}", String(msg.message)));
                break;
        }
    });
    useEffect(() => {
        const simulation = readLegacySimulation();
        post({ type: "ready", ...(simulation && { simulation }) });
    }, [post]);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) {
            return;
        }
        let disposed = false;
        let handle: EditorHandle | null = null;
        void createEditor(container, bus, session, {
            node: StoryNodeView,
            connection: StoryConnectionView,
            socket: StorySocketView,
        }).then((created) => {
            if (disposed) {
                created.destroy();
                return;
            }
            handle = created;
            editorRef.current = created;
            session.attach(created);
            const pending = pendingGraphRef.current;
            if (pending) {
                pendingGraphRef.current = null;
                runSetGraph(created, pending);
            }
        });
        return () => {
            disposed = true;
            editorRef.current = null;
            session.attach(null);
            handle?.destroy();
        };
    }, [runSetGraph, bus, session]);

    const setFilter = (patch: Partial<FilterState>): void =>
        fetchGraph({ ...filtersRef.current, ...patch });

    // Applies the typed filter once it has settled. Guarded against re-applying what is already the
    // active filter, which is what `clearFilters` and the first render would otherwise do.
    const settledName = useDebounced(nameDraft, GRAPH_FILTER_DEBOUNCE_MS);
    useEffect(() => {
        if (settledName === filtersRef.current.nameFilter) {
            return;
        }
        setFilter({ nameFilter: settledName });
        // eslint-disable-next-line react-hooks/exhaustive-deps -- setFilter reads the filter REF rather than state, so the settled text is the only dependency.
    }, [settledName]);

    /** Where the pinned filters rest: at their pins where this graph has the value, at nothing otherwise. */
    const resting = restingGraphFilters(pins.at, {
        branch: branches,
        lifecycle: LIFECYCLES,
        plotState: PLOT_STATES,
    });

    // The graph opens at its pins: once, when they and the campaign's branches are known, and only
    // while nothing has been filtered yet.
    useEffect(() => {
        if (!pins.loaded || !branchesKnown || pinsApplied.current) {
            return;
        }
        pinsApplied.current = true;
        const now = filtersRef.current;
        const untouched = !awayFromRest(now, {
            branch: "",
            lifecycle: "",
            plotState: "",
        });
        if (untouched && awayFromRest(now, resting)) {
            fetchGraph({ ...now, ...resting });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- What the graph rests at by its three values: the object is new on every render.
    }, [
        pins.loaded,
        branchesKnown,
        resting.branch,
        resting.lifecycle,
        resting.plotState,
    ]);

    const clearFilters = (): void => {
        setNameDraft("");
        // The mode stays: it is how the reader types patterns, not something that narrows the graph.
        fetchGraph({
            ...EMPTY_FILTERS,
            ...resting,
            nameFilterMode: filtersRef.current.nameFilterMode,
        });
    };
    const toggleLane = (which: "thread" | "chapter"): void => {
        const nextThread =
            which === "thread" ? !showThreadLanes : showThreadLanes;
        const nextChapter =
            which === "chapter" ? !showChapterLanes : showChapterLanes;
        setShowThreadLanes(nextThread);
        setShowChapterLanes(nextChapter);
        post({
            type: "setLanePref",
            showThreadLanes: nextThread,
            showChapterLanes: nextChapter,
        });
    };

    // Validate button reads out validation health (codicon name; coloured via sev-* class):
    // unvalidated (stale/never run) beats error beats warning beats clean. The precedence and the
    // glyph mapping are shared with the localisation editor's Validate tag so the two controls mean
    // the same thing - two copies of this rule drifted apart once already.
    /**
     * What "in this view" means here: the node is in the graph the server sent back.
     *
     * A finding that names no node - a malformed manifest, an unresolved plot entry - is about a
     * FILE and no graph filter can bring it into view, so it is always kept. Undefined until the
     * first graph arrives, which is how the panel knows not to filter yet.
     */
    const problemInView = useMemo(
        () =>
            graphNodeIds === null
                ? undefined
                : (p: StoryDiagnosticDto) =>
                      !p.nodeId || graphNodeIds.has(p.nodeId),
        [graphNodeIds],
    );

    const problemView = useMemo(
        () => filterProblems(problems, problemInView, showAllProblems),
        [problems, problemInView, showAllProblems],
    );

    // The badge follows what is ON SCREEN, so it agrees with the table under it. What stops that
    // reading as all-clear over a hidden error is the panel's own "n of m" and its filter chip.
    const severity =
        checkFailure !== null
            ? "failed"
            : !validated
              ? "unvalidated"
              : worstSeverity(problemView.shown);
    const [modalLayer, setModalLayer] = useState<HTMLElement | null>(null);

    const page = (
        <ModalLayerContext.Provider value={modalLayer}>
            <Shell
                data-story-graph=""
                className={
                    mode === "simulate"
                        ? [
                              simLenses.activeOnly ? "lens-active-only" : "",
                              simLenses.hideFlow ? "lens-hide-flow" : "",
                              simLenses.hideLua ? "lens-hide-lua" : "",
                          ]
                              .filter((c) => c)
                              .join(" ")
                        : undefined
                }
            >
                <GraphStyle />
                <svg
                    width="0"
                    height="0"
                    style={{ position: "absolute" }}
                    aria-hidden="true"
                >
                    <defs>
                        <marker
                            id="story-arrow"
                            viewBox="0 0 10 10"
                            refX="9"
                            refY="5"
                            markerWidth="6"
                            markerHeight="6"
                            orient="auto-start-reverse"
                        >
                            <path
                                d="M 0 0 L 10 5 L 0 10 z"
                                fill="var(--colour-data-neutral)"
                            />
                        </marker>
                    </defs>
                </svg>
                {rewardDrop && mode === "edit"
                    ? (() => {
                          const options = editorRef.current?.rewardOptions(
                              rewardDrop.sourceId,
                          );
                          return options ? (
                              <RewardDropList
                                  options={options}
                                  at={rewardDrop}
                                  onClose={closeRewardDrop}
                                  onPick={(target) => {
                                      const handle = editorRef.current;
                                      handle?.linkReward(
                                          rewardDrop.sourceId,
                                          target.position,
                                          target.value,
                                      );
                                      handle?.centerNode(target.node.id);
                                      closeRewardDrop();
                                  }}
                                  onCreate={(target) => {
                                      createForReward(
                                          options.source,
                                          target,
                                          rewardDrop,
                                      );
                                      closeRewardDrop();
                                  }}
                              />
                          ) : null;
                      })()
                    : null}
                {createRequest &&
                createRequest.category === "tactical" &&
                mode === "edit" ? (
                    <TacticalCreateBar
                        key={`tactical:${createRequest.type ?? ""}`}
                        threads={threads}
                        initialType={createRequest.type}
                        initialThread={createRequest.reward?.threadUri}
                        onCreate={(threadUri, newName, value, file) => {
                            if (createRequest.position) {
                                editorRef.current?.presetPosition(
                                    threadUri,
                                    newName,
                                    createRequest.position,
                                );
                            }
                            sendCommand(session, {
                                kind: "createTacticalAttachment",
                                threadUri,
                                newName,
                                value,
                                file,
                            });
                            // Made from a reward's wire: the reward names the new battle's plot file.
                            if (createRequest.reward) {
                                editorRef.current?.linkReward(
                                    createRequest.reward.sourceId,
                                    createRequest.reward.position,
                                    file,
                                );
                            }
                            setCreateRequest(null);
                        }}
                        onClose={() => setCreateRequest(null)}
                    />
                ) : null}
                <PageToolbar
                    save={{
                        title: l10n.t(
                            "Save - write all staged changes to the XML files",
                        ),
                        pending: pendingCount,
                        disabled:
                            mode !== "edit" || pendingCount === 0 || saving,
                        disabledReason:
                            mode !== "edit"
                                ? l10n.t("Save - Edit mode only")
                                : saving
                                  ? l10n.t(
                                        "Save - writing the staged changes now",
                                    )
                                  : l10n.t("Save - nothing is staged"),
                        onSave: saveEdits,
                    }}
                    discard={{
                        title: l10n.t("Discard - drop all staged changes"),
                        disabled:
                            mode !== "edit" || pendingCount === 0 || saving,
                        disabledReason:
                            mode !== "edit"
                                ? l10n.t("Discard - Edit mode only")
                                : saving
                                  ? l10n.t(
                                        "Discard - writing the staged changes now",
                                    )
                                  : l10n.t("Discard - nothing is staged"),
                        onDiscard: discardEdits,
                    }}
                    verdict={
                        <SeverityTag
                            severity={severity}
                            count={problems.length}
                            title={
                                severity === "failed"
                                    ? validateTitle("failed", 0, 0)
                                    : l10n.t(
                                          "Validate - check the story for problems (opens the panel below)",
                                      )
                            }
                            onClick={() => {
                                validateEdits();
                            }}
                        />
                    }
                />
                <div className="body">
                    <div className="canvas-column">
                        <div className="canvas-area">
                            {/* Screen-space canvases behind the nodes (.canvas is z-index 1), redrawn on pan/zoom. */}
                            <SwimlaneCanvas
                                getHandle={() => editorRef.current}
                                showThread={showThreadLanes && scope === null}
                                showChapter={showChapterLanes}
                                showGrid={showGrid}
                            />
                            <LodOverview getHandle={() => editorRef.current} />
                            <FlowOverlay
                                getHandle={() => editorRef.current}
                                hidden={simLenses.hideFlow}
                            />
                            <div
                                className="canvas"
                                ref={containerRef}
                                onDragOver={onCanvasDragOver}
                                onDrop={onCanvasDrop}
                            />
                            {status || layouting ? (
                                <p className="status">
                                    {status ?? l10n.t("Arranging layout...")}
                                </p>
                            ) : null}
                            {/* The canvas's lower right corner: the event filter, and the colour key on
                        a corner plate like the preview's stage controls. After the status cover, so
                        both can still be used while a layout runs. */}
                            <div className="canvas-foot">
                                {note ? (
                                    <CanvasNote
                                        note={note}
                                        onDone={clearNote}
                                    />
                                ) : null}
                                <GraphFilterPlate
                                    filters={filters}
                                    draft={nameDraft}
                                    onDraft={setNameDraft}
                                    onFilter={setFilter}
                                    onReset={clearFilters}
                                    resting={resting}
                                    pins={pins}
                                    branches={branches}
                                    lifecycles={LIFECYCLES}
                                    plotStates={PLOT_STATES}
                                />
                                <div className="stage-chrome key-corner">
                                    <IconButton
                                        icon="details"
                                        title={l10n.t("Colour key")}
                                        className={
                                            colourKeyOpen ? "active" : undefined
                                        }
                                        expanded={colourKeyOpen}
                                        ref={colourKeyPill}
                                        onClick={() =>
                                            setColourKeyOpen((open) => !open)
                                        }
                                    />
                                </div>
                            </div>
                            {colourKeyOpen ? (
                                <ColourKeyFlyout
                                    anchor={colourKeyPill}
                                    branches={branchEntries}
                                    onClose={() => setColourKeyOpen(false)}
                                />
                            ) : null}
                            {/* The simulation's view toggles, top-left, where the preview keeps its own. */}
                            {mode === "simulate" && simState?.running ? (
                                <SimViewToggles
                                    lenses={simLenses}
                                    traceOpen={showTrace}
                                    setLenses={setSimLenses}
                                    setTraceOpen={setShowTrace}
                                />
                            ) : null}
                            {/* A simulation row's detail, beside the dock rather than unfolded inside it. */}
                            {mode === "simulate" &&
                            simState?.running &&
                            simSelection ? (
                                <SimFlyout
                                    key={simGraphVersion}
                                    state={simState}
                                    selection={simSelection}
                                    graph={simGraphRef.current}
                                    labelOf={labelOf}
                                    actions={simActions}
                                    onSelect={setSimSelection}
                                    onClose={() => setSimSelection(null)}
                                />
                            ) : null}
                            {/* A type's documentation, beside the dock rather than unfolded inside the
                        palette. Only in Edit mode: the palette is the one place it opens from. */}
                            {mode === "edit" && typeInfo ? (
                                <TypeInfoFlyout
                                    info={typeInfo}
                                    names={{
                                        mode: typeNames,
                                        labels:
                                            typeInfo.category === "trigger"
                                                ? eventTypeLabels
                                                : rewardTypeLabels,
                                    }}
                                    doc={(typeInfo.category === "trigger"
                                        ? eventTypeDocs
                                        : rewardTypeDocs
                                    ).get(typeInfo.type)}
                                    params={
                                        (typeInfo.category === "trigger"
                                            ? session.eventTypeParams
                                            : session.rewardTypeParams
                                        ).get(typeInfo.type) ?? []
                                    }
                                    onClose={() => setTypeInfo(null)}
                                />
                            ) : null}
                        </div>
                        <div className="bottom-panels">
                            {showProblems &&
                            (problems.length || checkFailure !== null) ? (
                                <ProblemsBar
                                    problems={problemView.shown}
                                    total={problems.length}
                                    failure={
                                        checkFailure === null
                                            ? null
                                            : {
                                                  reason: checkFailure,
                                                  onRetry: validateEdits,
                                              }
                                    }
                                    viewFilter={{
                                        label: l10n.t(
                                            "Show Only Problems in View",
                                        ),
                                        on:
                                            !showAllProblems &&
                                            problemView.filterable,
                                        enabled: problemView.filterable,
                                        onToggle: () =>
                                            setShowAllProblems((open) => !open),
                                    }}
                                    onJump={(id) => {
                                        // Centring on a node the server filtered out is a no-op, so a
                                        // problem from outside the view clears the filter and jumps when
                                        // the fuller graph lands.
                                        if (
                                            resolveProblemJump(
                                                id,
                                                graphNodeIds,
                                            ) === "unfilter"
                                        ) {
                                            pendingJumpRef.current = id;
                                            clearFilters();
                                            return;
                                        }
                                        editorRef.current?.centerNode(id);
                                    }}
                                    onClose={() => setShowProblems(false)}
                                />
                            ) : null}
                            {mode === "simulate" &&
                            simState?.running &&
                            showTrace ? (
                                <TracePanel
                                    state={simState}
                                    steps={simSteps}
                                    labelOf={labelOf}
                                    actions={simActions}
                                    onClose={() => setShowTrace(false)}
                                />
                            ) : null}
                        </div>
                    </div>
                    <RightDock
                        memoKey="storyGraph.dock"
                        headerHoldsDial
                        initialWidth={300}
                        minWidth={210}
                        maxWidth={520}
                        header={
                            <>
                                <RotaryModeSwitch
                                    mode={mode}
                                    modes={modes}
                                    onSelect={switchMode}
                                />
                            </>
                        }
                        content={
                            <>
                                {mode === "edit" ? (
                                    <NodePalette
                                        eventTypes={eventTypes}
                                        rewardTypes={rewardTypes}
                                        eventNames={{
                                            mode: typeNames,
                                            labels: eventTypeLabels,
                                        }}
                                        rewardNames={{
                                            mode: typeNames,
                                            labels: rewardTypeLabels,
                                        }}
                                        eventDocs={eventTypeDocs}
                                        rewardDocs={rewardTypeDocs}
                                        info={typeInfo}
                                        onInfo={setTypeInfo}
                                    />
                                ) : null}
                                {mode === "simulate" && simState?.running ? (
                                    <SimInventory
                                        state={simState}
                                        selection={simSelection}
                                        labelOf={labelOf}
                                        actions={simActions}
                                        onSelect={setSimSelection}
                                    />
                                ) : null}
                                {mode === "simulate" && !simState?.running ? (
                                    <div className="dock-hint">
                                        {l10n.t("Starting simulation...")}
                                    </div>
                                ) : null}
                                {mode === "view" ? (
                                    <div className="dock-hint">
                                        {l10n.t(
                                            "Read-only. Switch to Edit to change the story, or Simulation to run it forward.",
                                        )}
                                    </div>
                                ) : null}
                            </>
                        }
                        overview={
                            <>
                                {/* In Simulation the foot is the tick transport - the preview's player with
                            ticks for frames - above the view controls every mode has. */}
                                {mode === "simulate" && simState?.running ? (
                                    <SimTransport
                                        state={simState}
                                        pace={pace}
                                        playing={playing}
                                        setPace={setPace}
                                        actions={simActions}
                                        labelOf={labelOf}
                                        notice={simNotice}
                                        autoResume={autoResume}
                                        setAutoResume={setAutoResume}
                                        onSelect={(selection) => {
                                            setSimSelection(selection);
                                            // The readout names an event; show it too, as a row press does.
                                            if (
                                                selection.kind === "node" ||
                                                selection.kind === "decision"
                                            ) {
                                                simActions.centerNode(
                                                    selection.nodeId,
                                                );
                                            }
                                        }}
                                    />
                                ) : null}
                                <div className="overview-mid">
                                    <Minimap
                                        getHandle={() => editorRef.current}
                                        showThreads={
                                            showThreadLanes && scope === null
                                        }
                                    />
                                    {/* The canvas tools over the minimap: how close, how framed and
                                    how laid out on its lower-right corner, what is drawn behind the
                                    nodes on its right edge. */}
                                    <div
                                        className="tool-plate canvas-pill zoom"
                                        role="toolbar"
                                        aria-label={l10n.t("Zoom and layout")}
                                    >
                                        <IconButton
                                            icon="zoomOut"
                                            title={l10n.t("Zoom out")}
                                            onClick={() => {
                                                const handle =
                                                    editorRef.current;
                                                handle?.zoomTo(
                                                    stepZoom(
                                                        handle.zoomLevel(),
                                                        -1,
                                                    ),
                                                );
                                            }}
                                        />
                                        <CanvasZoomReadout
                                            getHandle={() => editorRef.current}
                                        />
                                        <IconButton
                                            icon="zoomIn"
                                            title={l10n.t("Zoom in")}
                                            onClick={() => {
                                                const handle =
                                                    editorRef.current;
                                                handle?.zoomTo(
                                                    stepZoom(
                                                        handle.zoomLevel(),
                                                        1,
                                                    ),
                                                );
                                            }}
                                        />
                                        <span
                                            className="pill-divider"
                                            aria-hidden="true"
                                        />
                                        <IconButton
                                            icon="frame"
                                            title={l10n.t("Fit graph to view")}
                                            onClick={() =>
                                                editorRef.current?.fit()
                                            }
                                        />
                                        <IconButton
                                            icon="arrange"
                                            onClick={() => {
                                                const handle =
                                                    editorRef.current;
                                                if (!handle) {
                                                    return;
                                                }
                                                setLayouting(true);
                                                // Let the overlay paint before the (heavy, synchronous) arrange
                                                // starts, so a big graph's multi-second freeze is covered by it.
                                                requestAnimationFrame(() =>
                                                    requestAnimationFrame(
                                                        () => {
                                                            void handle
                                                                .autoArrange()
                                                                .finally(() =>
                                                                    setLayouting(
                                                                        false,
                                                                    ),
                                                                );
                                                        },
                                                    ),
                                                );
                                            }}
                                            title={l10n.t(
                                                "Arrange - recompute the automatic layout",
                                            )}
                                        />
                                    </div>
                                    <div
                                        className="tool-plate canvas-pill lanes"
                                        role="toolbar"
                                        aria-label={l10n.t("Behind the nodes")}
                                    >
                                        <IconButton
                                            icon="threadLanes"
                                            className={
                                                showThreadLanes &&
                                                scope === null
                                                    ? "active"
                                                    : undefined
                                            }
                                            pressed={
                                                showThreadLanes &&
                                                scope === null
                                            }
                                            title={l10n.t(
                                                "Toggle thread lanes",
                                            )}
                                            disabled={scope !== null}
                                            disabledReason={l10n.t(
                                                "Thread lanes - galactic graph only",
                                            )}
                                            onClick={() => toggleLane("thread")}
                                        />
                                        <IconButton
                                            icon="chapterLanes"
                                            className={
                                                showChapterLanes
                                                    ? "active"
                                                    : undefined
                                            }
                                            pressed={showChapterLanes}
                                            title={l10n.t(
                                                "Toggle chapter lanes",
                                            )}
                                            onClick={() =>
                                                toggleLane("chapter")
                                            }
                                        />
                                        <IconButton
                                            icon="grid"
                                            className={
                                                showGrid ? "active" : undefined
                                            }
                                            pressed={showGrid}
                                            title={l10n.t("Toggle dotted grid")}
                                            onClick={() => {
                                                setShowGrid(!showGrid);
                                                post({
                                                    type: "setCanvasView",
                                                    grid: !showGrid,
                                                });
                                            }}
                                        />
                                    </div>
                                </div>
                            </>
                        }
                    />
                </div>
                {/* Last in the shell, so a modal opened from inside a panel with its own stacking
                    context (the canvas area, the dock) still covers the whole view. */}
                <div className="modal-layer" ref={setModalLayer} />
            </Shell>
        </ModalLayerContext.Provider>
    );
    return (
        <EditorSessionProvider session={session}>{page}</EditorSessionProvider>
    );
}

/**
 * The campaign's validation problems, as the Problems view lists them: under their file, each at
 * its line. A row on a graph node shows the node; Open in XML opens the line either way. The view
 * filter - only the problems of what the graph shows - is an entry of the level filter, where the
 * Problems view keeps Show Active File Only.
 */
function ProblemsBar(props: {
    /** The problems the view filter lets through. */
    problems: StoryDiagnosticDto[];
    /** Every problem of the story, held back or not. */
    total: number;
    viewFilter: ViewFilterItem;
    onJump: (nodeId: string) => void;
    onClose: () => void;
    /** Why the last validation could not check the story, and how to run it again. */
    failure: { reason: string; onRetry: () => void } | null;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const listed: ListedProblem[] = props.problems.map((problem, i) => ({
        key: `${problem.uri}#${problem.line}:${problem.column}:${i}`,
        level: problemLook(problem.severity).tone,
        message: problem.message,
        source: SERVER_SOURCE,
        code: problem.code ?? null,
        place: lineAndColumn(problem.line, problem.column),
        file: fileOf(problem.uri),
        open: problem.nodeId ? () => props.onJump(problem.nodeId!) : null,
    }));
    const behind = new Map(
        listed.map((row, i) => [row.key, props.problems[i]]),
    );
    const openXml = (row: ListedProblem): void => {
        const problem = behind.get(row.key);
        if (problem) {
            session.bus.emit("xmlRequested", problem.uri, problem.line);
        }
    };

    return (
        <ProblemsBand
            className="problems"
            memoKey="storyGraph.problems"
            defaultHeight={150}
            problems={listed}
            total={props.total}
            viewFilter={props.viewFilter}
            onClose={props.onClose}
            failure={props.failure}
            actions={(row) => (
                <IconButton
                    icon="definition"
                    title={l10n.t("Open in XML")}
                    onClick={() => openXml(row)}
                />
            )}
            menu={(row) => [
                { label: l10n.t("Open in XML"), run: () => openXml(row) },
            ]}
        />
    );
}

// Tall enough for the two pills over it to stand apart: the lanes pill centred on the right edge,
// the zoom pill below it on the lower-right corner.
const MINIMAP_H = 200;

/**
 * The canvas's zoom in percent, in the zoom pill between its two buttons. It follows the canvas
 * however it was zoomed - the wheel, the buttons, a fit - through the same pan/zoom bridge the
 * minimap reads.
 */
function CanvasZoomReadout(props: {
    getHandle: () => EditorHandle | null;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const [, force] = useReducer((x: number) => x + 1, 0);
    useEffect(() => session.areaChanged.subscribe(() => force()), [session]);
    const zoom = props.getHandle()?.zoomLevel() ?? 1;

    return (
        <span
            className="zoom-readout"
            title={l10n.t(
                "Zoom - scroll over the graph, or press zoom in or out",
            )}
        >
            {l10n.t("{0}%", Math.round(zoom * 100))}
        </span>
    );
}

/**
 * A hand-built overview of the whole graph (the rete minimap plugin can only overlay the canvas, not
 * dock here). Draws every node scaled to the graph extent plus the current viewport rectangle;
 * click/drag pans. Width is dynamic - measured from its flex slot - with a fixed height. Stays live
 * via the `onAreaChanged` bridge (pan/zoom/node-move) and re-reads node geometry on every render.
 */
function Minimap(props: {
    getHandle: () => EditorHandle | null;
    /** Whether the thread regions are drawn, as they are on the canvas. */
    showThreads: boolean;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const [, force] = useReducer((x: number) => x + 1, 0);
    const wrapRef = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(150);
    const dragging = useRef(false);
    useEffect(() => session.areaChanged.subscribe(() => force()), [session]);
    useEffect(() => {
        const el = wrapRef.current;
        if (!el) {
            return;
        }
        const measure = (): void =>
            setWidth(Math.max(60, Math.round(el.clientWidth)));
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    const handle = props.getHandle();
    const data = handle?.getMinimap(props.showThreads);

    let inner: React.JSX.Element;
    if (!data || data.nodes.length === 0) {
        inner = (
            <div className="minimap minimap-empty">{l10n.t("no nodes")}</div>
        );
    } else {
        // Extent comes from the NODES only. The viewport rect is measured in graph coordinates, so
        // zooming out inflates it without bound (w = canvasWidth / k); letting it drive the extent
        // collapsed `scale` toward zero and rendered every node sub-pixel - the minimap went blank
        // exactly when a large campaign was zoomed out far enough to fit on screen. The viewport is
        // still drawn, just clipped to the node extent.
        let minX = Infinity,
            minY = Infinity,
            maxX = -Infinity,
            maxY = -Infinity;
        for (const r of data.nodes) {
            minX = Math.min(minX, r.x);
            minY = Math.min(minY, r.y);
            maxX = Math.max(maxX, r.x + r.w);
            maxY = Math.max(maxY, r.y + r.h);
        }
        const pad = 60;
        minX -= pad;
        minY -= pad;
        maxX += pad;
        maxY += pad;
        const scale = Math.min(
            width / (maxX - minX),
            MINIMAP_H / (maxY - minY),
        );
        // Centre the drawing in the (usually wider) box so it isn't jammed to the top-left.
        const offX = (width - (maxX - minX) * scale) / 2;
        const offY = (MINIMAP_H - (maxY - minY) * scale) / 2;
        const sx = (x: number): number => (x - minX) * scale + offX;
        const sy = (y: number): number => (y - minY) * scale + offY;
        const panFromEvent = (e: ReactPointerEvent<SVGSVGElement>): void => {
            const rect = e.currentTarget.getBoundingClientRect();
            handle?.panTo(
                (e.clientX - rect.left - offX) / scale + minX,
                (e.clientY - rect.top - offY) / scale + minY,
            );
        };
        inner = (
            <svg
                className="minimap"
                width={width}
                height={MINIMAP_H}
                onPointerDown={(e) => {
                    dragging.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    panFromEvent(e);
                }}
                onPointerMove={(e) => {
                    if (dragging.current) {
                        panFromEvent(e);
                    }
                }}
                onPointerUp={() => {
                    dragging.current = false;
                }}
            >
                <title>{l10n.t("Overview - click or drag to navigate")}</title>
                {/* The far view: thread regions, then each node as its block, its reward a line. */}
                {data.regions.map((r, i) => (
                    <rect
                        key={`r${i}`}
                        className="mm-region"
                        x={sx(r.x)}
                        y={sy(r.y)}
                        width={r.w * scale}
                        height={r.h * scale}
                        style={{ fill: `var(${r.token})` }}
                    />
                ))}
                {data.nodes.map((n, i) => (
                    <g key={i}>
                        <rect
                            className="mm-node"
                            x={sx(n.x)}
                            y={sy(n.y)}
                            width={n.w * scale}
                            height={n.h * scale}
                            style={{ fill: `var(${n.fill})` }}
                        />
                        {n.line ? (
                            <rect
                                className="mm-line"
                                x={sx(n.x)}
                                y={sy(n.y + n.lineY)}
                                width={n.w * scale}
                                height={Math.max(1, EVENT_STRIP_H * scale)}
                                style={{ fill: `var(${n.line})` }}
                            />
                        ) : null}
                    </g>
                ))}
                {/* Clamped to the drawn extent so a zoomed-out viewport (which can be many times
                    the graph's size) still reads as a bordered box hugging the edges, rather than
                    an off-screen rectangle leaving only a flat wash of fill behind. */}
                {(() => {
                    const vx0 = Math.max(data.viewport.x, minX);
                    const vy0 = Math.max(data.viewport.y, minY);
                    const vx1 = Math.min(
                        data.viewport.x + data.viewport.w,
                        maxX,
                    );
                    const vy1 = Math.min(
                        data.viewport.y + data.viewport.h,
                        maxY,
                    );
                    return (
                        <rect
                            className="mm-view"
                            x={sx(vx0)}
                            y={sy(vy0)}
                            width={Math.max(0, (vx1 - vx0) * scale)}
                            height={Math.max(0, (vy1 - vy0) * scale)}
                        />
                    );
                })()}
            </svg>
        );
    }
    return (
        <div className="minimap-wrap" ref={wrapRef}>
            {inner}
        </div>
    );
}

/**
 * The zoomed-out overview: one cheap SVG (no per-node React roots) drawing every node as a coloured
 * rect and every edge as a line, straight from graphModel, portalled into rete's transformed content
 * holder so pan/zoom carries it exactly like the nodes it stands in for. Shown only while the graph
 * is in LOD mode (large + zoomed out); zooming past K_DETAIL mounts the real nodes and this returns
 * null. This is what makes opening a large campaign instant - nothing is mounted into rete.
 */
function LodOverview(props: {
    getHandle: () => EditorHandle | null;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const canvasRef = useRef<HTMLCanvasElement>(null);
    // A screen-space canvas sitting behind the nodes (z-index below .canvas). Redrawing a few
    // thousand rects/lines imperatively is ~1-2ms, so pan/zoom stays smooth - unlike an SVG in the
    // transformed holder, which re-rasterised every element on each zoom frame. Always mounted; the
    // draw is a cheap clear when the graph is small (not windowed).
    useEffect(() => {
        let raf = 0;
        const draw = (): void => {
            if (raf) {
                return;
            }
            raf = requestAnimationFrame(() => {
                raf = 0;
                const c = canvasRef.current;
                if (c) {
                    props.getHandle()?.drawLodTo(c);
                }
            });
        };
        draw();
        const unA = session.areaChanged.subscribe(draw);
        const unG = session.geometryChanged.subscribe(draw);
        // The canvas keeps the colours it was drawn in, so a theme switch draws it again.
        const unT = onThemeChange(draw);
        return () => {
            if (raf) {
                cancelAnimationFrame(raf);
            }
            unA();
            unG();
            unT();
        };
    }, [props, session]);
    return <canvas ref={canvasRef} className="lod-canvas" />;
}

/**
 * The simulation's flow on a screen-space canvas over the LOD overview: the edges the story ran
 * along, as a marching dash that keeps moving. Animates only while there is flow to show and the
 * viewer has not asked for reduced motion; then it is one static paint per change. Hidden by the
 * flow lens. Rete's SVG connections carry the same animation for a small, fully mounted graph, so
 * the handle paints here only when the overview is the thing drawing the edges.
 */
function FlowOverlay(props: {
    getHandle: () => EditorHandle | null;
    hidden: boolean;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const { hidden } = props;
    // The getter is a new arrow on every render. Read through a ref, so a render does not restart the
    // loop - and with it the animation - as depending on it did.
    const getHandle = useRef(props.getHandle);
    getHandle.current = props.getHandle;
    useEffect(
        () =>
            startFlowLoop({
                canvas: () => canvasRef.current,
                handle: () => getHandle.current(),
                hidden,
                reduced: prefersReducedMotion(),
                now: () => performance.now(),
                requestFrame: (frame) => requestAnimationFrame(frame),
                cancelFrame: (id) => cancelAnimationFrame(id),
                redrawOn: [
                    (redraw) => session.areaChanged.subscribe(redraw),
                    (redraw) => session.geometryChanged.subscribe(redraw),
                    (redraw) => onThemeChange(redraw),
                ],
            }),
        [hidden, session],
    );
    return <canvas ref={canvasRef} className="lod-canvas flow-canvas" />;
}

/**
 * What lies behind the nodes - the dotted grid, then a tinted region per thread or chapter, or with
 * both on the threads as regions and the chapters as dashed outlines - drawn on a screen-space canvas
 * and redrawn on pan/zoom. Like the LOD overview, this avoids the transformed-holder divs the
 * swimlanes used to be, which re-rasterised (and stuttered) on every zoom frame.
 */
function SwimlaneCanvas(props: {
    getHandle: () => EditorHandle | null;
    showThread: boolean;
    showChapter: boolean;
    showGrid: boolean;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const { showThread, showChapter, showGrid } = props;
    useEffect(() => {
        let raf = 0;
        const draw = (): void => {
            if (raf) {
                return;
            }
            raf = requestAnimationFrame(() => {
                raf = 0;
                const c = canvasRef.current;
                if (c) {
                    props
                        .getHandle()
                        ?.drawSwimlanesTo(c, showThread, showChapter, showGrid);
                }
            });
        };
        draw();
        const unA = session.areaChanged.subscribe(draw);
        const unG = session.geometryChanged.subscribe(draw);
        const unT = onThemeChange(draw);
        return () => {
            if (raf) {
                cancelAnimationFrame(raf);
            }
            unA();
            unG();
            unT();
        };
    }, [props, showThread, showChapter, showGrid, session]);
    return <canvas ref={canvasRef} className="swimlane-canvas" />;
}

/** Wires the palette's Tactical category to `createTacticalAttachment` - no other UI reaches it. */
function TacticalCreateBar(props: {
    threads: string[];
    initialType: string | null;
    /** The thread file picked at first; the first thread when not given. */
    initialThread?: string | null;
    onCreate(
        threadUri: string,
        newName: string,
        value: "land" | "space",
        file: string,
    ): void;
    onClose(): void;
}): React.JSX.Element {
    const [name, setName] = useState("New_Tactical_Link");
    const [thread, setThread] = useState(
        props.initialThread ?? props.threads[0] ?? "",
    );
    const [value, setValue] = useState<"land" | "space">(
        props.initialType === "STORY_SPACE_TACTICAL" ? "space" : "land",
    );
    const [file, setFile] = useState("");

    const create = (): void => {
        if (!name.trim() || !thread || !file.trim()) {
            return;
        }
        props.onCreate(thread, name.trim(), value, file.trim());
    };

    return (
        <div className="toolbar">
            <span>{l10n.t("New tactical link:")}</span>
            <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === "Enter") {
                        create();
                    }
                }}
            />
            <select
                value={value}
                onChange={(e) => setValue(e.target.value as "land" | "space")}
                title={l10n.t("Battle type")}
            >
                <option value="land">{l10n.t("Land")}</option>
                <option value="space">{l10n.t("Space")}</option>
            </select>
            <input
                type="text"
                placeholder={l10n.t("Tactical plot manifest file...")}
                value={file}
                onChange={(e) => setFile(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === "Enter") {
                        create();
                    }
                }}
            />
            <select
                value={thread}
                onChange={(e) => setThread(e.target.value)}
                title={l10n.t("Thread file")}
            >
                {props.threads.length === 0 ? (
                    <option value="">{l10n.t("(no thread files)")}</option>
                ) : null}
                {props.threads.map((t) => (
                    <option key={t} value={t}>
                        {baseName(t)}
                    </option>
                ))}
            </select>
            <Button
                className="primary"
                disabled={!thread || !file.trim()}
                disabledReason={l10n.t(
                    "Pick a thread file and give the story a name",
                )}
                onClick={create}
            >
                {l10n.t("Create")}
            </Button>
            <Button onClick={props.onClose}>{l10n.t("Cancel")}</Button>
        </div>
    );
}

/**
 * Drag source for node creation. Order matters: "New event" sits on top (set off by a divider),
 * then the Structure (AND/OR) group, then the long, collapsible Event-types and Rewards lists -
 * so the common actions aren't buried under 100+ type entries. Dropping New event / an Event type
 * on the canvas creates the node directly; dropping a Reward attaches it to the event node under
 * the cursor (see `onCanvasDrop`). Rewards default collapsed - you usually attach them onto a node
 * rather than pick one to create.
 */
function NodePalette(props: {
    eventTypes: string[];
    rewardTypes: string[];
    /** What each event type is called, and which of its two names its tile shows. */
    eventNames: TypeNames;
    /** The same for the rewards: a reward and an event may share a technical name. */
    rewardNames: TypeNames;
    /** What the schema says about each type, for the mark on its tile's info pill. */
    eventDocs: ReadonlyMap<string, TypeDoc>;
    rewardDocs: ReadonlyMap<string, TypeDoc>;
    /** The type whose documentation is open beside the dock, and how a pill opens or closes it. */
    info: TypeInfo | null;
    onInfo: (info: TypeInfo | null) => void;
}): React.JSX.Element {
    const [search, setSearch] = useState("");
    // The search plate: how the pattern is read, whether its magnifier is pressed - which is
    // whether the field shows, and nothing more - and which of the two kinds of type the palette
    // shows. Both kinds on is the whole palette.
    const [searchMode, setSearchMode] = useState<SearchMode>("text");
    const [searchPressed, setSearchPressed] = useState(false);
    const [kinds, setKinds] = useState<ReadonlySet<"trigger" | "reward">>(
        new Set(["trigger", "reward"]),
    );
    const toggleKind = (kind: "trigger" | "reward"): void =>
        setKinds((current) => {
            const next = new Set(current);
            if (!next.delete(kind)) {
                next.add(kind);
            }
            return next;
        });
    // Collapse state per collapsible group; Rewards starts collapsed (it's the long one).
    const [collapsed, setCollapsed] = useState<Record<string, boolean>>({
        Rewards: true,
    });

    // The documentation flyout belongs to a tile here. When the palette goes - the mode changes,
    // the dock folds - there is no pill left for it to point at, so it goes too.
    const { onInfo } = props;
    useEffect(() => () => onInfo(null), [onInfo]);
    const q = search.trim();

    // By either name, whichever the tiles show: a type is found by what it is called in XML and
    // by what it is called in words. The pattern is read in the plate's mode.
    const eventTypes = props.eventTypes.filter((type) =>
        matchesType(props.eventNames, type, q, searchMode),
    );
    const rewardTypes = props.rewardTypes.filter((type) =>
        matchesType(props.rewardNames, type, q, searchMode),
    );
    // The structural actions (New event / AND / OR) always stay - the search only filters the types.
    const showBlank = true;
    const showAndJunction = true;
    const showOrJunction = true;

    const onDragStart = (
        e: DragEvent<HTMLDivElement>,
        drag: PaletteDrag,
    ): void => {
        e.dataTransfer.setData(PALETTE_DRAG_MIME, JSON.stringify(drag));
        e.dataTransfer.effectAllowed = "copy";
    };

    // The whole tile is washed in its family colour, which says which family a type is in. A
    // type's glyph says what the type itself is - see eventIcons.ts and rewardIcons.ts.
    // Structural tiles (New/AND/OR) keep a distinguishing glyph since their shapes differ.
    const tile = (
        key: string,
        glyph: React.JSX.Element | null,
        label: React.ReactNode,
        drag: PaletteDrag,
        title: string,
        corner: React.JSX.Element | null = null,
    ): React.JSX.Element => {
        const color = stepColor(drag.category, drag.type);
        return (
            <div
                key={key}
                className="dock-tile palette-tile"
                draggable
                data-category={drag.category}
                data-type={drag.type ?? undefined}
                style={{ background: fadedBg(color), borderColor: color }}
                onDragStart={(e) => onDragStart(e, drag)}
                title={title}
            >
                {glyph ? <span className="tile-glyph">{glyph}</span> : null}
                <span className="tile-label">{label}</span>
                {corner}
            </div>
        );
    };

    /** A structural tile's tooltip: what it is, then what dragging it does. */
    const structural = (label: string, hint: string): string =>
        `${label}\n${hint}`;

    /**
     * The tile of one event or reward type: the name the reader asked for, the other name and the
     * hint in its tooltip. A technical name is cut where it may break, after each underscore -
     * a browser breaks a line at a space only, and a name left whole is cut mid-word.
     */
    const typeTile = (
        category: "trigger" | "reward",
        type: string,
        hint: string,
    ): React.JSX.Element => {
        const names =
            category === "trigger" ? props.eventNames : props.rewardNames;
        const shown = tileName(names, type, q, searchMode);
        const other = otherName(names, type, q, searchMode);

        // The info pill: the documentation is one press away, and the pill is the tile's only
        // mark - its severity is the worst thing the schema notes about the type. A press on it
        // must not start a drag of the tile it sits on, so the pill refuses the drag itself.
        const notes = (
            category === "trigger" ? props.eventDocs : props.rewardDocs
        ).get(type)?.notes;
        const severity = pillSeverity(notes);
        const open =
            props.info?.category === category && props.info.type === type;
        const pill = (
            <button
                type="button"
                className={
                    `info-badge tile-info sev-${severity}` +
                    (open ? " active" : "")
                }
                draggable
                onDragStart={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                }}
                aria-expanded={open}
                aria-label={l10n.t("Documentation")}
                title={
                    severity === "info" || notes === undefined
                        ? l10n.t("Documentation")
                        : noteLine(notes[0])
                }
                onClick={(e) => {
                    e.stopPropagation();
                    props.onInfo(open ? null : { category, type });
                }}
            >
                <Icon name={badgeIcon(severity)} size={14} />
            </button>
        );
        return tile(
            type,
            <Icon
                name={
                    category === "trigger" ? eventIcon(type) : rewardIcon(type)
                }
            />,
            shown.technical
                ? breakPieces(shown.text).map((piece, at) => (
                      <Fragment key={at}>
                          {at > 0 ? <wbr /> : null}
                          {piece}
                      </Fragment>
                  ))
                : shown.text,
            { category, type },
            [shown.text, other, hint].filter(Boolean).join("\n"),
            pill,
        );
    };

    /**
     * A collapsible type group. Its items are sub-grouped by colour family, each family in its own
     * boxed grid (no family name - the colour is the label). An active search always expands.
     */
    const typeGroup = (
        label: string,
        category: "trigger" | "reward",
        items: string[],
        total: number,
        hint: string,
    ): React.JSX.Element | null => {
        if (!items.length || !kinds.has(category)) {
            return null;
        }
        const isCollapsed = q === "" && collapsed[label];
        const families = new Map<string, string[]>();
        for (const t of items) {
            const c = stepColor(category, t);
            const list = families.get(c);
            if (list) {
                list.push(t);
            } else {
                families.set(c, [t]);
            }
        }
        return (
            <DockSection
                id={label}
                title={label}
                // A narrowed list says so: "3" over the events reads as a schema with three.
                count={
                    items.length === total
                        ? total
                        : l10n.t("{0} of {1}", items.length, total)
                }
                collapsed={isCollapsed}
                onToggle={() =>
                    setCollapsed((c) => ({ ...c, [label]: !c[label] }))
                }
            >
                <div className="palette-types">
                    {[...families.entries()].map(([color, names]) => (
                        <div key={color} className="tile-family">
                            <div className="tile-grid">
                                {names.map((t) => typeTile(category, t, hint))}
                            </div>
                        </div>
                    ))}
                </div>
            </DockSection>
        );
    };

    return (
        // The class says which name the type tiles show: a technical name runs to three lines
        // where a display name fits two, so every row of the palette is taller with it.
        <div
            className={
                "palette-scroll" +
                (props.eventNames.mode === "technical"
                    ? " technical-names"
                    : "")
            }
        >
            {showBlank || showAndJunction || showOrJunction ? (
                <div className="dock-section palette-new">
                    <div className="tile-grid">
                        {showBlank
                            ? tile(
                                  "blank",
                                  <Icon name="add" />,
                                  l10n.t("New event"),
                                  { category: "blank", type: null },
                                  structural(
                                      l10n.t("New event"),
                                      l10n.t(
                                          "Drag onto the canvas to create a new untyped event, then edit it in place",
                                      ),
                                  ),
                              )
                            : null}
                        {showAndJunction
                            ? tile(
                                  "and",
                                  <span className="junction-glyph shape-circle" />,
                                  "AND",
                                  { category: "andJunction", type: null },
                                  structural(
                                      "AND",
                                      l10n.t(
                                          "Drag onto the canvas, wire event outputs into it, then drag its output onto the event that should require all of them together",
                                      ),
                                  ),
                              )
                            : null}
                        {showOrJunction
                            ? tile(
                                  "or",
                                  <span className="junction-glyph shape-diamond" />,
                                  "OR",
                                  { category: "orJunction", type: null },
                                  structural(
                                      "OR",
                                      l10n.t(
                                          "Drag onto the canvas, wire event outputs into it, then drag its output onto the event that any one of them should arm",
                                      ),
                                  ),
                              )
                            : null}
                    </div>
                </div>
            ) : null}
            {typeGroup(
                l10n.t("Event types"),
                "trigger",
                eventTypes,
                props.eventTypes.length,
                l10n.t("Drag onto the canvas to create an event"),
            )}
            {typeGroup(
                l10n.t("Rewards"),
                "reward",
                rewardTypes,
                props.rewardTypes.length,
                l10n.t("Drag onto an event node to attach this reward to it"),
            )}
            {q !== "" && !eventTypes.length && !rewardTypes.length ? (
                <p className="palette-empty">
                    {l10n.t('No node types match "{0}".', search)}
                </p>
            ) : null}
            {kinds.size === 0 ? (
                <p className="palette-empty">
                    {l10n.t("Nothing matches that filter.")}
                </p>
            ) : null}

            {/* The search, in the model tree's shape: a plate at the foot of the palette with the
                magnifier, the two kinds and the filter icon, whose field opens to the left of
                icons that never move - beside the plate, over the canvas. Last in the scroller, so
                it stays on the dock's bottom edge while the tiles move under it. It finds a type
                by either of its names. A kind switched off is a filter like a pattern is, and the
                reset puts both back. */}
            <SearchPlate
                open={searchPressed}
                pattern={search}
                mode={searchMode}
                filtered={search !== "" || kinds.size < 2}
                error={compileMatcher(q, searchMode).error}
                placeholder={l10n.t("Search by either name")}
                title={l10n.t("Search the node types")}
                onPattern={setSearch}
                onMode={setSearchMode}
                onOpen={setSearchPressed}
                onReset={() => {
                    setSearch("");
                    setKinds(new Set(["trigger", "reward"]));
                }}
                variant="sticky"
                beside
            >
                <IconButton
                    icon="trigger"
                    className={kinds.has("trigger") ? "active" : undefined}
                    pressed={kinds.has("trigger")}
                    title={l10n.t("Show event types")}
                    onClick={() => toggleKind("trigger")}
                />
                <IconButton
                    icon="reward"
                    className={kinds.has("reward") ? "active" : undefined}
                    pressed={kinds.has("reward")}
                    title={l10n.t("Show rewards")}
                    onClick={() => toggleKind("reward")}
                />
            </SearchPlate>
        </div>
    );
}

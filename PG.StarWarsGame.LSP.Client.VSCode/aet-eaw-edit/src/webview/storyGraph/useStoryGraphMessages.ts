// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What the host tells the story graph page, and what each message changes on it. The page hands in
// what a message may change; the protocol types every message, so nothing here casts or guesses.

import * as l10n from "@vscode/l10n";
import { type RefObject } from "react";
import {
    StoryDiagnosticDto,
    StoryGraphEdgeDto,
    StoryGraphNodeDto,
    StoryLayoutEntryDto,
} from "../../protocol";
import type { StoryGraphToWebview } from "../../protocol/panels/storyGraph";
import { useChannelMessages } from "../shared/channelMessages";
import { resolveProblemJump } from "../shared/problemFilter";
import { type StoryGraphChannel } from "./channel";
import { branchKey, type BranchKeyEntry } from "./colourKey";
import { type EditorHandle, type Session } from "./editor/handle";
import { type EditorMode } from "./editor/session";
import { facetList } from "./facets";
import { EMPTY_FILTERS, type FilterState } from "./graphFilters";
import { branchColours } from "./palette";
import { type TypeDoc } from "./typeDocs";
import { typeNameMode, type TypeNameMode } from "./typeNames";
import { type SimulationPlayback } from "./useSimulationPlayback";

/** Above this node count, Event nodes start with Trigger/Reward collapsed (perf on big campaigns). */
const LARGE_GRAPH_NODE_COUNT = 60;

/** What a message from the host may change on the graph page. */
export interface StoryGraphMessageTargets {
    session: Session;
    editorRef: RefObject<EditorHandle | null>;
    post: StoryGraphChannel["post"];
    simulation: SimulationPlayback;
    /** The filters the graph was last fetched under. */
    filtersRef: RefObject<FilterState>;
    /** Whether the next graph is laid out afresh rather than patched in place. */
    fullRenderRef: RefObject<boolean>;
    /** Whether the last graph has finished mounting. */
    graphSettledRef: RefObject<boolean>;
    /** A jump parked until the graph that can show it has settled. */
    pendingJumpRef: RefObject<string | null>;
    fetchGraph: (next: FilterState) => void;
    applyGraph: (
        nodes: StoryGraphNodeDto[],
        edges: StoryGraphEdgeDto[],
        layout: StoryLayoutEntryDto[],
        full: boolean,
        facets: { branches?: string[]; threads?: string[] },
    ) => void;
    setScope: (scope: string | null) => void;
    setGraphNodeIds: (ids: Set<string>) => void;
    setBranchEntries: (entries: BranchKeyEntry[]) => void;
    setNameDraft: (name: string) => void;
    setEventTypes: (types: string[]) => void;
    setRewardTypes: (types: string[]) => void;
    setEventTypeLabels: (labels: ReadonlyMap<string, string>) => void;
    setRewardTypeLabels: (labels: ReadonlyMap<string, string>) => void;
    setEventTypeDocs: (docs: ReadonlyMap<string, TypeDoc>) => void;
    setRewardTypeDocs: (docs: ReadonlyMap<string, TypeDoc>) => void;
    setTypeNames: (mode: TypeNameMode) => void;
    setProblems: (problems: StoryDiagnosticDto[]) => void;
    setValidated: (validated: boolean) => void;
    setCheckFailure: (failure: string | null) => void;
    setShowProblems: (show: boolean) => void;
    setShowThreadLanes: (show: boolean) => void;
    setShowChapterLanes: (show: boolean) => void;
    setShowGrid: (show: boolean) => void;
    setSimulator: (on: boolean) => void;
    /** Switches the mode, past the question about unsaved edits. */
    doSwitchMode: (next: EditorMode) => void;
    saveEdits: () => void;
    setSaving: (saving: boolean) => void;
    /** The mode a save in flight switches to once it lands. */
    pendingModeAfterSave: RefObject<EditorMode | null>;
    setStatus: (status: string | null) => void;
}

export function useStoryGraphMessages(
    host: StoryGraphChannel,
    {
        session,
        editorRef,
        post,
        simulation,
        filtersRef,
        fullRenderRef,
        graphSettledRef,
        pendingJumpRef,
        fetchGraph,
        applyGraph,
        setScope,
        setGraphNodeIds,
        setBranchEntries,
        setNameDraft,
        setEventTypes,
        setRewardTypes,
        setEventTypeLabels,
        setRewardTypeLabels,
        setEventTypeDocs,
        setRewardTypeDocs,
        setTypeNames,
        setProblems,
        setValidated,
        setCheckFailure,
        setShowProblems,
        setShowThreadLanes,
        setShowChapterLanes,
        setShowGrid,
        setSimulator,
        doSwitchMode,
        saveEdits,
        setSaving,
        pendingModeAfterSave,
        setStatus,
    }: StoryGraphMessageTargets,
): void {
    useChannelMessages<StoryGraphToWebview>(host, (msg) => {
        switch (msg.type) {
            case "schema": {
                session.typeNotes.clear();
                for (const [name, notes] of Object.entries(msg.typeNotes)) {
                    session.typeNotes.set(name, notes);
                }
                setEventTypes(msg.eventTypes);
                setRewardTypes(msg.rewardTypes);
                setEventTypeLabels(
                    new Map(Object.entries(msg.eventTypeLabels)),
                );
                setRewardTypeLabels(
                    new Map(Object.entries(msg.rewardTypeLabels)),
                );
                setEventTypeDocs(new Map(Object.entries(msg.eventTypeDocs)));
                setRewardTypeDocs(new Map(Object.entries(msg.rewardTypeDocs)));
                // EventNodeView is rendered by rete's own portal pipeline, not as an App
                // child, so it can't receive these as React props - they are kept on the
                // session (eventTypeParams, rewardTypeParams) for that reason.
                session.eventTypeParams.clear();
                for (const [name, params] of Object.entries(
                    msg.eventTypeParams,
                )) {
                    session.eventTypeParams.set(name, params);
                }
                session.rewardTypeParams.clear();
                for (const [name, params] of Object.entries(
                    msg.rewardTypeParams,
                )) {
                    session.rewardTypeParams.set(name, params);
                }
                editorRef.current?.refreshMode(); // param schema changed -> row counts may have too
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
                const graphNodes = msg.nodes;
                setScope(msg.scope || null);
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
                simulation.takeGraph(graphNodes, msg.edges);
                // The stored corners, before the graph is applied: the build hands each
                // connection its own as it creates it.
                session.takeWaypoints(
                    msg.waypoints ?? [],
                    msg.edges,
                    !msg.preview,
                );
                // Colours follow the CAMPAIGN's branches, so a filter leaves them alone. Set
                // before the graph is applied: the build reads the assignment as it goes.
                const campaignBranches = facetList(
                    msg.branches,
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
                applyGraph(graphNodes, msg.edges, msg.layout, full, {
                    branches: msg.branches,
                    threads: msg.threads,
                });
                // A full build repaints everything anyway; a patch keeps nodes that were
                // rendered in the old slots.
                if (coloursMoved && !full) {
                    editorRef.current?.repaintBranchColours();
                }
                // A running simulation keeps painting its lifecycles over fresh renders.
                simulation.repaint();
                break;
            }
            case "simState":
                simulation.apply(msg.state);
                break;
            case "simError":
                simulation.refused(msg.message);
                break;
            case "simChanged":
                simulation.refresh();
                break;
            case "enterMode":
                // A battle entered from the galactic simulation opens into its own session.
                doSwitchMode(msg.mode);
                break;
            case "centerNode": {
                // A portal's landing spot. Outside the current filter the node was never sent,
                // so the filter goes and the jump waits for the fuller graph; mid-build it waits
                // for the nodes to mount; otherwise it goes straight to the editor.
                const id = msg.nodeId;
                if (!id) {
                    break;
                }
                const inView = new Set(
                    simulation.graphRef.current.nodes.map((n) => n.id),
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
                const diags = msg.diagnostics;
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
                simulation.takeView(msg.view, msg.carried);
                break;
            case "simulatorSetting":
                setSimulator(msg.on);
                break;
            case "typeNames":
                setTypeNames(typeNameMode(msg.mode));
                break;
            case "confirmStageResult":
                if (msg.proceed) {
                    session.stage(msg.payload);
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
                    pendingModeAfterSave.current = null; // save failed -> stay in Edit to fix it
                }
                break;
            case "dirtyExitChoice": {
                const next = msg.next;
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
                // 'cancel' -> stay in Edit with the queue intact
                break;
            }
            case "error":
                setStatus(l10n.t("Warning: {0}", msg.message));
                break;
        }
    });
}

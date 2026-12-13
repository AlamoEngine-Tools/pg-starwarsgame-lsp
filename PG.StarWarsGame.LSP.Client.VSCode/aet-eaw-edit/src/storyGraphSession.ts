// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The host side of one story graph (#385): the scope it shows, what is staged against it, and every
// request the graph has its host make. A panel owns a session; the session never names a panel, so
// the standalone graph's tab and a Story entry's page in the Mod Browser can each hold one.

import * as vscode from "vscode";

import { logLine } from "./log";
import { reportSave, reportUnreached } from "./editBatchReport";
import { EditBatchClient } from "./lsp/editBatchClient";
import { PanelProject } from "./panelProject";
import { revealDefinition } from "./revealDefinition";
import { battleLabelOf } from "./storyBattles";
import { galacticOf, type StoryGraphTarget } from "./storyGraphTarget";
import { TYPE_NAMES_SETTING, typeNameMode } from "./shared/storyTypeNames";
import type {
    StoryCommandPayload,
    StoryEditorMode,
    StoryGraphToHost,
    StoryGraphToWebview,
    StoryTypeDoc,
} from "./protocol/panels/storyGraph";
import {
    EDIT_BATCH_EDITOR,
    type EditBatchSubject,
    GraphFilters,
    type StoryDiagnosticDto,
    type StoryLayoutEdgeDto,
    StoryLayoutEntryDto,
    RequestMethod,
    StorySimMethod,
    type StoryTypeSchemaDto,
} from "./protocol";
import { notifyError, notifyWarning } from "./notify";
import {
    type MessageText,
    sentence,
    writtenElsewhere,
} from "./shared/messageText";

/** What a session needs of the panel that owns it. */
export interface StoryGraphSessionOwner {
    /** The project whose server answers for the story. */
    readonly project: PanelProject;
    /** Sends a message to the graph this session serves. */
    post(message: StoryGraphToWebview): void;
    /**
     * Opens another scope of the same faction's story as a graph of its own: a battle from its
     * portal on the galactic graph, or the galactic story from a portal on a battle's. `centerOn`
     * is the node that graph lands on; `simulate` enters Simulation once it is up.
     */
    openGraph(
        target: StoryGraphTarget,
        centerOn: string | undefined,
        simulate: boolean,
    ): void;
}

/** Parameter completion, which the graph asks for through its owner's request relay. */
export const STORY_GRAPH_RELAY_METHODS: readonly RequestMethod[] = [
    "aet/getStoryParamOptions",
    // The project's view state, which keeps the filter pills' pins (#381).
    "aet/getViewState",
    "aet/setViewPin",
];

/**
 * One story graph's host side, for one campaign FACTION and SCOPE - a campaign's factions are
 * separate story chains and never share a graph, and within a faction each tactical battle is a
 * sub-graph of its own. The webview is a pure renderer: it holds the current filter state and asks
 * its host to re-fetch (`fetch`) whenever filters change or the owner tells it the story changed.
 *
 * Mirrors the staged queue as it changes, because a disposed webview cannot veto its own close:
 * {@link promptSaveOnClose} is what the owner calls when the graph goes away.
 */
export class StoryGraphSession {
    // Mirror of the webview's staged command queue, kept in sync via 'pendingSync'.
    private _pendingCommands: StoryCommandPayload[] = [];
    // Cached "skip the delete-event confirmation" preference (undefined = not fetched yet).
    private _skipDeleteConfirm: boolean | undefined;
    // A node to centre on once the first graph has been posted - a portal's landing spot on a graph
    // that did not exist yet.
    private _pendingCenter: string | undefined;
    // Whether to enter Simulation once the first graph is up - a battle entered from the galactic
    // simulation opens straight into its own session.
    private _pendingSimulate = false;

    private readonly _settingsWatch: vscode.Disposable;

    constructor(
        private readonly _owner: StoryGraphSessionOwner,
        private readonly _target: StoryGraphTarget,
    ) {
        // Which name the palette's tiles show, pushed again whenever the setting changes: only the
        // extension host can read configuration, and a reader who switches the names wants to see
        // them switch in the graph that is open.
        this._settingsWatch = vscode.workspace.onDidChangeConfiguration(
            (event) => {
                if (event.affectsConfiguration(TYPE_NAMES_SETTING)) {
                    this._sendTypeNames();
                }
            },
        );
    }

    /** The campaign faction and scope this session's graph is of. */
    get target(): StoryGraphTarget {
        return this._target;
    }

    /** Lets go of what the session watches. The owner calls it when the graph goes away. */
    dispose(): void {
        this._settingsWatch.dispose();
    }

    /**
     * Where the graph lands once it is up: centred on a node, in Simulation, or both. For a graph
     * that is not on screen yet; one that is takes `centerNode` and `enterMode` directly.
     */
    landOn(centerOn: string | undefined, simulate: boolean): void {
        this._pendingCenter = centerOn;
        this._pendingSimulate = simulate;
    }

    /**
     * Brings a graph that is already up to a node, into Simulation, or both: what a portal asks of
     * the graph it leads to when that graph is open.
     */
    reveal(centerOn: string | undefined, simulate: boolean): void {
        if (centerOn) {
            this._owner.post({ type: "centerNode", nodeId: centerOn });
        }
        if (simulate) {
            this._owner.post({ type: "enterMode", mode: "simulate" });
        }
    }

    /** The story changed underneath the graph: it reads it again, keeping the reader's filters. */
    invalidate(): void {
        this._owner.post({ type: "invalidate" });
    }

    /** The simulation of this scope changed: the graph reads its state again. */
    simChanged(): void {
        this._owner.post({ type: "simChanged" });
    }

    /** A completion request is for this session's campaign faction, which only the host knows. */
    relayParams(method: string, params: unknown): unknown {
        return method === "aet/getStoryParamOptions"
            ? {
                  ...(params as object),
                  campaign: this._target.campaign,
                  faction: this._target.faction,
              }
            : params;
    }

    /** Where this session's staged batches are checked and saved: its project's server and editor. */
    private get _batches(): EditBatchClient {
        return new EditBatchClient(
            this._owner.project.gateway,
            this._owner.project.edits,
        );
    }

    /** What this session's batches are about. */
    private get _subject(): EditBatchSubject {
        return {
            campaign: this._target.campaign,
            faction: this._target.faction,
        };
    }

    /** Answers one message of the graph. */
    async handle(msg: StoryGraphToHost): Promise<void> {
        switch (msg.type) {
            case "ready":
                this._sendAvailableModes();
                this._sendTypeNames();
                await this._sendSchema();
                await this._sendWorkspaceSettings();
                await this._sendCanvasView();
                await this._sendSimulationView(msg.simulation);
                await this._sendGraph({});
                break;
            case "setLanePref":
                await this._setLanePrefs(
                    msg.showThreadLanes,
                    msg.showChapterLanes,
                );
                break;
            case "setCanvasView":
                this._owner.project.stores.storyCanvas.save({
                    grid: msg.grid,
                });
                break;
            case "setSimulationView":
                this._owner.project.stores.simulation.save(msg.view);
                break;
            case "fetch":
                await this._sendGraph(msg.filters);
                break;
            case "openXml":
                await this._openXml(msg.threadUri, msg.line);
                break;
            case "command":
                await this._runCommand(msg.payload, msg.confirm);
                break;
            case "saveLayout":
                await this._saveLayout(msg.entries, msg.edges);
                break;
            case "saveBatch":
                await this._saveBatch(msg.commands);
                break;
            case "validateBatch":
                await this._validateBatch(msg.commands);
                break;
            case "previewGraph":
                await this._sendPreview(msg.commands, msg.filters);
                break;
            case "pendingSync":
                this._pendingCommands = msg.commands;
                break;
            case "confirmStage":
                await this._confirmStage(msg.payload, msg.confirm);
                break;
            case "confirmDirtyExit":
                await this._confirmDirtyExit(msg.next);
                break;
            case "sim":
                await this._runSim(msg.method, msg.args);
                break;
            case "copy":
                // The webview cannot reach the clipboard on every host; the extension can.
                await vscode.env.clipboard.writeText(String(msg.text ?? ""));
                void vscode.window.setStatusBarMessage(
                    "EaWEdit: simulation log copied",
                    2000,
                );
                break;
            case "resolveRef":
                await this._resolveRef(msg.value, msg.referenceType);
                break;
            case "openScope":
                // A portal on the galactic graph: the battle's own graph. The stub's label is the
                // reference as the XML wrote it; the title takes the server's form of the name so
                // the Mod Browser and the portal open one and the same graph.
                this._owner.openGraph(
                    {
                        ...galacticOf(this._target),
                        scope: msg.scope,
                        scopeLabel: battleLabelOf(
                            String(msg.label ?? msg.scope),
                        ),
                    },
                    undefined,
                    msg.simulate === true,
                );
                break;
            case "revealScope":
                // A portal on a battle graph: the galactic graph, centred on the event it stands for.
                this._owner.openGraph(
                    galacticOf(this._target),
                    msg.nodeId,
                    false,
                );
                break;
        }
    }

    /**
     * The graph was closed with unsaved staged changes. A disposed webview can't veto its own close,
     * so this can only offer to flush the mirrored queue after the fact - not cancel the close.
     */
    async promptSaveOnClose(): Promise<void> {
        if (this._pendingCommands.length === 0) {
            return;
        }
        const choice = await notifyWarning(
            sentence(
                vscode.l10n.t(
                    "The story graph for '{0}' was closed with {1} unsaved change(s). Save them?",
                    this._target.campaign,
                    this._pendingCommands.length,
                ),
            ),
            vscode.l10n.t("Save"),
            vscode.l10n.t("Discard"),
        );
        if (choice !== vscode.l10n.t("Save")) {
            return;
        }

        if (!this._owner.project.gateway.isRunning) {
            void notifyWarning(
                sentence(
                    vscode.l10n.t(
                        "EaWEdit LSP: Server is not running; changes were not saved.",
                    ),
                ),
            );
            return;
        }

        const saved = await this._batches.save(
            EDIT_BATCH_EDITOR.story,
            this._subject,
            this._pendingCommands,
        );
        if (saved.saved || saved.reason !== "refused") {
            reportSave(
                saved,
                vscode.l10n.t("Could not save the closed story graph"),
            );
            return;
        }

        void notifyError(
            sentence(
                vscode.l10n.t(
                    "EaWEdit: Could not save the closed story graph{0} - {1}",
                    changeOf(saved.failedIndex),
                    saved.message ?? "",
                ),
            ),
        );
    }

    /**
     * Forwards a simulation request (`start`, `stop`, `getState`, `satisfyTrigger`, `setFlag`,
     * `advanceClock`, `luaNotify`, `resolveBattle`, ...) for this session's scope and posts the
     * resulting state document back.
     */
    private async _runSim(
        method: string,
        args: Record<string, unknown> | undefined,
    ): Promise<void> {
        // The action is the page's word for it; a name the server does not have is refused there.
        const requestName = ("aet/storySim" +
            method.charAt(0).toUpperCase() +
            method.slice(1)) as StorySimMethod;
        const result = await this._owner.project.gateway.requestOrReport(
            requestName,
            {
                campaign: this._target.campaign,
                faction: this._target.faction,
                scope: this._target.scope,
                ...(args ?? {}),
            },
            vscode.l10n.t("Simulation request failed"),
        );
        // The record of a run, for a report of "nothing happened": every command but the
        // clock's own ticks and polls, with what came back.
        if (method !== "tick" && method !== "getState") {
            const s = result?.state;
            const scope = this._target.scope ? ` [${this._target.scope}]` : "";
            const outcome =
                result === undefined
                    ? "request failed"
                    : result.error
                      ? `refused - ${result.error}`
                      : s
                        ? `tick ${s.tick}, clock pending ${s.clockPending ?? "?"}, decisions ${s.interventions.length}` +
                          (s.pausedFor ? `, paused for ${s.pausedFor}` : "") +
                          (s.outcome ? `, ${s.outcome}` : "")
                        : "no state";
            logLine(
                `Story sim ${method}${scope} ${JSON.stringify(args ?? {})} -> ${outcome}`,
            );
        }
        if (result === undefined) {
            return;
        }

        if (result.error) {
            // A refusal is the session's state, not a failure: the dock shows it beside the chip
            // and stops play, since the same command would be refused again on the next tick. A
            // toast per refusal was a storm once a battle graph kept playing past its end.
            this._owner.post({ type: "simError", message: result.error });
            return;
        }
        this._owner.post({ type: "simState", state: result.state ?? null });
    }

    /**
     * Executes a mutation. `confirm` shows a modal first (destructive ops).
     */
    private async _runCommand(
        payload: StoryCommandPayload,
        confirm: MessageText | undefined,
    ): Promise<void> {
        if (!this._owner.project.gateway.requireRunning()) {
            return;
        }

        if (confirm) {
            const choice = await notifyWarning(
                confirm,
                { modal: true },
                vscode.l10n.t("Continue"),
            );
            if (choice !== vscode.l10n.t("Continue")) {
                return;
            }
        }

        const result = await this._owner.project.gateway.requestOrReport(
            "aet/executeStoryCommand",
            {
                campaign: this._target.campaign,
                faction: this._target.faction,
                ...payload,
            },
            vscode.l10n.t("Story command failed"),
        );

        // Either a failed request or a refused command: a gesture may have changed the view
        // optimistically (e.g. a picked-off connection), so have the webview re-fetch and match
        // reality again.
        if (result === undefined) {
            this._owner.post({ type: "invalidate" });
            return;
        }

        if (!result.success) {
            void notifyError(
                sentence(
                    vscode.l10n.t(
                        "EaWEdit: {0}",
                        result.error ??
                            vscode.l10n.t("The story command failed."),
                    ),
                ),
            );
            this._owner.post({ type: "invalidate" });
            return;
        }
    }

    /** Go-to-definition for a reference-typed param value - opens the XML beside the graph. */
    private async _resolveRef(
        value: string,
        referenceType: string | undefined,
    ): Promise<void> {
        // Its own endpoint rather than the shared one: this lookup is the story editor's, and the
        // server keeps it behind that feature's flag. The caller-side handling is identical, so
        // only the method name differs.
        await revealDefinition(
            this._owner.project.gateway,
            value,
            referenceType,
            "aet/resolveStoryReference",
        );
    }

    /**
     * Commits a staged edit-mode batch: the server composes it into one edit, VS Code applies the
     * edit and the thread files it changed are saved. On success the queue clears client-side and
     * the server's `aet/storyGraphChanged` reconciles the graph; on failure the error (and which
     * change failed) is surfaced and the queue is kept so the user can fix and re-save.
     */
    private async _saveBatch(commands: StoryCommandPayload[]): Promise<void> {
        const saved = await this._batches.save(
            EDIT_BATCH_EDITOR.story,
            this._subject,
            commands,
        );

        // The webview needs an answer either way: without one the Save button stays spinning and
        // the queue is neither cleared nor released for another attempt.
        if (!saved.saved && saved.reason === "refused") {
            void notifyError(
                sentence(
                    vscode.l10n.t(
                        "EaWEdit: {0}{1}",
                        saved.message ?? vscode.l10n.t("The save failed."),
                        changeOf(saved.failedIndex),
                    ),
                ),
            );
        } else {
            reportSave(saved, vscode.l10n.t("Save failed"));
        }
        this._owner.post({ type: "saveResult", success: saved.saved });
    }

    /**
     * Confirms a destructive staged gesture (delete). Honors the persisted "don't ask again"
     * preference (workspace.settings.json under .aetswg) and lets the modal set it. Replies with
     * `confirmStageResult` so the webview stages the command (or not).
     */
    private async _confirmStage(
        payload: StoryCommandPayload,
        confirm: MessageText,
    ): Promise<void> {
        if (this._skipDeleteConfirm === undefined) {
            this._skipDeleteConfirm = await this._fetchSkipDeleteConfirm();
        }
        if (this._skipDeleteConfirm) {
            this._owner.post({
                type: "confirmStageResult",
                proceed: true,
                payload,
            });
            return;
        }

        const dontAskAgain = vscode.l10n.t("Delete & Don't Ask Again");
        const choice = await notifyWarning(
            confirm,
            {
                modal: true,
                detail: sentence(
                    vscode.l10n.t(
                        "References to this event - prereqs and event-name params (TRIGGER_EVENT, RESET_EVENT, and so on) in other events - are NOT removed and will become unresolved. Validate afterwards finds them. Nothing is written until Save.",
                    ),
                ),
            },
            vscode.l10n.t("Delete"),
            dontAskAgain,
        );

        if (choice === undefined) {
            this._owner.post({
                type: "confirmStageResult",
                proceed: false,
                payload,
            });
            return;
        }
        if (choice === dontAskAgain) {
            this._skipDeleteConfirm = true;
            await this._persistSkipDeleteConfirm(true);
        }
        this._owner.post({
            type: "confirmStageResult",
            proceed: true,
            payload,
        });
    }

    /**
     * Tells the webview which editor modes it may offer. Edit and Simulation are experimental, each
     * behind its own setting and off by default, so the rotary switch must not advertise a mode whose
     * every request the server would reject. View is always available. Read here rather than in the
     * webview because only the extension host can see configuration.
     */
    private _sendAvailableModes(): void {
        const experimental = vscode.workspace.getConfiguration(
            "aet-eaw-edit.experimental",
        );
        this._owner.post({
            type: "availableModes",
            edit: experimental.get<boolean>("storyEditing", false) === true,
            simulate:
                experimental.get<boolean>("storySimulator", false) === true,
        });
    }

    /** Tells the webview which of a type's two names its palette tiles show. */
    private _sendTypeNames(): void {
        this._owner.post({
            type: "typeNames",
            mode: typeNameMode(
                vscode.workspace.getConfiguration().get(TYPE_NAMES_SETTING),
            ),
        });
    }

    /** Fetches the workspace preferences and pushes the swimlane-lane toggles to the webview. */
    private async _sendWorkspaceSettings(): Promise<void> {
        // Preferences are optional - the graph works without them, so a failure is not reported.
        const settings = await this._owner.project.gateway.request(
            "aet/getWorkspaceSettings",
        );
        if (!settings.ok) {
            return;
        }

        this._skipDeleteConfirm =
            settings.value.skipStoryDeleteConfirmation === true;
        this._owner.post({
            type: "workspaceSettings",
            showThreadLanes: settings.value.showThreadLanes === true,
            showChapterLanes: settings.value.showChapterLanes === true,
        });
    }

    /** Pushes the person's canvas view (the dotted grid) to the webview. */
    private async _sendCanvasView(): Promise<void> {
        // Read after the user's document has loaded: before it, the slot answers its default.
        await this._owner.project.stores.loaded();
        this._owner.post({
            type: "canvasView",
            grid: this._owner.project.stores.storyCanvas.read().grid,
        });
    }

    /** Pushes how the simulator plays for the person, with the webview's old values taken over. */
    private async _sendSimulationView(old: unknown): Promise<void> {
        await this._owner.project.stores.loaded();
        this._owner.post({
            type: "simulationView",
            ...(await this._owner.project.stores.takeSimulation(old)),
        });
    }

    /** Persists the swimlane-lane toggles (best-effort). */
    private async _setLanePrefs(
        showThreadLanes: boolean,
        showChapterLanes: boolean,
    ): Promise<void> {
        await this._owner.project.gateway.notify("aet/setWorkspaceSettings", {
            showThreadLanes,
            showChapterLanes,
        });
    }

    private async _fetchSkipDeleteConfirm(): Promise<boolean> {
        // Defaults to asking: a preference that could not be read must not silently skip a
        // confirmation the user never turned off.
        const settings = await this._owner.project.gateway.requestOr(
            "aet/getWorkspaceSettings",
            {},
            {
                skipStoryDeleteConfirmation: false,
                showThreadLanes: false,
                showChapterLanes: false,
            },
        );
        return settings.skipStoryDeleteConfirmation === true;
    }

    private async _persistSkipDeleteConfirm(value: boolean): Promise<void> {
        await this._owner.project.gateway.notify("aet/setWorkspaceSettings", {
            skipStoryDeleteConfirmation: value,
        });
    }

    /**
     * Prompts before leaving Edit mode with unsaved staged changes and relays the choice back to the
     * webview, which owns the mode state. "Save" saves then switches; "Don't Save" discards and
     * switches; dismissing cancels.
     */
    private async _confirmDirtyExit(next: StoryEditorMode): Promise<void> {
        const choice = await notifyWarning(
            sentence(
                vscode.l10n.t(
                    "Unsaved story changes. Save them before leaving Edit mode?",
                ),
            ),
            { modal: true },
            vscode.l10n.t("Save"),
            vscode.l10n.t("Don't Save"),
        );
        const resolved =
            choice === vscode.l10n.t("Save")
                ? "save"
                : choice === vscode.l10n.t("Don't Save")
                  ? "discard"
                  : "cancel";
        this._owner.post({ type: "dirtyExitChoice", choice: resolved, next });
    }

    /**
     * Builds the graph as it would look with the staged batch applied (server-side, no file write)
     * and patches it into the view. This is how structural staged edits - new/deleted/renamed events,
     * new prereq edges - appear before Save without the XML changing on disk.
     */
    private async _sendPreview(
        commands: StoryCommandPayload[],
        filters: GraphFilters,
    ): Promise<void> {
        const result = await this._owner.project.gateway.requestOrReport(
            "aet/previewStoryGraph",
            {
                campaign: this._target.campaign,
                faction: this._target.faction,
                scope: this._target.scope,
                commands,
                ...filterFields(filters),
            },
            vscode.l10n.t("Preview failed"),
        );
        if (result === undefined) {
            return;
        }

        if (result.error) {
            void notifyWarning(
                sentence(vscode.l10n.t("EaWEdit: {0}", result.error)),
            );
            return; // keep the current graph rather than blanking it
        }

        this._owner.post({
            type: "graph",
            preview: true,
            campaign: this._target.campaign,
            faction: this._target.faction,
            scope: this._target.scope ?? null,
            nodes: result.nodes ?? [],
            edges: result.edges ?? [],
            branches: result.branches ?? undefined,
            threads: result.threads ?? undefined,
            ...(await this._layout()),
        });
    }

    /** Dry-runs the staged batch on the server and posts the resulting diagnostics for the pending state. */
    private async _validateBatch(
        commands: StoryCommandPayload[],
    ): Promise<void> {
        const outcome = await this._batches.validate(
            EDIT_BATCH_EDITOR.story,
            this._subject,
            commands,
        );
        if (!outcome.ok) {
            reportUnreached(outcome, vscode.l10n.t("Validation failed"));
            return;
        }

        const result = outcome.value;
        if (result.error) {
            void notifyWarning(
                sentence(vscode.l10n.t("EaWEdit: {0}", result.error)),
            );
        }
        // The story composer places every problem in a file, so each carries where it is.
        this._owner.post({
            type: "diagnostics",
            diagnostics: result.error
                ? []
                : ((result.problems ?? []) as StoryDiagnosticDto[]),
        });
    }

    private async _saveLayout(
        entries: StoryLayoutEntryDto[],
        edges: StoryLayoutEdgeDto[] | undefined,
    ): Promise<void> {
        if (!entries?.length && !edges?.length) {
            return;
        }
        await this._owner.project.gateway.notify("aet/setStoryLayout", {
            campaign: this._target.campaign,
            faction: this._target.faction,
            entries: entries ?? [],
            scope: this._target.scope ?? null,
            ...(edges?.length ? { edges } : {}),
        });
    }

    private async _sendSchema(): Promise<void> {
        // Schema is styling sugar - the graph renders without it, so a failure stays quiet.
        const schema =
            await this._owner.project.gateway.request("aet/getStorySchema");
        if (!schema.ok) {
            return;
        }

        const events = schema.value.eventTypes ?? [];
        const rewards = schema.value.rewardTypes ?? [];
        this._owner.post({
            type: "schema",
            eventTypes: events.map((t) => t.name),
            rewardTypes: rewards.map((t) => t.name),
            eventTypeLabels: labelsOf(events),
            rewardTypeLabels: labelsOf(rewards),
            eventTypeDocs: docsOf(events),
            rewardTypeDocs: docsOf(rewards),
            // Keyed by type name, ranked worst first, events and rewards together: a node knows
            // which of the two it is, and the webview only ever looks one name up.
            typeNotes: Object.fromEntries(
                [...events, ...rewards]
                    .filter((t) => (t.notes ?? []).length > 0)
                    .map((t) => [t.name, t.notes]),
            ),
            eventTypeParams: Object.fromEntries(
                events.map((t) => [t.name, t.params ?? []]),
            ),
            rewardTypeParams: Object.fromEntries(
                rewards.map((t) => [t.name, t.params ?? []]),
            ),
        });
    }

    /**
     * The stored node positions and edge corners, or none.
     *
     * Optional data: with no sidecar the webview auto-lays the graph out, so a failure here is not
     * worth a word. Shared by the live graph and the staged preview, which must place the same node
     * in the same spot or the preview looks like a different graph.
     */
    private async _layout(): Promise<{
        layout: StoryLayoutEntryDto[];
        waypoints: StoryLayoutEdgeDto[];
    }> {
        const stored = await this._owner.project.gateway.requestOr(
            "aet/getStoryLayout",
            {
                campaign: this._target.campaign,
                faction: this._target.faction,
                scope: this._target.scope,
            },
            { entries: [] },
        );
        return {
            layout: stored.entries ?? [],
            waypoints: stored.edges ?? [],
        };
    }

    private async _sendGraph(filters: GraphFilters): Promise<void> {
        // Reported into the webview rather than as a notification: this is the graph's whole
        // content, so the message belongs where the graph would have been.
        const outcome = await this._owner.project.gateway.request(
            "aet/getStoryGraph",
            {
                campaign: this._target.campaign,
                faction: this._target.faction,
                scope: this._target.scope,
                ...filterFields(filters),
            },
        );

        if (!outcome.ok) {
            this._owner.post({
                type: "error",
                message: sentence(
                    outcome.reason === "offline"
                        ? vscode.l10n.t("LSP server is not running.")
                        : vscode.l10n.t(
                              "Cannot load story graph: {0}",
                              outcome.message,
                          ),
                ),
            });
            return;
        }

        if (outcome.value.error) {
            this._owner.post({
                type: "error",
                message: writtenElsewhere(outcome.value.error),
            });
            return;
        }

        this._owner.post({
            type: "graph",
            campaign: this._target.campaign,
            faction: this._target.faction,
            scope: this._target.scope ?? null,
            nodes: outcome.value.nodes ?? [],
            edges: outcome.value.edges ?? [],
            branches: outcome.value.branches ?? undefined,
            threads: outcome.value.threads ?? undefined,
            ...(await this._layout()),
        });
        // The portal's landing spot, now that the graph holding it is on its way. The webview
        // parks the jump until the nodes are mounted, so ordering behind the graph is enough.
        if (this._pendingCenter) {
            this._owner.post({
                type: "centerNode",
                nodeId: this._pendingCenter,
            });
            this._pendingCenter = undefined;
        }
        if (this._pendingSimulate) {
            this._owner.post({ type: "enterMode", mode: "simulate" });
            this._pendingSimulate = false;
        }
        // Diagnostics are NO LONGER pushed on every graph refresh - they were the "live"
        // validation that made editing sluggish. They now come only from the explicit Validate
        // action (aet/validateEditBatch), which reflects the staged/pending state.
    }

    private async _openXml(
        threadUri: string,
        line: number | undefined,
    ): Promise<void> {
        if (!threadUri) {
            return;
        }
        try {
            const doc = await vscode.workspace.openTextDocument(
                vscode.Uri.parse(threadUri),
            );
            const position = new vscode.Position(Math.max(0, line ?? 0), 0);
            await vscode.window.showTextDocument(doc, {
                viewColumn: vscode.ViewColumn.Beside,
                selection: new vscode.Range(position, position),
            });
        } catch (e) {
            void notifyError(
                sentence(
                    vscode.l10n.t(
                        "EaWEdit: Cannot open {0} - {1}",
                        threadUri,
                        String(e),
                    ),
                ),
            );
        }
    }
}

/**
 * Spreads the filter state into the request fields the server takes.
 *
 * An empty filter is sent as absent rather than as an empty string - the server reads a present
 * field as "filter by this", so `branch: ''` would ask for the events whose branch is literally
 * empty. Written once because the live graph and the staged preview must filter identically, or
 * previewing an edit silently changes which nodes are on screen.
 */
function filterFields(
    filters: GraphFilters | undefined,
): Record<string, string | undefined> {
    return {
        nameFilter: filters?.nameFilter || undefined,
        branch: filters?.branch || undefined,
        lifecycle: filters?.lifecycle || undefined,
        reachableFrom: filters?.reachableFrom || undefined,
        reachableDirection: filters?.reachableDirection || undefined,
        plotState: filters?.plotState || undefined,
        nameFilterMode: filters?.nameFilterMode || undefined,
    };
}

/** The display name of each type the schema has named, by the type's technical name. */
function labelsOf(
    types: readonly StoryTypeSchemaDto[],
): Record<string, string> {
    const labels: Record<string, string> = {};
    for (const type of types) {
        const label = type.label?.trim();
        if (label) {
            labels[type.name] = label;
        }
    }
    return labels;
}

/** What the schema says about each type in prose, by the type's technical name. */
function docsOf(
    types: readonly StoryTypeSchemaDto[],
): Record<string, StoryTypeDoc> {
    const docs: Record<string, StoryTypeDoc> = {};
    for (const type of types) {
        docs[type.name] = {
            description: type.description?.trim() || null,
            notes: type.notes ?? [],
        };
    }
    return docs;
}

/** " (change N)" for the command the server refused, counted from one; empty when it named none. */
function changeOf(failedIndex: number | undefined): string {
    return typeof failedIndex === "number"
        ? ` (change ${failedIndex + 1})`
        : "";
}

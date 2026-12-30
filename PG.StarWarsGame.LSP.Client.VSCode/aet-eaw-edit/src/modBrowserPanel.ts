// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import * as vscode from "vscode";

import { creditsCrawl } from "./creditsCrawl";
import { isCredits, LocalisationSession } from "./localisationSession";
import { localisationTarget } from "./modBrowserTarget";
import { PanelProject } from "./panelProject";
import { samePath } from "./pathKey";
import { encyclopediaScreenParams } from "./stores";
import { GET_ENCYCLOPEDIA_ENTRY } from "./protocol/encyclopedia";
import { LOC_CATEGORY } from "./protocol/localisation";
import { MOD_BROWSER_METHODS, SymbolOutline } from "./protocol/modBrowser";
import type { LocalisationEditorToHost } from "./protocol/panels/localisationEditor";
import {
    LOCALISATION_ENVELOPE,
    type ModBrowserOpenLocalisation,
    type ModBrowserRun,
    type ModBrowserTarget,
    type ModBrowserToHost,
    type ModBrowserToWebview,
} from "./protocol/panels/modBrowser";
import { StoryGraphPanel } from "./storyGraphPanel";
import { fetchSound } from "./soundFetch";
import { fetchTexture } from "./textureFetch";
import { LatestRequests } from "./latestRequest";
import { MAX_ROWS_SETTING, maxRowsFrom } from "./shared/modBrowserRows";
import { logicalFiles } from "./shared/localisationSiblings";
import {
    FILLING_BODY_STYLE,
    PanelRegistry,
    WebviewPanelHost,
} from "./webviewPanelHost";

/**
 * The commands an entry's actions run, each with the entry's id - a model preview with its name -
 * and this panel's project, so none of them asks which project is meant.
 */
const ACTION_COMMANDS: Record<string, { command: string; byName?: true }> = {
    previewUnit: { command: "aet-eaw-edit.lsp.previewAssembledUnit" },
    encyclopedia: { command: "aet-eaw-edit.lsp.showEncyclopedia" },
    effectiveObject: { command: "aet-eaw-edit.lsp.showEffectiveObject" },
    previewModel: { command: "aet-eaw-edit.lsp.previewModel", byName: true },
    previewClip: { command: "aet-eaw-edit.lsp.previewModel", byName: true },
    viewTexture: { command: "aet-eaw-edit.lsp.viewTexture", byName: true },
    playSound: { command: "aet-eaw-edit.lsp.playSound" },
};

/** The commands a localisation file's actions run (#386), each with the file and this panel's project. */
const FILE_COMMANDS: Record<string, string> = {
    openAsText: "aet-eaw-edit.lsp.openLocalisationAsText",
    exportDat: "aet-eaw-edit.lsp.exportLocalisationToDat",
    convertFormat: "aet-eaw-edit.lsp.convertLocalisationFormat",
};

/** The commands of the Localisation lists themselves (#386), each with this panel's project. */
const PROJECT_COMMANDS: Record<string, string> = {
    newLocalisationProject: "aet-eaw-edit.lsp.newLocalisationProject",
    setLocalisationFormat: "aet-eaw-edit.lsp.setLocalisationProjectFormat",
};

/** The action of a Story and a Battle entry that opens its graph, as the server names it. */
const STORY_GRAPH_ACTION = "storyGraph";

/**
 * The Mod Browser (#270): one panel per project, showing whichever outline was picked last.
 *
 * The webview asks for its lists and entries itself, one page at a time, and the panel passes each
 * request to its project's server - so a list of thousands is never held here, and paging stays the
 * server's.
 */
export class ModBrowserPanel extends WebviewPanelHost<
    ModBrowserToHost,
    ModBrowserToWebview
> {
    /** The open panels, at most one per project - filed under the empty subject. */
    private static readonly _panels = new PanelRegistry<ModBrowserPanel>();

    private _ready = false;
    private _outline: SymbolOutline;
    /** The entry the panel goes to once its outline is sent (#386), until it is sent. */
    private _target: ModBrowserTarget | null = null;
    protected override readonly relayMethods = MOD_BROWSER_METHODS;

    /**
     * The grid of each localisation page that is open, by the page's key (#384): what the grid's
     * host side does is a session, and this panel owns one per page.
     */
    private readonly _localisation = new Map<string, LocalisationSession>();

    /**
     * The language each localisation page is aimed at, by the page's key (#386); a page aimed at none
     * shows them all. Kept beside the sessions because a page is aimed again while its session is
     * still being opened.
     */
    private readonly _aim = new Map<string, string | undefined>();

    /**
     * The open each localisation page asked for last. A page's grid is made after a wait; one
     * closed during it, or opened again, is not made, or its grid would never be let go.
     */
    private readonly _opens = new LatestRequests();

    /** The open localisation page that is a credits file's, which the crawl commands apply to. */
    private _creditsPage: string | null = null;

    private constructor(
        private readonly _extensionUri: vscode.Uri,
        project: PanelProject,
        outline: SymbolOutline,
    ) {
        super(_extensionUri, {
            project,
            viewType: "aetModBrowser",
            title: vscode.l10n.t("Mod Browser"),
            // The browser shows the whole project: its tab says which one, with one project too.
            alwaysNamesProject: true,
            column: vscode.ViewColumn.Active,
            script: "modBrowser.js",
            bodyStyle: FILLING_BODY_STYLE,
        });
        this._outline = outline;

        // Only the host can read configuration, and an open panel follows a change of it: what it
        // has loaded is asked for again by the new number.
        const settingsWatch = vscode.workspace.onDidChangeConfiguration(
            (event) => {
                if (event.affectsConfiguration(MAX_ROWS_SETTING)) {
                    this._sendMaxRows();
                }
            },
        );
        this.onDidDispose(() => settingsWatch.dispose());

        // A disposed webview cannot veto its own close, so each page's session, which mirrored its
        // staged queue as it changed, offers to save what is left - one after the other.
        this.onDidDispose(() => {
            creditsCrawl.closed(this);
            this._opens.cancelAll();
            void this._closeEveryLocalisation();
        });

        // The crawl's title-bar commands apply to the tab in front: this one says which credits
        // grid it shows whenever it comes forward, and again whenever its page changes.
        this.panel.onDidChangeViewState((e) => {
            if (e.webviewPanel.active) {
                creditsCrawl.front(this, this._creditsGrid());
            }
        });
        creditsCrawl.front(this, null);
    }

    /**
     * Opens the project's panel on an outline, or turns the open one to it - at an entry of it, for
     * a command that opened an editor of its own before the browser held it (#386).
     */
    static show(
        extensionUri: vscode.Uri,
        project: PanelProject,
        outline: SymbolOutline,
        target?: ModBrowserTarget,
    ): void {
        const open = ModBrowserPanel._panels.get(project.key, "");
        const panel =
            open ??
            ModBrowserPanel._panels.track(
                "",
                new ModBrowserPanel(extensionUri, project, outline),
            );
        panel._outline = outline;
        panel._target = target ?? null;
        panel.reveal();
        panel._sendOutline();
    }

    /** Re-reads what the project's panel shows, once the server's index has changed. */
    static refresh(projectKey: string): void {
        for (const panel of ModBrowserPanel._panels.forProject(projectKey)) {
            if (panel._ready) {
                panel.post({ type: "refresh" });
            }
        }
    }

    static disposeAll(): void {
        ModBrowserPanel._panels.disposeAll();
    }

    /**
     * Passes the Go to Definition command to the panel in front, which knows the row its keys are on.
     * The command is bound on the Mod Browser's tab alone, so one of the panels is in front.
     */
    static definition(): void {
        const front = ModBrowserPanel._panels.all.find(
            (panel) => panel.panel.active,
        );
        if (front?._ready) {
            front.post({ type: "definition" });
        }
    }

    /**
     * Tells every open localisation page of one project its files may have changed underneath it.
     * The page decides: one with nothing staged re-reads, one with staged edits does not.
     */
    static invalidateLocalisation(projectKey: string): void {
        for (const panel of ModBrowserPanel._panels.forProject(projectKey)) {
            for (const session of panel._localisation.values()) {
                session.invalidate();
            }
        }
    }

    protected async onMessage(msg: ModBrowserToHost): Promise<void> {
        if (msg.type === "ready") {
            this._ready = true;
            this._sendMaxRows();
            this._sendOutline();
        }
        if (msg.type === "openLocalisation") {
            await this._openLocalisation(msg);
        }
        if (msg.type === "closeLocalisation" && typeof msg.page === "string") {
            this._aim.delete(msg.page);
            this._opens.cancel(msg.page);
            await this._closeLocalisation(msg.page);
        }
        if (msg.type === "focusLocalisation" && typeof msg.page === "string") {
            const language =
                typeof msg.language === "string" ? msg.language : undefined;
            this._aim.set(msg.page, language);
            this._localisation.get(msg.page)?.focusOn(language);
        }
        if (
            msg.type === LOCALISATION_ENVELOPE &&
            typeof msg.page === "string"
        ) {
            // The grid stages its own command type; the session never looks inside one.
            await this._localisation
                .get(msg.page)
                ?.handle(msg.message as LocalisationEditorToHost);
        }
        if (msg.type === "run") {
            await this._run(msg);
        }
        if (msg.type === "runFile" && typeof msg.path === "string") {
            const command = FILE_COMMANDS[msg.action];
            if (command) {
                await vscode.commands.executeCommand(command, {
                    filePath: msg.path,
                    projectKey: this.project.key,
                });
            }
        }
        if (msg.type === "runProject" && msg.action === "openTextFile") {
            await this._openTextFile();
        }
        if (msg.type === "runProject") {
            const command = PROJECT_COMMANDS[msg.action];
            if (command) {
                await vscode.commands.executeCommand(command, {
                    projectKey: this.project.key,
                });
            }
        }
        if (
            msg.type === "renameSet" &&
            typeof msg.set === "string" &&
            typeof msg.at?.uri === "string"
        ) {
            await vscode.commands.executeCommand(
                "aet-eaw-edit.lsp.renameCampaignSet",
                { set: msg.set, at: msg.at },
            );
        }
        if (
            msg.type === "openLocation" &&
            typeof msg.uri === "string" &&
            typeof msg.line === "number"
        ) {
            const position = new vscode.Position(
                msg.line,
                typeof msg.column === "number" ? msg.column : 0,
            );
            // As this panel's project sees the file: a file another project owns opens as this
            // project's view, checked by this project's server.
            await this.project.show(vscode.Uri.parse(msg.uri), {
                selection: new vscode.Range(position, position),
            });
        }
        if (msg.type === "copy" && typeof msg.text === "string") {
            await vscode.env.clipboard.writeText(msg.text);
        }
        // A texture entry's picture (#498): the bytes off the server's pipe, as the model preview's.
        if (
            msg.type === "requestTexture" &&
            typeof msg.name === "string" &&
            msg.name !== ""
        ) {
            // An entry of the list of textures may be an icon of the mega texture rather than a file.
            const texture = await fetchTexture(this.project.gateway, msg.name, {
                megaTexture: true,
            });
            this.post({
                type: "texture",
                name: msg.name,
                request: msg.request,
                format: texture.format,
                data: texture.data,
                error: texture.error,
            });
        }
        // A sound entry's waveform and facts (#499): its bytes by its path, as a texture's by its name.
        if (
            msg.type === "requestSound" &&
            typeof msg.path === "string" &&
            msg.path !== ""
        ) {
            const sound = await fetchSound(this.project.gateway, msg.path);
            this.post({
                type: "sound",
                path: msg.path,
                request: msg.request,
                data: sound.data,
                error: sound.error,
            });
        }
        // An entry's file, as its project's server found it on disk, shown in the file manager.
        if (msg.type === "reveal" && typeof msg.path === "string" && msg.path) {
            await vscode.commands.executeCommand(
                "revealFileInOS",
                vscode.Uri.file(msg.path),
            );
        }
    }

    /**
     * Opens the project's text file itself, with every language (#386): the one it has, or the one
     * picked where a dependency brings another.
     */
    private async _openTextFile(): Promise<void> {
        const listed = await this.project.gateway.requestOr(
            "aet/getLocalisationProjects",
            {},
            { projects: [] },
        );
        const files = logicalFiles(listed.projects ?? [], LOC_CATEGORY.text);
        let file = files.length === 1 ? files[0] : undefined;
        if (files.length > 1) {
            const picked = await vscode.window.showQuickPick(
                files.map((f) => ({
                    label: f.label,
                    description: f.projectName,
                    file: f,
                })),
                { placeHolder: vscode.l10n.t("Open a text file") },
            );
            file = picked?.file;
        }
        if (file === undefined) {
            return;
        }
        const to = localisationTarget(file.filePath);
        ModBrowserPanel.show(this._extensionUri, this.project, to.outline, to);
    }

    /**
     * Opens a localisation page: a session over its files, and word to the page of which editor
     * they get. Only files the project's server lists as localisation files are opened - the list
     * comes from the webview.
     */
    private async _openLocalisation(
        msg: ModBrowserOpenLocalisation,
    ): Promise<void> {
        if (typeof msg.page !== "string" || !Array.isArray(msg.files)) {
            return;
        }
        const page = msg.page;
        const wanted = this._opens.begin(page);
        this._aim.set(
            page,
            typeof msg.language === "string" ? msg.language : undefined,
        );
        const files = msg.files.filter(
            (file): file is string => typeof file === "string",
        );

        // A page picked again before its last grid was let go: that grid's work is offered first.
        await this._closeLocalisation(page);

        const listed = await this.project.gateway.requestOr(
            "aet/getLocalisationProjects",
            {},
            { projects: [] },
        );
        if (!wanted()) {
            return;
        }
        const known = listed.projects ?? [];
        const first = known.find((p) => samePath(p.filePath, files[0] ?? ""));
        if (
            first === undefined ||
            !files.every((file) =>
                known.some((p) => samePath(p.filePath, file)),
            )
        ) {
            this.post({
                type: "localisationOpened",
                page,
                category: null,
                error: vscode.l10n.t("Not a localisation file of this project"),
            });
            return;
        }

        const project = this.project;
        const extensionUri = this._extensionUri;
        this._localisation.set(
            page,
            new LocalisationSession(
                {
                    project,
                    extensionUri,
                    post: (message) =>
                        this.post({
                            type: LOCALISATION_ENVELOPE,
                            page,
                            message,
                        }),
                    // A file the grid wrote opens as a page of this browser, beside the one it came from.
                    openFile: (filePath) => {
                        const to = localisationTarget(filePath);
                        ModBrowserPanel.show(
                            extensionUri,
                            project,
                            to.outline,
                            to,
                        );
                    },
                },
                files,
                typeof msg.label === "string" ? msg.label : first.label,
                first.category,
                this._aim.get(page),
            ),
        );
        if (isCredits(first.category)) {
            this._creditsPage = page;
        }
        creditsCrawl.shows(this, this._creditsGrid());
        this.post({
            type: "localisationOpened",
            page,
            category: first.category,
        });
    }

    /** Lets a page's grid go: what is still staged against its files is offered for saving. */
    private async _closeLocalisation(page: string): Promise<void> {
        const session = this._localisation.get(page);
        if (session === undefined) {
            return;
        }
        this._localisation.delete(page);
        if (this._creditsPage === page) {
            this._creditsPage = null;
        }
        creditsCrawl.shows(this, this._creditsGrid());
        await session.promptSaveOnClose();
    }

    /** The grid of the credits page this tab shows, or null while it shows none. */
    private _creditsGrid(): LocalisationSession | null {
        return this._creditsPage === null
            ? null
            : (this._localisation.get(this._creditsPage) ?? null);
    }

    private async _closeEveryLocalisation(): Promise<void> {
        for (const page of [...this._localisation.keys()]) {
            await this._closeLocalisation(page);
        }
    }

    /** Runs one of an entry's actions; anything not in the set is ignored. */
    private async _run(msg: ModBrowserRun): Promise<void> {
        // A story's graph is no page of the browser (#385): the action opens the graph proper, the
        // panel the campaign view opened, on this panel's project.
        if (msg.action === STORY_GRAPH_ACTION) {
            const story = msg.story;
            if (
                typeof story?.campaign === "string" &&
                typeof story.faction === "string"
            ) {
                StoryGraphPanel.show(
                    {
                        campaign: story.campaign,
                        faction: story.faction,
                        scope:
                            typeof story.scope === "string"
                                ? story.scope
                                : undefined,
                        scopeLabel:
                            typeof story.scopeLabel === "string"
                                ? story.scopeLabel
                                : undefined,
                    },
                    this._extensionUri,
                    this.project,
                );
            }
            return;
        }
        const run =
            typeof msg.action === "string"
                ? ACTION_COMMANDS[msg.action]
                : undefined;
        const subject = run?.byName ? msg.name : msg.id;
        if (run && typeof subject === "string" && subject) {
            // The entry's type travels too: one name may be objects of several types.
            await vscode.commands.executeCommand(
                run.command,
                subject,
                this.project.key,
                typeof msg.objectType === "string" ? msg.objectType : undefined,
            );
        }
    }

    private _sendOutline(): void {
        if (this._ready) {
            this.post({ type: "outline", outline: this._outline });
            if (this._target !== null) {
                this.post({ type: "goTo", target: this._target });
                this._target = null;
            }
        }
    }

    /** Tells the webview how many rows a list opens with and one answer holds. */
    private _sendMaxRows(): void {
        if (this._ready) {
            this.post({
                type: "maxRows",
                maxRows: maxRowsFrom(
                    vscode.workspace.getConfiguration().get(MAX_ROWS_SETTING),
                ),
            });
        }
    }

    /** The embedded card is drawn for the same screen as the encyclopedia preview. */
    protected override relayParams(method: string, params: unknown): unknown {
        return method === GET_ENCYCLOPEDIA_ENTRY
            ? {
                  ...(params as object),
                  ...encyclopediaScreenParams(this.project.stores),
              }
            : params;
    }
}

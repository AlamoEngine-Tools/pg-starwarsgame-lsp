// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The host side of the 3D preview: it owns the panel, answers the webview's asset requests, and
// launches the standalone editors.
//
// Assets are fetched one at a time on request rather than pushed with the scene. A capital ship is
// several megabytes of geometry across a dozen models plus its textures, and shipping that as one
// message would stall the extension host and leave the panel blank until all of it arrived.

import * as vscode from "vscode";

import { ModelInspectorPanel } from "./modelInspectorPanel";
import { PanelProject, projectSubjectKey } from "./panelProject";
import {
    GET_MODEL_DETAIL,
    type GetPreviewSceneParams,
    PreviewSourceFile,
} from "./protocol/modelPreview";
import type {
    ModelPreviewRequestGlb,
    ModelPreviewSaveCapture,
    ModelPreviewToHost,
    ModelPreviewToWebview,
} from "./protocol/panels/modelPreview";
import { handoffFile, launchDetached } from "./externalTool";
import { transferPayload } from "./previewTransfer";
import { fetchTexture } from "./textureFetch";
import { clipsToLoad } from "./previewClips";
import { revealDefinition } from "./revealDefinition";
import { type SubjectState, subjectStateFrom } from "./shared/subjectState";
import { readProjectSettings, saveProjectSettings } from "./stores";
import { panelKey, PanelRegistry, WebviewPanelHost } from "./webviewPanelHost";
import { LatestRequest } from "./latestRequest";
import { logLine } from "./log";
import { notifyError, notifyInfo, notifyWarning } from "./notify";
import { sentence } from "./shared/messageText";

/** What the preview is showing, and therefore what to ask the server for. */
export type PreviewSubject =
    | { kind: "object"; objectId: string }
    | { kind: "model"; modelReference: string }
    | { kind: "animation"; animationReference: string };

/** External tools the preview can hand off to. */
interface ExternalTool {
    setting: string;
    label: string;
}

const ALO_VIEWER: ExternalTool = {
    setting: "aet-eaw-edit.tools.aloViewerExecutable",
    label: vscode.l10n.t("AloViewer"),
};

const PARTICLE_EDITOR: ExternalTool = {
    setting: "aet-eaw-edit.tools.particleEditorExecutable",
    label: vscode.l10n.t("Particle Editor"),
};

/**
 * The page CSS the preview needs before its bundle runs.
 *
 * Exported so the playwright harness can serve the same rules rather than its own approximation.
 * The harness had `#root { height: 100% }` and the panel did not, so the viewport filled the frame
 * in every screenshot and collapsed to a sliver in VS Code - the one difference that mattered was
 * the one the harness invented.
 */
export const MODEL_PREVIEW_BODY_STYLE =
    "html, body, #root { height: 100%; margin: 0; padding: 0; overflow: hidden; }";

/**
 * The energy toggle, off by default.
 *
 * The mechanic is implemented in the engine and works, but the shipped game disables it and offers
 * no interface for it - so a modder has to turn it on deliberately, having read what the setting
 * says, rather than finding a pool in the preview that no player will ever see.
 */
const ENERGY_SETTING = "aet-eaw-edit.features.preview.energyPool";

export class ModelPreviewPanel extends WebviewPanelHost<
    ModelPreviewToHost,
    ModelPreviewToWebview
> {
    static readonly viewType = "aetModelPreview";
    private static readonly panels = new PanelRegistry<ModelPreviewPanel>();
    /**
     * Every open preview, for the refresh push.
     *
     * Separate from `panels`, which keys the previews this class OPENED. A preview adopted for a
     * custom editor tab is deliberately absent from that registry - VS Code owns its lifetime and
     * tracking it would risk a double dispose - but a `.alo` opened as a file is exactly as stale
     * as any other when the tree behind it changes, so refresh has to reach it. This set holds
     * both and disposes of nothing.
     */
    private static readonly live = new Set<ModelPreviewPanel>();
    /**
     * Per-subject state, for as long as the window lives.
     *
     * Keyed by project AND subject, the same key the panel registry files panels under, and held on
     * the CLASS rather than the instance so closing a preview and reopening the same subject picks up
     * where it left off. The project is part of the key because two projects can hold an object of
     * one name, and the camera and selection left on one must not greet the other. Deliberately
     * not written to disk - see `setSubjectState`.
     */
    private static readonly subjectStates = new Map<string, SubjectState>();
    private subject: PreviewSubject;
    /**
     * The scene as last sent, serialised.
     *
     * Compared on a refresh so an edit somewhere else in the workspace costs one request and
     * nothing more. Without it every save would re-send the scene, and the webview answers a scene
     * by asking for every part's geometry again.
     */
    private lastScene: string | null = null;
    /** The scene asked for last: a refresh answered after a newer one must not replace it. */
    private readonly scenes = new LatestRequest();
    /** The clips this subject's model has, as the scene reported them. */
    private sceneAnimations: string[] = [];
    /** The file the subject's name resolved to, as the scene reported it - what a hand-off opens. */
    private sceneSourceFile: PreviewSourceFile | null = null;
    /**
     * The map environment the unit is assembled for, or null for its default model.
     *
     * Held on the panel rather than in `subjectStates`, so it resets when the preview opens: which
     * map the unit stands on is a question asked of this look at it, not a fact about the unit.
     */
    private environment: string | null = null;
    /**
     * The model whose animations the scene plays in place of the game's own (#164), or null for
     * the game's.
     *
     * Held on the panel as the environment is, so it resets when the preview opens: a set picked
     * to look at is a question asked of this look at the subject, not a fact about it.
     */
    private animationSet: string | null = null;
    /** Whether the reader picked a set at all: the game's own one picked back is no name above. */
    private animationSetPicked = false;

    private constructor(
        // Kept, not just passed up: opening the inspector tab needs it again later.
        private readonly extensionUri: vscode.Uri,
        project: PanelProject,
        subject: PreviewSubject,
        title: string,
        adopt?: vscode.WebviewPanel,
    ) {
        super(
            extensionUri,
            {
                project,
                viewType: ModelPreviewPanel.viewType,
                title,
                column: vscode.ViewColumn.Active,
                script: "modelPreview.js",
                // #root needs the height too, not just html and body. The shell is `height: 100%`, which
                // resolves against #root - and a plain div is auto-height, so without this the whole
                // preview collapses to its content and sits squashed against the top of the tab with the
                // viewport a few pixels tall.
                bodyStyle: MODEL_PREVIEW_BODY_STYLE,
                // three.js hands decoded texture pixels to the GPU through a blob URL.
                allowBlobImages: true,
            },
            adopt,
        );

        this.subject = subject;

        ModelPreviewPanel.live.add(this);
        this.onDidDispose(() => ModelPreviewPanel.live.delete(this));

        // The energy toggle, pushed again whenever it changes. Only the extension host can read
        // configuration, so the webview cannot ask - and a reader who turns energy on wants to see
        // it in the preview they already have open, not after a reload.
        const watch = vscode.workspace.onDidChangeConfiguration((event) => {
            if (event.affectsConfiguration(ENERGY_SETTING)) {
                this.sendPreviewFeatures();
            }
        });

        this.onDidDispose(() => watch.dispose());
    }

    private get stateKey(): string {
        return projectSubjectKey(this.project.key, subjectKey(this.subject));
    }

    /**
     * Drives a panel VS Code created for a custom editor.
     *
     * Not tracked in the registry: VS Code owns an editor tab's lifetime and already prevents a
     * second tab for the same file, so tracking it would only risk disposing a panel twice.
     */
    static adopt(
        extensionUri: vscode.Uri,
        project: PanelProject,
        subject: PreviewSubject,
        title: string,
        panel: vscode.WebviewPanel,
    ): ModelPreviewPanel {
        return new ModelPreviewPanel(
            extensionUri,
            project,
            subject,
            title,
            panel,
        );
    }

    /**
     * Opens, or reveals and retargets, the preview for one subject, filed under its project: two
     * projects' objects of one name open two previews, each on its own server.
     */
    static show(
        extensionUri: vscode.Uri,
        project: PanelProject,
        subject: PreviewSubject,
        title: string,
    ): ModelPreviewPanel {
        // One panel per subject: opening the same model twice should not give two GPU contexts, and
        // two panels for one thing is a way to run out of them.
        const key = panelKey(subjectKey(subject));
        const existing = ModelPreviewPanel.panels.get(project.key, key);

        if (existing !== undefined) {
            existing.reveal();
            return existing;
        }

        return ModelPreviewPanel.panels.track(
            key,
            new ModelPreviewPanel(extensionUri, project, subject, title),
        );
    }

    static disposeAll(): void {
        ModelPreviewPanel.panels.disposeAll();
    }

    /**
     * Re-reads the tree behind every open preview.
     *
     * Called on <c>aet/previewSceneChanged</c>, which the server pushes once the new index is live -
     * so this reads the edit rather than racing it. Only the notifying project's previews re-read.
     *
     * @param assetsChanged The server saw an asset file change on disk (`aet/previewAssetsChanged`).
     *     The scene is then sent even when it is the one already shown: the webview asks for every
     *     model and texture again with the version it holds, and is sent the ones that changed.
     */
    static refreshAll(projectKey: string, assetsChanged = false): void {
        for (const panel of ModelPreviewPanel.live) {
            if (panel.project.key === projectKey) {
                void panel.sendScene(true, assetsChanged);
            }
        }
    }

    /**
     * Tells every open preview to ask for its effects again.
     *
     * Called once the servers have restarted on a changed shader or game folder (#395). Every
     * project's previews, because the settings are the window's, and every project's server
     * restarted on them.
     */
    static refetchEffectsAll(): void {
        for (const panel of ModelPreviewPanel.live) {
            panel.post({ type: "refetchEffects" });
        }
    }

    /**
     * Passes the Select All command to the preview in front, which knows where its keys are.
     *
     * The command is bound on the preview's tab alone, so one of the previews is in front: a panel
     * this class opened or the editor of a model file. `live` holds both, `panels` only the first.
     */
    static selectAll(): void {
        for (const panel of ModelPreviewPanel.live) {
            if (panel.panel.active) {
                panel.post({ type: "selectAll" });
                return;
            }
        }
    }

    protected async onMessage(message: ModelPreviewToHost): Promise<void> {
        switch (message.type) {
            case "ready":
                // The room first, so the viewport is set up the way the reader left it before any
                // geometry lands - otherwise the grid and the lights visibly snap a frame later.
                // After the documents are read: the room and the weapon bench live in the server's
                // documents (#505), and the webview saves them back WHOLE, so a room sent before they
                // were read would be a default that the first toggle writes over the stored one.
                await this.project.stores.loaded();
                this.post({
                    type: "viewerSettings",
                    settings: this.project.stores.viewerSettings.read(),
                    // Beside the room rather than inside it: the two are at different TIERS -
                    // the room follows the person, these follow the project. See `stores`.
                    project: readProjectSettings(
                        this.project.stores,
                        this.project.key,
                    ),
                    subject:
                        ModelPreviewPanel.subjectStates.get(this.stateKey) ??
                        null,
                });

                this.sendPreviewFeatures();

                // A preview is the ONE thing here VS Code opens by itself: a model tab left open
                // when the window was closed is restored on startup, and resolved long before the
                // server has finished starting. Asking straight away failed once, nothing asked
                // again, and the tab stayed blank until the file was closed and reopened by hand.
                // Waiting costs a fresh open nothing - it is already ready by then.
                await this.project.gateway.whenReady();
                await this.sendScene();
                return;

            case "setViewerSettings":
                this.project.stores.viewerSettings.save(message.settings);
                return;

            case "setProjectSettings":
                saveProjectSettings(
                    this.project.stores,
                    this.project.key,
                    message.project,
                );
                return;

            case "setSubjectState":
                // Session-scoped and NOT persisted: a model's damage state, detail level and hidden
                // meshes describe that model, and restoring them across a restart would fight the
                // opening rules - a fresh preview must open undamaged and at full detail.
                ModelPreviewPanel.subjectStates.set(
                    this.stateKey,
                    subjectStateFrom(message.state),
                );
                return;

            case "saveCapture":
                await this.saveCapture(message);
                return;

            case "requestGlb":
                await this.sendGlb(message);
                return;

            case "requestModelDetail":
                await this.sendModelDetail(message.modelReference);
                return;

            case "openInspector":
                this.openInspector(message.subject);
                return;

            case "updateInspector":
                // Retargets a tab that is open and does nothing if none is. The preview sends this
                // whenever the row's facts change, so it must NOT be able to open one - a reader
                // who closed the tab would have it spring back the next time they ticked a box.
                ModelInspectorPanel.update(this.project.key, message.subject);
                return;

            case "requestTexture":
                await this.sendTexture(
                    message.name,
                    message.have,
                    message.request,
                );
                return;

            case "requestParticleSystem":
                await this.sendParticleSystem(message.name);
                return;

            case "requestShader":
                await this.sendShader(message.name);
                return;

            case "requestProjectile":
                await this.sendProjectile(message.name);
                return;

            case "obtainShaders":
                // The setup flow already exists as a command; this only makes it reachable from the
                // place the reader finds out they need it, instead of the command palette alone.
                await vscode.commands.executeCommand(
                    "aet-eaw-edit.shaders.obtain",
                );
                return;

            case "revealDefinition":
                // A row in the panel holds a name and the type it should be - an ability's
                // GUI_Activated_Ability_Name, say - and nothing else. There is no document behind
                // it to run textDocument/definition against, because the server assembled the row
                // out of several files.
                await revealDefinition(
                    this.project,
                    message.value,
                    message.referenceType,
                );
                return;

            case "openExternal":
                await this.openExternal(
                    message.tool === "particles" ? PARTICLE_EDITOR : ALO_VIEWER,
                );
                return;

            case "setEnvironment":
                // As a refresh: the reader's damage state, detail level and camera stay, and only the
                // unit's model changes under them.
                this.environment = message.environment;
                await this.sendScene(true);
                return;

            case "setAnimationSet":
                // As a refresh too: the camera and the reader's state stay, the clips change.
                this.animationSet = message.animationSet;
                this.animationSetPicked = true;
                await this.sendScene(true);
                return;

            case "requestAnimationSets": {
                const sets = await this.project.gateway.request(
                    "aet/getAnimationSets",
                    {},
                );
                // An empty list on a failure: the two sets the scene itself names stay on offer.
                this.post({
                    type: "animationSets",
                    sets: sets.ok ? sets.value.sets : [],
                });
                return;
            }

            default:
                return;
        }
    }

    /**
     * Which optional mechanics this preview shows.
     *
     * The webview defaults every one of them to OFF, so a panel that never receives this - an older
     * host, a message lost on startup - stays in the safe state rather than offering a mechanic the
     * shipped game disables.
     */
    private sendPreviewFeatures(): void {
        this.post({
            type: "previewFeatures",
            features: {
                energyPool:
                    vscode.workspace
                        .getConfiguration()
                        .get<boolean>(ENERGY_SETTING) === true,
            },
        });
    }

    /**
     * Writes a rendered frame to a file the reader chooses.
     *
     * The webview hands over bytes because it CANNOT do this itself: a webview has no filesystem,
     * and a `data:` link in one is inert - the viewer's sandbox blocks a download the page starts.
     * So the picture is made where the GPU is and written where the API is.
     */
    private async saveCapture(message: ModelPreviewSaveCapture): Promise<void> {
        const dataUrl = message.dataUrl;
        const comma = dataUrl.indexOf(",");

        if (!dataUrl.startsWith("data:image/png;base64,") || comma < 0) {
            void notifyError(
                sentence(
                    vscode.l10n.t("The preview produced no image to save."),
                ),
            );
            return;
        }

        const target = await vscode.window.showSaveDialog({
            defaultUri: vscode.Uri.file(message.fileName),
            filters: { Images: ["png"] },
        });

        if (target === undefined) {
            return;
        }

        await vscode.workspace.fs.writeFile(
            target,
            Buffer.from(dataUrl.slice(comma + 1), "base64"),
        );

        // Said out loud, and with a way to act on it: a file written somewhere the reader chose but
        // cannot see is a file they will look for in the wrong place.
        const open = vscode.l10n.t("Open");
        const chosen = await notifyInfo(
            sentence(
                vscode.l10n.t(
                    "Saved {0}.",
                    target.path.split("/").pop() ??
                        vscode.l10n.t("the capture"),
                ),
            ),
            open,
        );

        if (chosen === open) {
            await vscode.commands.executeCommand("vscode.open", target);
        }
    }

    /**
     * Opens the inspector on a row, and arranges to hear when the reader closes it.
     *
     * The preview marks the row it is inspecting, and the tab is its own editor - the reader can
     * close it from the tab bar, which the webview cannot see. So the close is reported back rather
     * than left for the mark to go stale on a tab that is no longer there.
     */
    private openInspector(subject: unknown): void {
        const alreadyOpen = ModelInspectorPanel.isOpen(this.project.key);
        const inspector = ModelInspectorPanel.show(
            this.extensionUri,
            this.project,
            subject,
        );

        if (!alreadyOpen) {
            inspector.onDidDispose(() =>
                this.post({ type: "inspectorClosed" }),
            );
        }
    }

    private async sendScene(
        refresh = false,
        assetsChanged = false,
    ): Promise<void> {
        const current = this.scenes.begin();
        const result = await this.project.gateway.request(
            "aet/getPreviewScene",
            requestFor(this.subject, this.environment, this.animationSet),
        );
        if (!current()) {
            return;
        }

        if (!result.ok) {
            // Said out loud on an open, because the panel would otherwise sit empty with no reason
            // given. Kept quiet on a refresh: the model on screen is still the last good one, and a
            // failed background re-read is not worth a modal over the top of it.
            if (!refresh) {
                void notifyError(
                    sentence(
                        vscode.l10n.t(
                            "EaWEdit: Could not build the preview scene. {0}",
                            result.message,
                        ),
                    ),
                );
            }
            return;
        }

        const serialised = JSON.stringify(result.value.scene);

        // Nothing about THIS subject moved, so nothing is sent. The notification cannot say which
        // previews an edit touches, so every open one asks - and without this, editing any file in
        // the workspace would throw away every part's geometry and build it all again. An asset
        // changed on disk is the exception: the scene reads the same and what it draws does not.
        if (refresh && !assetsChanged && serialised === this.lastScene) {
            return;
        }

        this.lastScene = serialised;

        // Kept for the GLB request that follows: the scene is what knows which clips exist for this
        // model, and the geometry has to be baked with them or the picker has nothing to offer.
        this.sceneAnimations = result.value.scene.animations ?? [];
        this.sceneSourceFile = result.value.scene.sourceFile ?? null;

        // The reader's own state goes FIRST, exactly as it does on open: the webview holds it in a
        // ref and applies it after the scene handler has reset everything. Without it, a refresh
        // would put the damage state, the detail level and the chosen clip back to defaults every
        // time the file was saved.
        if (refresh) {
            this.post({
                type: "viewerSettings",
                settings: this.project.stores.viewerSettings.read(),
                project: readProjectSettings(
                    this.project.stores,
                    this.project.key,
                ),
                subject:
                    ModelPreviewPanel.subjectStates.get(this.stateKey) ?? null,
            });
        }

        this.post({ type: "scene", scene: result.value.scene, refresh });
    }

    private async sendGlb(message: ModelPreviewRequestGlb): Promise<void> {
        const modelReference = message.modelReference;

        const result = await this.project.gateway.request("aet/getModelGlb", {
            modelReference,
            animations: [
                ...clipsToLoad({
                    own: Array.isArray(message.animations)
                        ? message.animations
                        : undefined,
                    opened:
                        this.subject.kind === "animation"
                            ? this.subject.animationReference
                            : null,
                    setPicked: this.animationSetPicked,
                    scene: this.sceneAnimations,
                }),
            ],
            // The version the webview holds: for the same one the server offers no bytes.
            have: message.have,
        });

        this.post({
            type: "glb",
            partId: message.partId,
            // Echoed: two refreshes close together ask for a part twice, and the webview takes
            // only the reply to its latest request.
            request: message.request,
            attachToPartId: message.attachToPartId,
            attachBone: message.attachBone,
            animations: result.ok ? result.value.animations : [],
            ...(await transferPayload(
                message.have,
                result.ok ? result.value : { error: result.message },
                logLine,
            )),
        });
    }

    /**
     * What is inside a model, for the inspector.
     *
     * Asked for separately from the GLB and only when a panel wants it: a Star Destroyer's bone
     * matrices have no business in the load path of a preview nobody inspects.
     */
    private async sendModelDetail(modelReference: string): Promise<void> {
        const result = await this.project.gateway.request(GET_MODEL_DETAIL, {
            modelReference,
        });

        this.post({
            type: "modelDetail",
            modelReference,
            result: result.ok
                ? result.value
                : { detail: null, error: result.message },
        });
    }

    private async sendParticleSystem(name: string): Promise<void> {
        const result = await this.project.gateway.request(
            "aet/getParticleSystem",
            { name },
        );

        this.post({
            type: "particleSystem",
            name,
            result: result.ok
                ? result.value
                : { system: null, error: result.message },
        });
    }

    /**
     * One projectile's values, for "fill from a projectile".
     *
     * Not cached the way textures are: the reader picks one at a time and deliberately, and a stale
     * answer after an edit to the projectile's own XML would be worse than the round trip costs.
     */
    private async sendProjectile(name: string): Promise<void> {
        const result = await this.project.gateway.request("aet/getProjectile", {
            name,
        });

        this.post({
            type: "projectile",
            name,
            result: result.ok
                ? result.value
                : { projectile: null, error: result.message },
        });
    }

    private async sendShader(name: string): Promise<void> {
        const result = await this.project.gateway.request(
            "aet/getShaderSource",
            { name },
        );

        this.post({
            type: "shader",
            name,
            result: result.ok
                ? result.value
                : {
                      source: null,
                      hasManagedShaders: false,
                      error: result.message,
                  },
        });
    }

    /**
     * One texture, or the word that the webview's copy still stands.
     *
     * Not deduplicated here: the webview asks for a name once per scene and says which version it
     * holds, and the server answers a version that still stands without reading the file.
     */
    private async sendTexture(
        name: string,
        have?: string,
        request?: number,
    ): Promise<void> {
        if (name === "") {
            return;
        }

        this.post({
            type: "texture",
            name,
            request,
            ...(await fetchTexture(this.project.gateway, name, { have })),
        });
    }

    /**
     * Hands the current subject to a standalone editor.
     *
     * The preview is read-only by design; these tools are where the editing happens. The path is a
     * setting and nothing is guessed - the extension does not search for an install.
     */
    private async openExternal(tool: ExternalTool): Promise<void> {
        const executable = vscode.workspace
            .getConfiguration()
            .get<string>(tool.setting)
            ?.trim();

        if (executable === undefined || executable === "") {
            const choice = await notifyWarning(
                sentence(
                    vscode.l10n.t(
                        "EaWEdit: No path is configured for {0}.",
                        tool.label,
                    ),
                ),
                vscode.l10n.t("Open settings"),
            );

            if (choice === vscode.l10n.t("Open settings")) {
                await vscode.commands.executeCommand(
                    "workbench.action.openSettings",
                    tool.setting,
                );
            }
            return;
        }

        // The webview disables the button when there is no file, so this is the stale-scene case:
        // pressed in the moment between a refresh and the next scene.
        const file = handoffFile(
            subjectFile(this.subject),
            this.sceneSourceFile,
        );
        if (file === null) {
            void notifyWarning(
                sentence(
                    vscode.l10n.t(
                        "EaWEdit: No file to open in {0}.",
                        tool.label,
                    ),
                ),
            );
            return;
        }

        try {
            await launchDetached(executable, file);
        } catch (error) {
            const reason =
                error instanceof Error ? error.message : String(error);
            void notifyError(
                sentence(
                    vscode.l10n.t(
                        "EaWEdit: Could not start {0} - {1}",
                        tool.label,
                        reason,
                    ),
                ),
            );
        }
    }
}

/** Identifies a panel, so the same subject reveals rather than opening a second one. */
function subjectKey(subject: PreviewSubject): string {
    switch (subject.kind) {
        case "object":
            return `object:${subject.objectId}`;
        case "model":
            return `model:${subject.modelReference}`;
        default:
            return `animation:${subject.animationReference}`;
    }
}

/** The request for a subject's scene: one of its fields, typed, so a misspelled one cannot compile. */
function requestFor(
    subject: PreviewSubject,
    environment: string | null,
    animationSet: string | null,
): GetPreviewSceneParams {
    const set: Pick<GetPreviewSceneParams, "animationSet"> =
        animationSet === null ? {} : { animationSet };

    switch (subject.kind) {
        case "object":
            return environment === null
                ? { objectId: subject.objectId, ...set }
                : { objectId: subject.objectId, environment, ...set };
        case "model":
            return { modelReference: subject.modelReference, ...set };
        default:
            return { animationReference: subject.animationReference, ...set };
    }
}

/** The file a subject came from, or null when it came from XML rather than a file. */
function subjectFile(subject: PreviewSubject): string | null {
    switch (subject.kind) {
        case "model":
            return uriToPath(subject.modelReference);
        case "animation":
            return uriToPath(subject.animationReference);
        default:
            return null;
    }
}

function uriToPath(reference: string): string | null {
    if (!reference.startsWith("file://")) {
        // A bare model name is not a path. The file the scene resolved it to stands in for it.
        return null;
    }

    return vscode.Uri.parse(reference).fsPath;
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The model preview's commands: a model, an assembled unit, the shaders and the preview cache; and
// the asset viewers beside it, a texture's and a sound's.

import * as vscode from "vscode";

import { LspGateway } from "../lsp/lspGateway";
import {
    type ModelPickItem,
    modelPickItems,
    pickedModelName,
    previewSubjectFor,
} from "../modelPicker";
import { ModelPreviewPanel } from "../modelPreviewPanel";
import { offerShaderSources } from "../shaderSources";
import { SoundPlayerPanel, type SoundSubjectKind } from "../soundPlayerPanel";
import { TextureViewerPanel } from "../textureViewerPanel";

import type { HostDeps } from "./host";
import { notifyInfo } from "../notify";
import { sentence } from "../shared/messageText";

/**
 * Asks which model to preview, from every model the project can reach - its own, its dependencies'
 * and the base game's - so a model that is not in the explorer can be found without its name.
 *
 * A QuickPick that also accepts what was typed: the list is the asset catalog, and a model saved a
 * moment ago may not be in it yet.
 */
async function pickModel(gateway: LspGateway): Promise<string | null> {
    const result = await gateway.requestOrReport(
        "aet/listModels",
        {},
        vscode.l10n.t("Could not list models"),
    );
    if (!result) {
        return null;
    }

    const pick = vscode.window.createQuickPick<ModelPickItem>();
    pick.title = vscode.l10n.t("Preview Model");
    pick.placeholder = vscode.l10n.t(
        "Model file name, e.g. EV_StarDestroyer.ALO",
    );
    pick.matchOnDescription = true;
    pick.items = modelPickItems(result.models);

    const name = await new Promise<string | null>((resolve) => {
        pick.onDidAccept(() => {
            resolve(pickedModelName(pick.activeItems[0], pick.value));
            pick.hide();
        });
        pick.onDidHide(() => resolve(null));
        pick.show();
    });

    pick.dispose();
    return name;
}

/**
 * Asks which texture to view, from the Mod Browser's list of textures - the project's own, its
 * dependencies' and the game's. What was typed is taken too, as the model picker takes it.
 */
async function pickTexture(gateway: LspGateway): Promise<string | null> {
    const result = await gateway.requestOrReport(
        "aet/getSymbolPage",
        { page: "textures" },
        vscode.l10n.t("Could not list textures"),
    );
    if (!result) {
        return null;
    }

    const pick = vscode.window.createQuickPick<ModelPickItem>();
    pick.title = vscode.l10n.t("View Texture");
    pick.placeholder = vscode.l10n.t("Texture file name, e.g. Splash.dds");
    pick.matchOnDescription = true;
    pick.items = result.rows.map((row) => ({
        label: row.name,
        description:
            row.origin === "game"
                ? vscode.l10n.t("Base game")
                : (row.originName ?? vscode.l10n.t("Project")),
    }));

    const name = await new Promise<string | null>((resolve) => {
        pick.onDidAccept(() => {
            resolve(pickedModelName(pick.activeItems[0], pick.value));
            pick.hide();
        });
        pick.onDidHide(() => resolve(null));
        pick.show();
    });

    pick.dispose();
    return name;
}

/**
 * Asks what to play, from the Mod Browser's lists of sounds and SFX events - the project's own, its
 * dependencies' and the game's. A sound is played by its path, which the row's id is, an event by its
 * name; what was typed is taken as a sound.
 */
async function pickSound(
    gateway: LspGateway,
): Promise<{ id: string; kind: SoundSubjectKind } | null> {
    const [sounds, events] = await Promise.all([
        gateway.requestOrReport(
            "aet/getSymbolPage",
            { page: "audio" },
            vscode.l10n.t("Could not list sounds"),
        ),
        gateway.request("aet/getSymbolPage", { page: "xml:SFXEvent" }),
    ]);
    if (!sounds) {
        return null;
    }

    const pick = vscode.window.createQuickPick<
        ModelPickItem & { id: string; subjectKind: SoundSubjectKind }
    >();
    pick.title = vscode.l10n.t("Play Sound");
    pick.placeholder = vscode.l10n.t(
        "Sound file name, game-relative path or SFX event",
    );
    pick.matchOnDescription = true;
    const origin = (row: { origin: string; originName?: string | null }) =>
        row.origin === "game"
            ? vscode.l10n.t("Base game")
            : (row.originName ?? vscode.l10n.t("Project"));
    pick.items = [
        ...sounds.rows.map((row) => ({
            id: row.id,
            subjectKind: "file" as const,
            label: row.name,
            description: origin(row),
        })),
        ...(events.ok ? events.value.rows : []).map((row) => ({
            id: row.id,
            subjectKind: "sfxEvent" as const,
            label: row.name,
            description: vscode.l10n.t("SFX event - {0}", origin(row)),
        })),
    ];

    const picked = await new Promise<{
        id: string;
        kind: SoundSubjectKind;
    } | null>((resolve) => {
        pick.onDidAccept(() => {
            const active = pick.activeItems[0];
            const typed = pick.value.trim();
            resolve(
                active
                    ? { id: active.id, kind: active.subjectKind }
                    : typed
                      ? { id: typed, kind: "file" }
                      : null,
            );
            pick.hide();
        });
        pick.onDidHide(() => resolve(null));
        pick.show();
    });

    pick.dispose();
    return picked;
}

export function register(
    context: vscode.ExtensionContext,
    deps: HostDeps,
): void {
    const { commandProjectKey, gatewayFor, panelProject } = deps;

    context.subscriptions.push(
        vscode.commands.registerCommand(
            "aet-eaw-edit.lsp.previewModel",
            async (referenceArg?: string, projectKeyArg?: string) => {
                const projectKey = projectKeyArg ?? (await commandProjectKey());
                if (projectKey === null) {
                    return;
                }
                const lsp = gatewayFor(projectKey);
                if (!lsp.requireRunning()) {
                    return;
                }

                const name = referenceArg?.trim() || (await pickModel(lsp));
                if (!name) {
                    return;
                }

                ModelPreviewPanel.show(
                    context.extensionUri,
                    panelProject(projectKey),
                    previewSubjectFor(name),
                    name,
                );
            },
        ),
    );

    // The texture viewer (#498): a texture's default action in the Mod Browser, and a command of its own.
    context.subscriptions.push(
        vscode.commands.registerCommand(
            "aet-eaw-edit.lsp.viewTexture",
            async (nameArg?: string, projectKeyArg?: string) => {
                const projectKey = projectKeyArg ?? (await commandProjectKey());
                if (projectKey === null) {
                    return;
                }
                const lsp = gatewayFor(projectKey);
                if (!lsp.requireRunning()) {
                    return;
                }

                const name = nameArg?.trim() || (await pickTexture(lsp));
                if (!name) {
                    return;
                }

                await TextureViewerPanel.show(
                    context.extensionUri,
                    panelProject(projectKey),
                    name,
                );
            },
        ),
    );

    // The sound player (#499): a sound's and an SFX event's default action in the Mod Browser, and a
    // command of its own. An entry's type says which it is; the picker's row says it otherwise.
    context.subscriptions.push(
        vscode.commands.registerCommand(
            "aet-eaw-edit.lsp.playSound",
            async (
                pathArg?: string,
                projectKeyArg?: string,
                objectTypeArg?: string,
            ) => {
                const projectKey = projectKeyArg ?? (await commandProjectKey());
                if (projectKey === null) {
                    return;
                }
                const lsp = gatewayFor(projectKey);
                if (!lsp.requireRunning()) {
                    return;
                }

                const given = pathArg?.trim();
                const subject = given
                    ? {
                          id: given,
                          kind: (objectTypeArg?.toLowerCase() === "sfxevent"
                              ? "sfxEvent"
                              : "file") as SoundSubjectKind,
                      }
                    : await pickSound(lsp);
                if (!subject) {
                    return;
                }

                await SoundPlayerPanel.show(
                    context.extensionUri,
                    panelProject(projectKey),
                    subject.id,
                    subject.kind,
                );
            },
        ),
    );

    // Never wired to activation: a modder who has not asked for shader-accurate previews should not
    // be nagged about a download they may not want.
    context.subscriptions.push(
        vscode.commands.registerCommand(
            "aet-eaw-edit.shaders.obtain",
            async () => {
                await offerShaderSources(context);
            },
        ),
    );

    context.subscriptions.push(
        vscode.commands.registerCommand(
            "aet-eaw-edit.lsp.clearPreviewCache",
            async () => {
                const projectKey = await commandProjectKey();
                if (projectKey === null) {
                    return;
                }
                // The cache is the server's: it knows the project's folder and stops a build that
                // would fill it again.
                const result = await gatewayFor(projectKey).requestOrReport(
                    "aet/clearPreviewCache",
                    {},
                    vscode.l10n.t("Could not clear the preview cache"),
                );
                if (result) {
                    void notifyInfo(
                        sentence(
                            vscode.l10n.t(
                                "Preview cache cleared - {0} converted models removed.",
                                result.removed,
                            ),
                        ),
                    );
                }
            },
        ),
    );

    context.subscriptions.push(
        vscode.commands.registerCommand(
            "aet-eaw-edit.lsp.previewAssembledUnit",
            async (objectIdArg?: string, projectKeyArg?: string) => {
                const projectKey = projectKeyArg ?? (await commandProjectKey());
                if (projectKey === null) {
                    return;
                }
                const lsp = gatewayFor(projectKey);
                if (!lsp.requireRunning()) {
                    return;
                }

                let objectId = objectIdArg;
                if (!objectId) {
                    objectId = await vscode.window.showInputBox({
                        title: vscode.l10n.t("Preview Assembled Unit"),
                        prompt: vscode.l10n.t(
                            "Name of the GameObject to assemble, e.g. Generic_Star_Destroyer",
                        ),
                        validateInput: (v) =>
                            v?.trim()
                                ? null
                                : sentence(
                                      vscode.l10n.t("Object name is required."),
                                  ),
                    });
                }
                if (!objectId?.trim()) {
                    return;
                }

                const id = objectId.trim();
                ModelPreviewPanel.show(
                    context.extensionUri,
                    panelProject(projectKey),
                    { kind: "object", objectId: id },
                    id,
                );
            },
        ),
    );
}

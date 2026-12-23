// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The story commands: the story graph and a campaign set's rename.

import * as vscode from "vscode";

import { type SetRename, setNameProblem } from "../campaignSet";
import { ModBrowserPanel } from "../modBrowserPanel";
import { storyTarget } from "../modBrowserTarget";
import { type StoryGraphTarget, graphTargets } from "../storyGraphTarget";

import type { HostDeps } from "./host";
import { notifyInfo, notifyWarning } from "../notify";
import { sentence } from "../shared/messageText";

/** The story to open, for a caller that knows it; the palette asks. */
interface StoryRequest {
    campaignName?: string;
    factionName?: string;
}

export function register(
    context: vscode.ExtensionContext,
    deps: HostDeps,
): void {
    const { commandProjectKey, panelProject, runningProject } = deps;

    context.subscriptions.push(
        // Opens a story's page in the project's Mod Browser, beneath its campaign (#386): the graph
        // is that page's action. A story is one campaign FACTION, so the palette asks over a flat list
        // of every pair, rather than with a campaign prompt followed by a faction prompt.
        vscode.commands.registerCommand(
            "aet-eaw-edit.lsp.openStoryGraph",
            async (asked?: StoryRequest) => {
                const project = runningProject(await commandProjectKey());
                if (!project) {
                    return;
                }
                const { projectKey, lsp } = project;

                let target: StoryGraphTarget | undefined =
                    asked?.campaignName && asked.factionName
                        ? {
                              campaign: asked.campaignName,
                              faction: asked.factionName,
                          }
                        : undefined;

                if (!target) {
                    const result = await lsp.requestOrReport(
                        "aet/getStoryPlots",
                        {},
                        vscode.l10n.t("Cannot load story campaigns"),
                    );
                    if (!result) {
                        return;
                    }
                    if (result.error) {
                        notifyWarning(
                            sentence(
                                vscode.l10n.t("EaWEdit: {0}", result.error),
                            ),
                        );
                        return;
                    }

                    const items = graphTargets(result.campaigns ?? []);
                    if (!items.length) {
                        notifyInfo(
                            sentence(
                                vscode.l10n.t(
                                    "EaWEdit: No story campaigns found in this workspace.",
                                ),
                            ),
                        );
                        return;
                    }
                    const picked = await vscode.window.showQuickPick(items, {
                        title: vscode.l10n.t("Open Story Graph"),
                        placeHolder: vscode.l10n.t(
                            "Select a campaign faction or one of its battles",
                        ),
                    });
                    target = picked?.target;
                }
                if (target) {
                    const to = storyTarget(target);
                    ModBrowserPanel.show(
                        context.extensionUri,
                        panelProject(projectKey),
                        to.outline,
                        to,
                    );
                }
            },
        ),
        // A Campaign_Set has no declaration of its own: it is the value every member writes. The
        // server's rename rewrites that value in every member the project owns, so this asks it
        // at one of them - the position the campaign list gave the set - and applies the edit as
        // the refactoring it is, which saves the files it touched when the editor is set to.
        vscode.commands.registerCommand(
            "aet-eaw-edit.lsp.renameCampaignSet",
            async (asked?: SetRename) => {
                const { at, set: current } = asked ?? {};
                if (!at || !current) {
                    return;
                }
                const entered = await vscode.window.showInputBox({
                    title: vscode.l10n.t("Rename Set"),
                    prompt: vscode.l10n.t(
                        "New name for every member in the project",
                    ),
                    value: current,
                    validateInput: (value) => setNameProblem(value, current),
                });
                if (entered === undefined) {
                    return;
                }
                const refuse = (reason: string): void => {
                    notifyWarning(
                        sentence(
                            vscode.l10n.t(
                                "EaWEdit: Cannot rename the set '{0}' - {1}",
                                current,
                                reason,
                            ),
                        ),
                    );
                };
                try {
                    const uri = vscode.Uri.parse(at.uri);
                    const document =
                        await vscode.workspace.openTextDocument(uri);
                    // The position is the feed's, and the file may have moved on since: a rename
                    // asked one line off would rename whatever stands there now.
                    const written = document.getText(
                        new vscode.Range(
                            at.line,
                            at.column,
                            at.line,
                            at.column + current.length,
                        ),
                    );
                    if (written.toLowerCase() !== current.toLowerCase()) {
                        refuse(
                            vscode.l10n.t(
                                "the campaign file changed since the list was read",
                            ),
                        );
                        return;
                    }
                    const edit = await vscode.commands.executeCommand<
                        vscode.WorkspaceEdit | undefined
                    >(
                        "vscode.executeDocumentRenameProvider",
                        uri,
                        new vscode.Position(at.line, at.column),
                        entered.trim(),
                    );
                    if (!edit || edit.size === 0) {
                        refuse(
                            vscode.l10n.t(
                                "it cannot be renamed at its place in the file",
                            ),
                        );
                        return;
                    }
                    if (
                        !(await vscode.workspace.applyEdit(edit, {
                            isRefactoring: true,
                        }))
                    ) {
                        refuse(vscode.l10n.t("the edit was not applied"));
                    }
                } catch (e) {
                    refuse(String(e));
                }
            },
        ),
    );
}

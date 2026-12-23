// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The localisation commands: opening, creating, converting and exporting text files.

import * as l10n from "@vscode/l10n";
import * as path from "path";
import * as vscode from "vscode";

import { cfg } from "../hostSettings";
import { creditsCrawl } from "../creditsCrawl";
import { formatChoices, formatOutcome } from "../localisationProjectFormat";
import { ModBrowserPanel } from "../modBrowserPanel";
import { localisationTarget } from "../modBrowserTarget";
import type { LspGateway } from "../lsp/lspGateway";
import { LOC_CATEGORY, type LocProjectInfo } from "../protocol";
import {
    CONVERTIBLE_FORMATS,
    type ConvertibleFormat,
    type FormatItem,
    formatItems,
} from "../shared/localisationFormats";

import type { HostDeps } from "./host";
import { notifyError, notifyInfo, notifyWarning } from "../notify";
import { sentence } from "../shared/messageText";

/** A file a command is asked to act on, by the panel it is shown in (#386). */
interface FileRequest {
    filePath?: string;
    /** The asking panel's project (#276). */
    projectKey?: string;
}

/**
 * Asks which localisation file of a project is meant, for a command run from the palette: its texts
 * first, then its credits. Undefined where nothing was picked, and where the project has none, which is
 * said.
 */
async function askForFile(
    lsp: LspGateway,
    placeHolder: string,
    /** The files the command can do something with; all of them without it. */
    suits: (file: LocProjectInfo) => boolean = () => true,
): Promise<LocProjectInfo | undefined> {
    const result = await lsp.requestOrReport(
        "aet/getLocalisationProjects",
        {},
        vscode.l10n.t("Could not list localisation files"),
    );
    if (!result) {
        return undefined;
    }
    const files = (result.projects ?? []).filter(suits);
    if (files.length === 0) {
        notifyWarning(
            sentence(vscode.l10n.t("EaWEdit: No localisation file found.")),
        );
        return undefined;
    }
    const picked = await vscode.window.showQuickPick(
        files
            .sort(
                (a, b) =>
                    // "text" after "credits" by name: the texts are what is usually meant.
                    b.category.localeCompare(a.category) ||
                    a.label.localeCompare(b.label),
            )
            .map((file) => ({
                label: file.label,
                description:
                    file.category === LOC_CATEGORY.credits
                        ? vscode.l10n.t("Credits")
                        : vscode.l10n.t("Text"),
                detail: file.filePath,
                file,
            })),
        { placeHolder },
    );
    return picked?.file;
}

/** A compiled DAT is the game's: it has no text to open, and is what an export writes. */
function isCompiled(file: LocProjectInfo): boolean {
    return file.filePath.toLowerCase().endsWith(".dat");
}

/** Opens a localisation file's page in its project's Mod Browser (#386): the grid is shown there. */
function openLocalisationPage(
    context: vscode.ExtensionContext,
    deps: HostDeps,
    projectKey: string,
    filePath: string,
): void {
    const to = localisationTarget(filePath);
    ModBrowserPanel.show(
        context.extensionUri,
        deps.panelProject(projectKey),
        to.outline,
        to,
    );
}

export function register(
    context: vscode.ExtensionContext,
    deps: HostDeps,
): void {
    const {
        commandProjectKey,
        gatewayFor,
        locCommandProjectKey,
        runningProject,
    } = deps;

    context.subscriptions.push(
        // One entry for the two ways to start: the palette's, and the Mod Browser's Localisation lists'.
        vscode.commands.registerCommand(
            "aet-eaw-edit.lsp.newLocalisationProject",
            async (arg?: { projectKey?: string }) => {
                const choice = await vscode.window.showQuickPick(
                    [
                        {
                            label: vscode.l10n.t(
                                "Initialise from the game's texts",
                            ),
                            command: "aet-eaw-edit.lsp.initLocalisationProject",
                        },
                        {
                            label: vscode.l10n.t(
                                "Import existing localisation files",
                            ),
                            command:
                                "aet-eaw-edit.lsp.importLocalisationProject",
                        },
                    ],
                    {
                        placeHolder: vscode.l10n.t(
                            "Create a localisation project",
                        ),
                    },
                );
                if (choice) {
                    await vscode.commands.executeCommand(choice.command, arg);
                }
            },
        ),
        // Opens a localisation file's page in the project's Mod Browser, where the grid is shown
        // (#386): which one is asked for.
        vscode.commands.registerCommand(
            "aet-eaw-edit.lsp.openLocalisationEditor",
            async () => {
                const project = runningProject(await commandProjectKey());
                if (!project) {
                    return;
                }
                const { projectKey, lsp } = project;
                const file = await askForFile(
                    lsp,
                    vscode.l10n.t("Open a localisation file"),
                );
                if (file) {
                    openLocalisationPage(
                        context,
                        deps,
                        projectKey,
                        file.filePath,
                    );
                }
            },
        ),
        // The crawl lives in the editor title bar, where a preview belongs - the same place a
        // Markdown or LaTeX editor puts one. Both are offered on the Mod Browser while its page is a
        // credits file's. The grid is asked for its staged rows first - the preview is of what is
        // about to be saved.
        vscode.commands.registerCommand(
            "aet-eaw-edit.lsp.previewCreditsCrawl",
            () => creditsCrawl.request(false),
        ),
        vscode.commands.registerCommand(
            "aet-eaw-edit.lsp.previewCreditsCrawlFullScreen",
            () => creditsCrawl.request(true),
        ),
        vscode.commands.registerCommand(
            "aet-eaw-edit.lsp.openLocalisationAsText",
            async (arg?: FileRequest) => {
                let filePath = arg?.filePath;
                if (!filePath) {
                    const project = runningProject(
                        await locCommandProjectKey(arg),
                    );
                    if (!project) {
                        return;
                    }
                    filePath = (
                        await askForFile(
                            project.lsp,
                            vscode.l10n.t(
                                "Open which localisation file as text?",
                            ),
                            (file) => !isCompiled(file),
                        )
                    )?.filePath;
                }
                if (!filePath) {
                    return;
                }
                await vscode.window.showTextDocument(
                    vscode.Uri.file(filePath),
                    { viewColumn: vscode.ViewColumn.Beside },
                );
            },
        ),
        // Convert reaches here from two places - the editor's dock and the palette - so the request
        // and the way its outcome is reported live in one place rather than two that drift.
        vscode.commands.registerCommand(
            "aet-eaw-edit.lsp.convertLocalisationFormat",
            async (
                arg?: FileRequest & { targetFormat?: ConvertibleFormat },
            ) => {
                const project = runningProject(await locCommandProjectKey(arg));
                if (!project) {
                    return;
                }
                const { projectKey, lsp } = project;

                const filePath =
                    arg?.filePath ??
                    (
                        await askForFile(
                            lsp,
                            vscode.l10n.t("Convert which localisation file?"),
                        )
                    )?.filePath;
                if (!filePath) {
                    return;
                }

                let targetFormat = arg?.targetFormat;
                if (!targetFormat) {
                    // DAT is absent on purpose: it is the game's load format, produced by Export to DAT.
                    const picked = await vscode.window.showQuickPick(
                        formatItems(CONVERTIBLE_FORMATS),
                        {
                            title: vscode.l10n.t("Convert Localisation File"),
                            placeHolder: vscode.l10n.t("Target format"),
                        },
                    );
                    if (!picked) {
                        return;
                    }
                    targetFormat = picked.id;
                }

                const result = await lsp.requestOrReport(
                    "aet/convertLocalisationFormat",
                    { projectFilePath: filePath, targetFormat },
                    vscode.l10n.t(
                        "Could not convert {0} to {1}",
                        path.basename(filePath),
                        targetFormat,
                    ),
                );
                if (!result) {
                    return;
                }

                if (result.error) {
                    notifyError(
                        sentence(vscode.l10n.t("EaWEdit: {0}", result.error)),
                    );
                    return;
                }

                // A repoint leaves everything still in the old format unloaded. Worth saying now,
                // while it is one line of the .pgproj away from being put back.
                const orphans =
                    result.projectFormatChanged &&
                    result.otherFilesInOldFormat > 0
                        ? result.otherFilesInOldFormat
                        : 0;
                // A single-language target (NLS) writes one file per language rather than dropping
                // all but one, so the message has to be able to report more than a single path.
                const written =
                    result.writtenPaths ??
                    (result.writtenPath ? [result.writtenPath] : []);
                // Whole sentences, one per case: clauses glued into one give a translator nothing to work with.
                const names = written.map((p) => path.basename(p)).join(", ");
                const message = sentence(
                    written.length > 1
                        ? orphans > 0
                            ? vscode.l10n.t(
                                  "EaWEdit: Wrote {0} files, one per language: {1}. The original file was kept. {2} other file(s) are still in the previous format and are no longer loaded.",
                                  written.length,
                                  names,
                                  orphans,
                              )
                            : vscode.l10n.t(
                                  "EaWEdit: Wrote {0} files, one per language: {1}. The original file was kept.",
                                  written.length,
                                  names,
                              )
                        : orphans > 0
                          ? vscode.l10n.t(
                                "EaWEdit: Wrote {0}. The original file was kept. {1} other file(s) are still in the previous format and are no longer loaded.",
                                written[0],
                                orphans,
                            )
                          : vscode.l10n.t(
                                "EaWEdit: Wrote {0}. The original file was kept.",
                                written[0],
                            ),
                );
                const choice = await notifyInfo(message, vscode.l10n.t("Open"));
                if (choice === vscode.l10n.t("Open") && result.writtenPath) {
                    openLocalisationPage(
                        context,
                        deps,
                        projectKey,
                        result.writtenPath,
                    );
                }
            },
        ),
        // Which format the project LOADS (#121), as opposed to converting a file. The palette entry and
        // the button of the Mod Browser's Localisation lists are this one command. Nothing is converted: the .pgproj is
        // repointed and the project reloads, so the message has to say how many files that leaves.
        vscode.commands.registerCommand(
            "aet-eaw-edit.lsp.setLocalisationProjectFormat",
            async (arg?: { projectKey?: string }) => {
                const project = runningProject(await locCommandProjectKey(arg));
                if (!project) {
                    return;
                }
                const { lsp } = project;

                const config = await lsp.request(
                    "aet/getRootLocalisationConfig",
                );
                const current =
                    config.ok && config.value.configured
                        ? config.value.type
                        : null;

                const picked = await vscode.window.showQuickPick(
                    formatChoices(current),
                    {
                        title: vscode.l10n.t("Set Localisation Project Format"),
                        placeHolder: vscode.l10n.t(
                            "Load the project's text from which format? No files are converted.",
                        ),
                    },
                );
                if (!picked) {
                    return;
                }

                const result = await lsp.requestOrReport(
                    "aet/setLocalisationProjectFormat",
                    { format: picked.id },
                    vscode.l10n.t(
                        "Could not set the localisation format to {0}",
                        picked.label,
                    ),
                );
                if (!result) {
                    return;
                }

                const outcome = formatOutcome(result);
                if (outcome.kind === "error") {
                    notifyError(outcome.text);
                    return;
                }
                if (outcome.kind === "warning") {
                    notifyWarning(outcome.text);
                } else {
                    notifyInfo(outcome.text);
                }
            },
        ),
        vscode.commands.registerCommand(
            "aet-eaw-edit.lsp.exportLocalisationToDat",
            async (arg?: FileRequest) => {
                const project = runningProject(await locCommandProjectKey(arg));
                if (!project) {
                    return;
                }
                const { lsp } = project;
                const filePath =
                    arg?.filePath ??
                    (
                        await askForFile(
                            lsp,
                            vscode.l10n.t("Export which localisation file?"),
                            (file) => !isCompiled(file),
                        )
                    )?.filePath;
                if (!filePath) {
                    return;
                }

                const result = await lsp.requestOrReport(
                    "aet/exportLocalisationToDat",
                    { projectFilePath: filePath },
                    vscode.l10n.t("DAT export failed"),
                );
                if (!result) {
                    return;
                }

                if (result.error) {
                    notifyError(
                        sentence(
                            vscode.l10n.t(
                                "EaWEdit: DAT export failed - {0}",
                                result.error,
                            ),
                        ),
                    );
                    return;
                }
                notifyInfo(
                    sentence(
                        result.writtenFiles.length === 1
                            ? vscode.l10n.t("EaWEdit: Exported 1 DAT file.")
                            : vscode.l10n.t(
                                  "EaWEdit: Exported {0} DAT files.",
                                  result.writtenFiles.length,
                              ),
                    ),
                );
            },
        ),
    );

    context.subscriptions.push(
        vscode.commands.registerCommand(
            "aet-eaw-edit.lsp.createLocalisationKey",
            async (keyName?: string) => {
                if (!keyName) {
                    notifyWarning(
                        sentence(
                            vscode.l10n.t(
                                "EaWEdit: No localisation key name provided.",
                            ),
                        ),
                    );
                    return;
                }

                // The quick fix raising this belongs to the document in front of the reader.
                const projectKey = await commandProjectKey();
                if (projectKey === null) {
                    return;
                }
                const lsp = gatewayFor(projectKey);
                const fetched = await lsp.request(
                    "aet/getLocalisationProjects",
                );
                if (!fetched.ok) {
                    notifyWarning(
                        sentence(
                            vscode.l10n.t(
                                "EaWEdit: The project's localisation could not be read.",
                            ),
                        ),
                    );
                    return;
                }
                const projects = fetched.value.projects ?? [];

                if (!projects.length) {
                    notifyWarning(
                        sentence(
                            vscode.l10n.t(
                                'EaWEdit: No localisation projects found. The command "EaWEdit: Initialise Localisation Project from the Game\'s Texts" creates one.',
                            ),
                        ),
                    );
                    return;
                }

                const picked = await vscode.window.showQuickPick(
                    projects.map((p) => ({
                        label: p.label,
                        description: p.filePath,
                        detail: `${p.projectName} - ${p.resourceType}`,
                        filePath: p.filePath,
                    })),
                    {
                        title: vscode.l10n.t(
                            "Create localisation key '{0}'",
                            keyName,
                        ),
                        placeHolder: vscode.l10n.t(
                            "Select localisation project",
                        ),
                    },
                );
                if (!picked) {
                    return;
                }

                const english = await vscode.window.showInputBox({
                    title: vscode.l10n.t("New key: {0}", keyName),
                    prompt: vscode.l10n.t(
                        "English translation text (required)",
                    ),
                    validateInput: (v) =>
                        v?.trim()
                            ? null
                            : sentence(
                                  vscode.l10n.t(
                                      "Translation text is required.",
                                  ),
                              ),
                });
                if (english === undefined) {
                    return;
                }

                await lsp.executeCommand(
                    "aet-eaw-edit.lsp.createLocalisationKey",
                    [keyName, picked.filePath, { ENGLISH: english }],
                    l10n.t(
                        "Could not create the localisation key '{0}'",
                        keyName,
                    ),
                );
            },
        ),
    );

    context.subscriptions.push(
        vscode.commands.registerCommand(
            "aet-eaw-edit.lsp.initLocalisationProject",
            async (arg?: { projectKey?: string }) => {
                const project = runningProject(await locCommandProjectKey(arg));
                if (!project) {
                    return;
                }
                const { lsp } = project;

                const config = await lsp.request(
                    "aet/getRootLocalisationConfig",
                );
                if (!config.ok) {
                    notifyWarning(
                        sentence(
                            vscode.l10n.t(
                                "EaWEdit: The project's localisation could not be read.",
                            ),
                        ),
                    );
                    return;
                }
                const rootConfig = config.value;

                // The .pgproj already declares a localisation node - it wins outright, no picker.
                if (rootConfig.configured) {
                    const confirmed = await notifyInfo(
                        sentence(
                            vscode.l10n.t(
                                'Initialise the localisation project ({0} in "{1}")?',
                                rootConfig.type ?? "",
                                rootConfig.directory ?? "",
                            ),
                        ),
                        { modal: true },
                        vscode.l10n.t("Initialise"),
                    );
                    if (confirmed !== vscode.l10n.t("Initialise")) {
                        return;
                    }
                    await lsp.executeCommand(
                        "aet-eaw-edit.lsp.initLocalisationProject",
                        [{}],
                        l10n.t("Could not initialise the localisation project"),
                    );
                    return;
                }

                // Not configured - the VS Code setting only pre-fills the picker here, as a last resort.
                const defaultFormat = cfg("localisation")
                    .get<string>("format", "format-dat")
                    .replace(/^format-/, "")
                    .toUpperCase();

                const formatItem = await vscode.window.showQuickPick(
                    formatItems(CONVERTIBLE_FORMATS, defaultFormat),
                    {
                        title: vscode.l10n.t(
                            "Initialise Localisation Project from the Game's Texts",
                        ),
                        placeHolder: vscode.l10n.t("Select output format"),
                    },
                );
                if (!formatItem) {
                    return;
                }

                const directory = await vscode.window.showInputBox({
                    title: vscode.l10n.t(
                        "Localisation directory (relative to the .pgproj)",
                    ),
                    value: "data/text",
                    prompt: vscode.l10n.t(
                        "Where the localisation project files will live",
                    ),
                    validateInput: (v) =>
                        v?.trim()
                            ? null
                            : sentence(
                                  vscode.l10n.t("A directory is required."),
                              ),
                });
                if (!directory) {
                    return;
                }

                await lsp.executeCommand(
                    "aet-eaw-edit.lsp.initLocalisationProject",
                    [{ format: formatItem.id, directory: directory.trim() }],
                    l10n.t("Could not initialise the localisation project"),
                );
            },
        ),
    );

    context.subscriptions.push(
        vscode.commands.registerCommand(
            "aet-eaw-edit.lsp.importLocalisationProject",
            async (arg?: { projectKey?: string }) => {
                const project = runningProject(await locCommandProjectKey(arg));
                if (!project) {
                    return;
                }
                const { lsp } = project;

                // Every format a project's files can be in, the DAT the game loads last.
                const anyFormat = [...CONVERTIBLE_FORMATS, "DAT"] as const;

                const sourceFormatItem = await vscode.window.showQuickPick(
                    formatItems(anyFormat),
                    {
                        title: vscode.l10n.t(
                            "Import Existing Localisation Files",
                        ),
                        placeHolder: vscode.l10n.t(
                            "Format of the existing files",
                        ),
                    },
                );
                if (!sourceFormatItem) {
                    return;
                }
                const isDatSource = sourceFormatItem.id === "DAT";

                // DAT is one binary file per language (MasterTextFile_<LANGUAGE>.dat) - the user picks
                // one file, the server discovers its siblings in the same folder. Every other format
                // stores all languages in one file, so the user picks the containing folder directly.
                let sourceDirectory: string;
                const defaultUri = vscode.workspace.workspaceFolders?.[0]?.uri;
                if (isDatSource) {
                    const sourceFiles = await vscode.window.showOpenDialog({
                        canSelectFolders: false,
                        canSelectFiles: true,
                        canSelectMany: false,
                        defaultUri,
                        filters: { [vscode.l10n.t("DAT files")]: ["dat"] },
                        openLabel: vscode.l10n.t(
                            "Select a MasterTextFile_<LANGUAGE>.dat file",
                        ),
                        title: vscode.l10n.t(
                            "Select one DAT file - its siblings in the same folder are imported too",
                        ),
                    });
                    if (!sourceFiles?.length) {
                        return;
                    }
                    sourceDirectory = vscode.Uri.joinPath(
                        sourceFiles[0],
                        "..",
                    ).fsPath;
                } else {
                    const sourceFolders = await vscode.window.showOpenDialog({
                        canSelectFolders: true,
                        canSelectFiles: false,
                        canSelectMany: false,
                        defaultUri,
                        openLabel: vscode.l10n.t(
                            "Select folder with existing files",
                        ),
                        title: vscode.l10n.t(
                            "Folder containing the {0} files",
                            sourceFormatItem.label,
                        ),
                    });
                    if (!sourceFolders?.length) {
                        return;
                    }
                    sourceDirectory = sourceFolders[0].fsPath;
                }

                // Pre-fill the target format to match the source - the common case is "just register
                // what I already have," not a conversion. DAT is never a conversion target (no DAT
                // generator wired into this wizard - use the existing "Export DAT" action for that), so
                // it only appears as a target choice when the source is DAT itself, with no pre-selection
                // (DAT is never git-friendly for collaborative editing - force an explicit choice).
                let targetFormatItem: FormatItem | undefined;
                if (isDatSource) {
                    targetFormatItem = await vscode.window.showQuickPick(
                        formatItems(anyFormat),
                        {
                            title: vscode.l10n.t("Target Format"),
                            placeHolder: vscode.l10n.t(
                                "Format to use going forward",
                            ),
                        },
                    );
                } else {
                    targetFormatItem = await vscode.window.showQuickPick(
                        formatItems(CONVERTIBLE_FORMATS, sourceFormatItem.id),
                        {
                            title: vscode.l10n.t("Target Format"),
                            placeHolder: vscode.l10n.t(
                                "Format to use going forward (defaults to {0})",
                                sourceFormatItem.label,
                            ),
                        },
                    );
                }
                if (!targetFormatItem) {
                    return;
                }

                let targetDirectory: string | undefined;
                if (targetFormatItem.id !== sourceFormatItem.id) {
                    targetDirectory = await vscode.window.showInputBox({
                        title: vscode.l10n.t(
                            "Target directory (relative to the .pgproj)",
                        ),
                        value: "data/text",
                        prompt: vscode.l10n.t(
                            "Converting {0} to {1} - where should the new file go?",
                            sourceFormatItem.label,
                            targetFormatItem.label,
                        ),
                        validateInput: (v) =>
                            v?.trim()
                                ? null
                                : sentence(
                                      vscode.l10n.t("A directory is required."),
                                  ),
                    });
                    if (!targetDirectory) {
                        return;
                    }
                }

                await lsp.executeCommand(
                    "aet-eaw-edit.lsp.importLocalisationProject",
                    [
                        {
                            sourceFormat: sourceFormatItem.id,
                            sourceDirectory,
                            targetFormat: targetFormatItem.id,
                            ...(targetDirectory
                                ? { targetDirectory: targetDirectory.trim() }
                                : {}),
                        },
                    ],
                    l10n.t("Could not import the localisation files"),
                );
                // No message here: executeCommand returns nothing to check, so anything said at this
                // point is a guess. The server reports the outcome - what it wrote, or why it did not.
            },
        ),
    );
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Where the base game's shader SOURCES come from, and how the user is helped to get them.
//
// Two ways in, one seam: the user points at their own extracted copy, or the extension fetches
// Petroglyph's published archive for them. Downstream neither is distinguishable - `shaderDirectory`
// answers the same either way.
//
// The download is OPT-IN and never on the activation path. It is a third-party network fetch of an
// archive the extension is forbidden to redistribute, so it happens because someone asked for it,
// at the moment they asked.

import * as fs from "node:fs";
import * as path from "node:path";
import { promisify } from "node:util";

import * as vscode from "vscode";
import * as yauzl from "yauzl";

import { checkArchive, entryVerdict, extractionVerdict } from "./shaderArchive";
import { hasShaderSources, shaderFolderKind } from "./shaderLayout";
import { logLine } from "./log";
import { notifyError, notifyInfo, notifyWarning } from "./notify";
import { type MessageText, sentence } from "./shared/messageText";

export { hasShaderSources };

/**
 * Petroglyph's own published download.
 *
 * A plain constant, deliberately not a build-injected secret. The URL is public, it is visible in
 * the shipped bundle and in any network trace regardless, and hiding it would only cost local runs,
 * fork builds and diff reviewability. The control that matters is the checksum below, which rejects
 * a swapped or tampered file - something secrecy would never have caught.
 */
export const SHADER_ARCHIVE_URL =
    "https://www.petroglyphgames.com/eawmodtool/foc_shaders.zip";

/**
 * SHA-256 of that archive, verified 2026-08-15 (190933 bytes, unchanged since 2023-11-14).
 *
 * Pinned so a future re-publish becomes a clean, actionable failure rather than the silent ingestion
 * of different bytes.
 */
export const SHADER_ARCHIVE_SHA256 =
    "88b9cb03322aab9be7451968ca514e9d2c810973d83f65459fd8cb52e7f96f8d";

/** Its size, checked before hashing so a truncated or redirected download fails on the cheap test. */
export const SHADER_ARCHIVE_BYTES = 190933;

/**
 * Why the extension will never ship these files itself.
 *
 * 103 of the 122 sources are headed "Petroglyph Confidential Source Code -- Do Not Distribute", and
 * this repository is public and MIT. Petroglyph publish them for modders at the URL above, which is
 * a licence to fetch from there and emphatically not one to re-host: the extension only ever points
 * at their download.
 */
export function shaderLicenceNote(): string {
    return vscode.l10n.t(
        "The base game shader sources are published by Petroglyph for mod tooling. EaWEdit never redistributes them - it only reads a local copy.",
    );
}

/** The download prompt's buttons, one wrapped text each, so the choice compares against it. */
const DOWNLOAD_NOW = (): string => vscode.l10n.t("Download now");
const OPEN_DOWNLOAD_PAGE = (): string => vscode.l10n.t("Open download page");
const CHOOSE_FOLDER = (): string => vscode.l10n.t("Choose folder");

/**
 * The word that a folder holds a mod's or the game's shaders, not the base sources.
 *
 * #395: the setting was pointed at a mod's `Data\Art\Shaders`, which the command then called the
 * base sources. A project's own shaders are read from there without the setting, so the setting is
 * never the answer for them.
 */
function installedShadersNote(directory: string): MessageText {
    return sentence(
        vscode.l10n.t(
            "EaWEdit: \"{0}\" holds a mod's or the game's shaders, not the base shader sources. A project's own shaders need no setting.",
            directory,
        ),
    );
}

/** The managed directory, or undefined when the user has not supplied one. */
export function shaderDirectory(): string | undefined {
    const configured = vscode.workspace
        .getConfiguration()
        .get<string>("aet-eaw-edit.shaders.directory")
        ?.trim();

    return configured !== undefined && configured !== ""
        ? configured
        : undefined;
}

/**
 * Offers to help the user obtain the shader sources.
 *
 * Prompt-and-open, matching what the extension already does for the server binary. Never called on
 * activation: a modder who has not asked for a shader-accurate preview should not be nagged about
 * a download they may not want.
 */
export async function offerShaderSources(
    context?: vscode.ExtensionContext,
): Promise<void> {
    const configured = shaderDirectory();
    const kind = shaderFolderKind(configured);

    if (kind === "base") {
        void notifyInfo(
            sentence(
                vscode.l10n.t(
                    'EaWEdit: Base shader sources found in "{0}".',
                    configured!,
                ),
            ),
        );
        return;
    }

    // Said beside the offer rather than instead of it: the folder set is the wrong one, and the
    // download is still the way to the right one.
    if (kind === "installed") {
        void notifyWarning(installedShadersNote(configured!));
    }

    // Download first when it is available: it is the answer most people want, and the manual route
    // stays for proxies, air-gapped machines and anyone who would rather see the bytes first.
    const choices =
        context === undefined
            ? [OPEN_DOWNLOAD_PAGE(), CHOOSE_FOLDER()]
            : [DOWNLOAD_NOW(), OPEN_DOWNLOAD_PAGE(), CHOOSE_FOLDER()];

    const choice = await notifyInfo(
        sentence(
            vscode.l10n.t(
                "EaWEdit: The preview can use the base game's shader sources for a closer match. {0} They are fetched from Petroglyph's own published download and checked against a pinned SHA-256.",
                shaderLicenceNote(),
            ),
        ),
        ...choices,
    );

    if (choice === DOWNLOAD_NOW() && context !== undefined) {
        await downloadShaderSources(context);
        return;
    }

    if (choice === OPEN_DOWNLOAD_PAGE()) {
        await vscode.env.openExternal(vscode.Uri.parse(SHADER_ARCHIVE_URL));
        return;
    }

    if (choice !== CHOOSE_FOLDER()) {
        return;
    }

    const picked = await vscode.window.showOpenDialog({
        canSelectFiles: false,
        canSelectFolders: true,
        canSelectMany: false,
        openLabel: vscode.l10n.t("Use these shaders"),
    });

    if (picked === undefined || picked.length === 0) {
        return;
    }

    const directory = picked[0].fsPath;
    const pickedKind = shaderFolderKind(directory);

    if (pickedKind === "installed") {
        void notifyWarning(installedShadersNote(directory));
        return;
    }

    if (pickedKind !== "base") {
        void notifyWarning(
            sentence(
                vscode.l10n.t(
                    'EaWEdit: No .fx files found in "{0}". Pick the folder the archive extracted to.',
                    directory,
                ),
            ),
        );
        return;
    }

    // Machine-scoped: where someone keeps a download is a property of their machine, not of a
    // workspace that might be shared or committed.
    await vscode.workspace
        .getConfiguration()
        .update(
            "aet-eaw-edit.shaders.directory",
            directory,
            vscode.ConfigurationTarget.Global,
        );

    void notifyInfo(
        sentence(vscode.l10n.t("EaWEdit: Base shader sources set.")),
    );
}

/** Where a fetched copy is kept: the extension's own storage, not the workspace. */
export function managedShaderDirectory(
    context: vscode.ExtensionContext,
): string {
    return path.join(context.globalStorageUri.fsPath, "shaders");
}

/**
 * Fetches the published archive and unpacks the shader sources into extension storage.
 *
 * Reports progress and is cancellable, because this is a network fetch someone is waiting on.
 * Every failure path says what went wrong in words - an unreachable host, a proxy in the way and a
 * tampered file are three different problems with three different fixes, and "download failed"
 * serves none of them.
 */
export async function downloadShaderSources(
    context: vscode.ExtensionContext,
): Promise<boolean> {
    const url = SHADER_ARCHIVE_URL;

    return vscode.window.withProgress(
        {
            location: vscode.ProgressLocation.Notification,
            title: vscode.l10n.t("EaWEdit: Base shader sources"),
            cancellable: true,
        },
        async (progress, token) => {
            progress.report({ message: vscode.l10n.t("downloading...") });

            let bytes: Uint8Array;
            try {
                bytes = await fetchArchive(url, token);
            } catch (error) {
                if (token.isCancellationRequested) {
                    return false;
                }

                // Offline, a proxy that needs configuring, DNS, TLS - all land here, and the message is
                // the only thing the reader has to go on.
                void notifyError(
                    sentence(
                        vscode.l10n.t(
                            'EaWEdit: Could not download the shader sources from {0}. {1} A proxy is set in VS Code\'s proxy settings; the archive can also be downloaded by hand and picked with "Choose folder".',
                            url,
                            error instanceof Error
                                ? error.message
                                : String(error),
                        ),
                    ),
                );
                return false;
            }

            progress.report({ message: vscode.l10n.t("verifying...") });

            const checked = checkArchive(
                bytes,
                SHADER_ARCHIVE_SHA256,
                SHADER_ARCHIVE_BYTES,
            );
            if (!checked.ok) {
                if (checked.detail !== undefined) {
                    logLine(
                        `The shader archive was not what was expected: ${checked.detail}.`,
                    );
                }
                void notifyError(
                    sentence(
                        vscode.l10n.t(
                            "EaWEdit: The shader archive was not what was expected - {0}. Nothing has been written.",
                            checked.problem,
                        ),
                    ),
                );
                return false;
            }

            progress.report({ message: vscode.l10n.t("extracting...") });

            const directory = managedShaderDirectory(context);
            let written: number;
            try {
                written = await extractShaders(bytes, directory);
            } catch (error) {
                void notifyError(
                    sentence(
                        vscode.l10n.t(
                            "EaWEdit: Could not unpack the shader archive. {0}",
                            error instanceof Error
                                ? error.message
                                : String(error),
                        ),
                    ),
                );
                return false;
            }

            const extracted = extractionVerdict(written);
            if (!extracted.ok) {
                void notifyError(
                    sentence(
                        vscode.l10n.t(
                            "EaWEdit: {0}, so nothing was configured.",
                            extracted.problem,
                        ),
                    ),
                );
                return false;
            }

            // Machine-scoped, and written out rather than left implicit: the reader can see where the
            // files went, point somewhere else, or clear it.
            await vscode.workspace
                .getConfiguration()
                .update(
                    "aet-eaw-edit.shaders.directory",
                    directory,
                    vscode.ConfigurationTarget.Global,
                );

            void notifyInfo(
                sentence(
                    vscode.l10n.t(
                        "EaWEdit: {0} shader sources ready. {1}",
                        written,
                        shaderLicenceNote(),
                    ),
                ),
            );

            return true;
        },
    );
}

/** Downloads the archive, honouring a cancel. */
async function fetchArchive(
    url: string,
    token: vscode.CancellationToken,
): Promise<Uint8Array> {
    const controller = new AbortController();
    const cancel = token.onCancellationRequested(() => controller.abort());

    try {
        const response = await fetch(url, {
            signal: controller.signal,
            redirect: "follow",
        });

        if (!response.ok) {
            throw new Error(
                `The server answered ${response.status} ${response.statusText}.`,
            );
        }

        return new Uint8Array(await response.arrayBuffer());
    } finally {
        cancel.dispose();
    }
}

/**
 * Unpacks the shader sources, and only those.
 *
 * `entryVerdict` decides what may be written; this loop does no path arithmetic of its own, so the
 * zip-slip rule has exactly one home and one set of tests.
 */
async function extractShaders(
    archive: Uint8Array,
    directory: string,
): Promise<number> {
    await fs.promises.mkdir(directory, { recursive: true });

    const open = promisify<Buffer, yauzl.Options, yauzl.ZipFile>(
        yauzl.fromBuffer,
    );
    const zip = await open(Buffer.from(archive), { lazyEntries: true });

    return new Promise<number>((resolve, reject) => {
        let written = 0;

        zip.on("error", reject);
        zip.on("end", () => resolve(written));

        zip.on("entry", (entry: yauzl.Entry) => {
            const verdict = entryVerdict(entry.fileName, directory);
            if (!verdict.keep) {
                zip.readEntry();
                return;
            }

            zip.openReadStream(entry, (error, stream) => {
                if (error !== null && error !== undefined) {
                    reject(error);
                    return;
                }

                const out = fs.createWriteStream(
                    path.join(directory, verdict.relativePath),
                );
                stream.pipe(out);

                out.on("error", reject);
                out.on("close", () => {
                    written++;
                    zip.readEntry();
                });
            });
        });

        zip.readEntry();
    });
}

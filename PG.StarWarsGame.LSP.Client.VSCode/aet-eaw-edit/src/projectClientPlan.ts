// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

/**
 * Which language clients the window runs, and what each one covers (#229).
 *
 * One server runs per open project. With one project - or none, a folder laid out like a mod without
 * a project file - the window runs a single client: every xml, lua and dialog file goes to it, it is
 * rooted at the first folder and logs there. A folder that is neither gets no client: any xml or lua
 * file activates the extension. Only with several projects does each client narrow to its own
 * directories, because two clients selecting one document would both publish for it and every
 * finding would show twice.
 *
 * Pure, so the decisions are tested here and the extension only carries them out.
 */

import * as l10n from "@vscode/l10n";

import { isInside, pathKey, samePath } from "./pathKey";
import type { Discovery } from "./projectDiscovery";

/** One client the window should be running. */
export interface ClientSpec {
    /** Stable identity across rediscoveries: the project file, or the window for the single client. */
    key: string;
    /** What the client is shown as. */
    name: string;
    /** The project file the server loads, or undefined to let the server look for one. */
    projectPath?: string;
    /** The root the server is given, for detection and relative paths. */
    workspaceRoot: string;
    /** The directories whose documents this client takes; undefined takes every document. */
    roots?: string[];
    /** The directories whose on-disk changes this client is told about; undefined is all of them. */
    watched?: string[];
    /** The directories of other projects inside {@link roots}; this client serves and watches nothing in them. */
    excluded?: string[];
    /**
     * What the document selector names: the roots with {@link excluded} cut out, one entry per
     * remaining directory. Undefined when the roots are taken whole.
     */
    served?: ServedDirectory[];
    /** Changes whenever anything above changes, so a changed client is restarted. */
    signature: string;
}

/** A directory a client's document selector names: all of it, or only the files directly in it. */
export interface ServedDirectory {
    path: string;
    recursive: boolean;
}

/**
 * The key of the client a window runs for a mod folder without a project file. A project's client is
 * filed under its project file, with one project as with several, so a panel bound to it keeps its
 * server when a second project starts (#276).
 */
export const WINDOW_CLIENT = "window";

/**
 * @param folders The workspace folders as VS Code reports them; the single client is handed the
 *     first one unchanged, as it always was.
 * @param canonical Spells a directory as it is on disk. A referenced project's directory is spelled
 *     as the project file wrote it, and a document selector is matched against VS Code's own
 *     spelling of the path.
 * @param isModFolder Whether a folder without a project file is laid out like a mod.
 * @param subdirectories The subdirectories of a directory, or undefined when it cannot be read; a
 *     root holding another project's directory is served as its remaining subdirectories (#364).
 */
export function clientSpecs(
    discovery: Discovery,
    folders: readonly string[],
    canonical: (directory: string) => string = (d) => d,
    isModFolder: (directory: string) => boolean = () => false,
    subdirectories: (directory: string) => string[] | undefined = () =>
        undefined,
): ClientSpec[] {
    if (discovery.projects.length <= 1) {
        const first = folders[0];
        const project = discovery.projects[0];
        if (
            first === undefined ||
            (project === undefined && !isModFolder(first))
        ) {
            return [];
        }
        return [
            withSignature({
                key:
                    project === undefined
                        ? WINDOW_CLIENT
                        : pathKey(project.path),
                name: project?.name ?? "EaWEdit",
                projectPath: project?.path,
                workspaceRoot: first,
            }),
        ];
    }

    return discovery.projects.map((project) => {
        const roots = project.roots.map(canonical);
        const excluded = project.excluded.map(canonical);
        return withSignature({
            key: pathKey(project.path),
            name: project.name,
            projectPath: project.path,
            workspaceRoot: project.directory,
            roots,
            watched: unique(
                [...project.roots, ...project.closure.map(directoryOf)].map(
                    canonical,
                ),
            ),
            excluded,
            served:
                excluded.length === 0
                    ? undefined
                    : roots.flatMap((root) =>
                          servedUnder(root, excluded, subdirectories),
                      ),
        });
    });
}

/**
 * A root as its selector names it with `excluded` cut out: whole when nothing excluded lies inside
 * it; otherwise its own files plus each subdirectory in turn, the excluded ones left out. A root
 * that cannot be listed is taken whole - the two servers then overlap, which is the lesser harm.
 * Globs cannot say "except", so this is spelled out directory by directory.
 */
function servedUnder(
    root: string,
    excluded: readonly string[],
    subdirectories: (directory: string) => string[] | undefined,
): ServedDirectory[] {
    const inside = excluded.filter(
        (e) => isInside(e, root) && !samePath(e, root),
    );
    if (inside.length === 0) {
        return [{ path: root, recursive: true }];
    }
    const children = subdirectories(root);
    if (children === undefined) {
        return [{ path: root, recursive: true }];
    }
    const served: ServedDirectory[] = [{ path: root, recursive: false }];
    for (const child of children) {
        const path = `${slashed(root)}/${child}`;
        if (inside.some((e) => samePath(e, path))) {
            continue;
        }
        served.push(...servedUnder(path, inside, subdirectories));
    }
    return served;
}

/** Which running clients to stop and which specs to start. A changed client is both. */
export function planChanges(
    running: ReadonlyMap<string, string>,
    specs: readonly ClientSpec[],
): { start: ClientSpec[]; stop: string[] } {
    const wanted = new Map(specs.map((s) => [s.key, s]));
    const stop = [...running.keys()].filter(
        (key) => wanted.get(key)?.signature !== running.get(key),
    );
    const start = specs.filter((s) => running.get(s.key) !== s.signature);
    return { start, stop };
}

/**
 * The name of a client's diagnostic collection: its own per project.
 *
 * vscode-languageclient names the collection after the client id unless told otherwise, and every
 * project's client shares that id. VS Code warned that the name already existed the moment a second
 * project published (measured in the extension host log), and only one of two same-named files
 * showed its diagnostics.
 */
export function diagnosticCollectionNameFor(
    clientId: string,
    spec: ClientSpec,
): string {
    return `${clientId}:${spec.key}`;
}

/** A document selector in the shape vscode-languageclient takes. */
export interface DocumentFilter {
    scheme: string;
    language: string;
    pattern?: string;
}

/**
 * The documents a client takes. Story-dialog scripts open as plaintext, so `.txt` is selected and
 * the server decides which of them are dialog files.
 */
export function documentSelectorFor(spec: ClientSpec): DocumentFilter[] {
    if (spec.roots === undefined) {
        return [
            { scheme: "file", language: "xml" },
            { scheme: "file", language: "lua" },
            { scheme: "file", language: "plaintext", pattern: "**/*.txt" },
        ];
    }

    // VS Code matches the pattern against its own spelling of the path, case-sensitively: a root
    // spelled "C:/..." selected nothing against its lower-case drive letter, and a file opened under
    // another spelling of its path reached no server (#291). A project owns a path the way the
    // server compares one, ignoring case - as ownerKey does.
    const served =
        spec.served ??
        spec.roots.map((root) => ({ path: root, recursive: true }));
    return served.flatMap(({ path, recursive }) => {
        const root = anyCase(path);
        const files = recursive ? `${root}/**` : `${root}/*`;
        const texts = recursive ? `${root}/**/*.txt` : `${root}/*.txt`;
        return [
            { scheme: "file", language: "xml", pattern: files },
            { scheme: "file", language: "lua", pattern: files },
            { scheme: "file", language: "plaintext", pattern: texts },
        ];
    });
}

/** A glob for `path` in any case: each letter a class of both of its cases. */
function anyCase(path: string): string {
    return slashed(path).replace(
        /[A-Za-z]/g,
        (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`,
    );
}

/**
 * The client whose server owns `path` (#230): the one whose roots hold it, the deepest root winning;
 * the single client owns every file. Undefined when the file lies in no project.
 */
export function ownerKey(
    specs: readonly ClientSpec[],
    path: string,
): string | undefined {
    if (specs.length === 1 && specs[0].roots === undefined) {
        return specs[0].key;
    }
    let owner: string | undefined;
    let longest = -1;
    for (const spec of specs) {
        for (const root of spec.roots ?? []) {
            const length = pathKey(root).length;
            if (isInside(path, root) && length > longest) {
                owner = spec.key;
                longest = length;
            }
        }
    }
    return owner;
}

/** Whether a client is told about an on-disk change to `path`. */
export function ownsPath(spec: ClientSpec, path: string): boolean {
    return (
        spec.watched === undefined ||
        (spec.watched.some((directory) => isInside(path, directory)) &&
            !spec.excluded?.some((directory) => isInside(path, directory)))
    );
}

/**
 * Where one client stands. "loading" follows the index: the server's gate is open, and the feeds
 * the views draw from - campaigns, translations, the Mod Browser's lists - are being asked for.
 * A project is "ready" only once the last of them has answered, so the bar's check mark never
 * precedes a view that still says it is loading.
 */
export type ClientState =
    "starting" | "indexing" | "loading" | "ready" | "failed" | "stopped";

/** Which feed a loading project waits for, in the order they are asked. */
export type LoadingPhase = "campaigns" | "translations" | "assets";

/** What a project in a busy state is doing, as the bar says it. */
export function phaseText(client: {
    state: ClientState;
    phase?: LoadingPhase;
    gag?: string;
}): string | undefined {
    if (client.gag !== undefined && client.state === "loading") {
        return client.gag;
    }
    switch (client.state) {
        case "starting":
            return l10n.t("Starting...");
        case "indexing":
            return l10n.t("Indexing symbols...");
        case "loading":
            switch (client.phase) {
                case "translations":
                    return l10n.t("Loading translations...");
                case "assets":
                    return l10n.t("Cataloguing assets...");
                default:
                    return l10n.t("Parsing campaigns...");
            }
        default:
            return undefined;
    }
}

/**
 * How often a draw yields a gag: about one in seven. A phase draws once when it starts, and a
 * hit names the phase for as long as it lasts.
 */
const GAG_CHANCE = 0.15;

/**
 * The lines a loading phase may open with, for a moment, before its real text. Each reads as
 * the galaxy's own business unless the reader places it. Picked by the maintainer; the two at the
 * end are the deep cuts.
 */
function gags(): string[] {
    return [
        l10n.t("Charging hyperdrive..."),
        l10n.t("Raising deflector shields..."),
        l10n.t("Calculating the jump to lightspeed..."),
        l10n.t("Clearing the hangar deck..."),
        l10n.t("Asking the Hutts for a loan..."),
        l10n.t("Finding the droids..."),
        l10n.t("Rerouting power to the forward batteries..."),
        l10n.t("Herding the nerfs..."),
        l10n.t("Bullseyeing womp rats..."),
        l10n.t("Using the Force..."),
        l10n.t("Combing the desert..."),
        l10n.t("Negotiating with the Trade Federation..."),
        l10n.t("Taking the high ground..."),
        l10n.t("Executing Order 66..."),
        l10n.t("Counting midi-chlorians..."),
        l10n.t("Podracing on Tatooine..."),
        l10n.t("Sensing a disturbance in the Force..."),
        l10n.t("Restoring the natural order..."),
        l10n.t("Without hope, without witness, without reward..."),
    ];
}

/**
 * A gag for a loading phase that is about to start, or nothing - nothing almost always. The
 * first draw decides whether, the second which; the caller supplies the randomness so a test
 * can.
 */
export function pickGag(random: () => number): string | undefined {
    if (random() >= GAG_CHANCE) {
        return undefined;
    }
    const lines = gags();
    const at = Math.min(lines.length - 1, Math.floor(random() * lines.length));
    return lines[at];
}

/**
 * What a language client lets through of its server's own work-done progress: only the end.
 *
 * The window has ONE status item for every project - the one `statusText` writes. Each server also
 * reports its startup as work-done progress, and the language client shows any such progress as a
 * window progress item of its own, which put a second footer, "Star Wars LSP - starting", beside
 * ours for every project still loading. A begin or a report is dropped so that item never opens;
 * the end still goes through, because it is what makes the client let go of the token.
 */
export function serverWorkDoneProgress(
    params: { kind: "begin" | "report" | "end" },
    next: () => void,
): void {
    if (params.kind === "end") {
        next();
    }
}

/** How far a project's server is with a validation of its whole workspace. */
export interface WorkspaceValidation {
    done: number;
    total: number;
}

/** What a server says about that validation, with `aet/workspaceValidation`. */
export interface WorkspaceValidationProgress {
    /** `running` while files are being validated, `ended` when the validation has stopped. */
    state: string;
    done: number;
    total: number;
}

/**
 * What a project holds of its server's validation: the count while it runs, nothing once it has
 * ended.
 *
 * A notification of our own rather than the server's work-done progress, which never reaches the
 * screen (see {@link serverWorkDoneProgress}): the count goes to the one status item, where the
 * server's other background work is named. A validation cannot be cancelled, so it needs no
 * notification with a button, as the preview's cache build has.
 */
export function validationFrom(
    progress: WorkspaceValidationProgress,
): WorkspaceValidation | undefined {
    return progress.state === "running"
        ? { done: progress.done, total: progress.total }
        : undefined;
}

/** The words for a validation that runs. */
export function validationText(validation: WorkspaceValidation): string {
    return l10n.t(
        "Validating {0} of {1} files",
        validation.done,
        validation.total,
    );
}

/**
 * The status bar text. One client names its own phase; several count the projects ready, name
 * the phase of the first one still busy, and name any that failed or stopped. A ready project that
 * validates its workspace says how far it is; several are added up, since the bar has one item.
 *
 * @param noProjectFile The one client serves a mod folder without a project file: once it is
 * ready the text says so, for as long as that lasts.
 */
export function statusText(
    clients: readonly {
        name: string;
        state: ClientState;
        phase?: LoadingPhase;
        gag?: string;
        validation?: WorkspaceValidation;
    }[],
    noProjectFile = false,
): string {
    const validating = clients.flatMap((c) =>
        c.state === "ready" && c.validation !== undefined ? [c.validation] : [],
    );
    const validation =
        validating.length > 0
            ? l10n.t(
                  "EaWEdit LSP: {0}",
                  validationText({
                      done: validating.reduce((sum, v) => sum + v.done, 0),
                      total: validating.reduce((sum, v) => sum + v.total, 0),
                  }),
              )
            : undefined;
    if (clients.length === 1) {
        switch (clients[0].state) {
            case "starting":
                return "$(loading~spin) " + l10n.t("EaWEdit LSP: Starting...");
            case "indexing":
                return (
                    "$(loading~spin) " +
                    l10n.t("EaWEdit LSP: Indexing symbols...")
                );
            case "loading":
                return (
                    "$(loading~spin) " +
                    l10n.t("EaWEdit LSP: {0}", phaseText(clients[0]) ?? "")
                );
            case "failed":
                return "$(error) " + l10n.t("EaWEdit LSP: Failed to start");
            case "stopped":
                return "$(circle-slash) " + l10n.t("EaWEdit LSP: Stopped");
            default:
                if (validation !== undefined) {
                    return "$(loading~spin) " + validation;
                }
                return noProjectFile
                    ? "$(warning) " + l10n.t("EaWEdit LSP: No project file")
                    : "$(check) EaWEdit LSP";
        }
    }

    const count = (state: ClientState) =>
        clients.filter((c) => c.state === state).length;
    const ready = count("ready");
    const failed = count("failed");
    const stopped = count("stopped");
    const busyClients = clients.filter(
        (c) =>
            c.state === "starting" ||
            c.state === "indexing" ||
            c.state === "loading",
    );
    const busy = busyClients.length;

    const problems = [
        failed > 0 ? l10n.t("{0} failed", failed) : undefined,
        stopped > 0 ? l10n.t("{0} stopped", stopped) : undefined,
    ].filter((p) => p !== undefined);
    const icon =
        failed > 0
            ? "$(error)"
            : busy > 0 || validation !== undefined
              ? "$(loading~spin)"
              : "$(check)";
    // The first busy project's phase, so a reader sees what the wait is for.
    const phase = busy > 0 ? phaseText(busyClients[0]) : undefined;
    const counted =
        // A project still starting is named first; a validation is what the ready ones do meanwhile.
        busy === 0 && validation !== undefined
            ? validation
            : ready === clients.length
              ? l10n.t("EaWEdit LSP: {0} projects ready", ready)
              : phase !== undefined
                ? l10n.t(
                      "EaWEdit LSP: {0} of {1} projects ready - {2}",
                      ready,
                      clients.length,
                      phase,
                  )
                : l10n.t(
                      "EaWEdit LSP: {0} of {1} projects ready",
                      ready,
                      clients.length,
                  );
    return [`${icon} ${counted}`, ...problems].join(", ");
}

/**
 * Where a client's server writes its log file: every server of the window logs into the one folder
 * the workspace has in the user's own store, never into a project (#461), and the project's name
 * in the file name keeps the files of two servers apart. A mod folder without a project file has
 * no name to pass.
 *
 * The file is written only when asked for: a release server writes none unless `fileLevel` names a
 * level, which the advanced `aet-eaw-edit.lsp.debug.fileLogLevel` setting carries - a tester is told
 * its name when a log is wanted. `Off`, its default, asks for nothing, which leaves a Debug server
 * writing its file as it always did.
 *
 * @param logFolder The workspace's log folder, see logStore.ts.
 * @param fileLevel The level the file is asked for at; `Off` or nothing leaves the server's default.
 */
export function serverLogArgs(
    spec: ClientSpec,
    logFolder: string,
    fileLevel?: string,
): string[] {
    const args = [`--log-dir=${logFolder}`];
    if (spec.projectPath !== undefined) {
        args.push(`--log-stem=${spec.name}`);
    }
    const level = fileLevel?.trim() ?? "";
    if (level !== "" && level !== "Off") {
        args.push(`--log-file-level=${level}`);
    }
    return args;
}

function withSignature(spec: Omit<ClientSpec, "signature">): ClientSpec {
    return {
        ...spec,
        signature: JSON.stringify([
            spec.projectPath,
            spec.workspaceRoot,
            spec.roots,
            spec.watched,
            spec.excluded,
            spec.served,
        ]),
    };
}

function slashed(path: string): string {
    return path.replace(/\\/g, "/");
}

function directoryOf(path: string): string {
    const index = path.lastIndexOf("/");
    return index < 0 ? path : path.slice(0, index);
}

function unique(paths: string[]): string[] {
    const seen = new Set<string>();
    return paths.filter((p) => {
        const key = pathKey(p);
        if (seen.has(key)) {
            return false;
        }
        seen.add(key);
        return true;
    });
}

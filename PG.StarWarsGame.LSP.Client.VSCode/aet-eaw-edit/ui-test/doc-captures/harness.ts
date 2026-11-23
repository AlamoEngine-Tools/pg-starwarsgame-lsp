// What every documentation capture shares: the frame, the Baseline of the capture briefs
// (scripts/capture-briefs.md in the documentation repository), the checks, the editor and webview steps the
// briefs repeat, and the PNG and WebM writers. A capture saves nothing unless its checks and the Baseline
// hold against the live window.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { browser } from "@wdio/globals";
import { repo } from "../paths.js";
import { lspStatus } from "../protocol.js";
import { inNewestWebview } from "../specs/storyGraph.js";
import { film, FRAMES_PER_SECOND } from "./film.js";
import {
    assets,
    docsRepo,
    file,
    HEIGHT,
    pristine,
    rejected,
    root,
    theme,
    WIDTH,
    WINDOW_TAG,
} from "./places.js";

export * from "./places.js";

/** One capture of the briefs: the settings it turns on for its steps, and its steps up to the save. */
export interface Capture {
    settings?: Record<string, unknown>;
    run(): Promise<void>;
}

/** Waits for the mod's server to report its one project ready. */
export async function ready(timeout = 600_000): Promise<void> {
    let status: string | null = null;
    await browser.waitUntil(
        async () => {
            status = await lspStatus();
            return /^\$\(check\) EaWEdit LSP(: 1 projects? ready)?$/.test(
                status ?? "",
            );
        },
        {
            timeout,
            interval: 2000,
            timeoutMsg: `The server is not ready; status ${status}`,
        },
    );
}

// --- Checks ---------------------------------------------------------------

/** The checks of one capture: each one that failed, with what the window showed instead. */
export class Checks {
    readonly failed: string[] = [];

    that(ok: boolean, what: string, seen?: unknown): boolean {
        if (!ok) {
            this.failed.push(
                seen === undefined
                    ? what
                    : `${what} - saw ${JSON.stringify(seen)}`,
            );
        }
        return ok;
    }
}

/** What a capture's frame may show, beyond the Baseline. */
export interface Scene {
    /** The side bar's view by its title (Explorer by default); null when the side bar is closed. */
    sideBar?: string | null;
    /** The panel the brief names, by its tab title (Problems, Output, Debug Console, Refactor Preview). */
    panel?: string;
    /** The editor tabs the brief opens, by label; any other tab fails the Baseline. */
    tabs: (string | RegExp)[];
    /** Tabs the UI opens by itself on the way, allowed but not required. */
    mayShow?: (string | RegExp)[];
    /** Widgets the brief shows on purpose. */
    allow?: ("hover" | "peek" | "suggest" | "quickInput" | "rename")[];
    /** A notification toast the brief shows on purpose, by its text. */
    toast?: RegExp;
}

interface Seen {
    size: number[];
    aux: boolean;
    chat: boolean;
    panel: string | null;
    toasts: string[];
    center: boolean;
    quickInput: boolean;
    peek: boolean;
    find: boolean;
    suggest: boolean;
    hover: boolean;
    tooltip: boolean;
    rename: boolean;
    dialog: boolean;
    sideBar: string | null;
    text: string;
}

/** Reads the workbench's chrome off the DOM, as the Baseline names it. Run in the main frame. */
async function seen(): Promise<Seen> {
    return browser.execute(() => {
        const visible = (el: Element | null): boolean => {
            if (el === null) return false;
            const box = (el as HTMLElement).getBoundingClientRect();
            const style = getComputedStyle(el);
            return (
                box.width > 0 &&
                box.height > 0 &&
                style.visibility !== "hidden" &&
                style.display !== "none"
            );
        };
        const any = (selector: string): boolean =>
            Array.from(document.querySelectorAll(selector)).some(visible);
        const panel = document.querySelector(".part.panel");
        const sideBar = document.querySelector(".part.sidebar");
        return {
            size: [
                window.innerWidth,
                window.innerHeight,
                window.devicePixelRatio,
            ],
            aux: visible(document.querySelector(".part.auxiliarybar")),
            chat: any(
                ".interactive-session, .chat-widget, .chat-viewpane, .inline-chat",
            ),
            panel: visible(panel)
                ? (
                      panel?.querySelector(
                          ".composite-bar .action-item.checked .action-label",
                      )?.textContent ??
                      panel?.querySelector(".composite.title h2")
                          ?.textContent ??
                      "?"
                  ).trim()
                : null,
            toasts: Array.from(
                document.querySelectorAll(
                    ".notifications-toasts .notification-toast",
                ),
            )
                .filter(visible)
                .map((t) =>
                    (
                        t.querySelector(".notification-list-item-message")
                            ?.textContent ?? ""
                    ).trim(),
                ),
            center: any(".notifications-center.visible"),
            quickInput: any(".quick-input-widget"),
            peek: any(".peekview-widget"),
            find: any(".find-widget.visible"),
            suggest: any(".suggest-widget.visible"),
            hover: any(".monaco-editor .monaco-hover:not(.hidden)"),
            tooltip: any(".workbench-hover-container"),
            rename: any(".rename-box"),
            dialog: any(".monaco-dialog-box"),
            sideBar: visible(sideBar)
                ? (
                      sideBar?.querySelector(".composite.title h2")
                          ?.textContent ?? "?"
                  ).trim()
                : null,
            text: document.body.innerText,
        };
    });
}

/** The open editor tabs, by label, in every group. */
export async function tabLabels(): Promise<string[]> {
    return browser.executeWorkbench((vscode) =>
        vscode.window.tabGroups.all.flatMap((g: any) =>
            g.tabs.map((t: any) => t.label as string),
        ),
    );
}

/**
 * A path of this machine - the user's profile, a checkout - or the user's name in a text the frame shows;
 * null when there is none. Separators are compared as one slash: a log writes them doubled in its JSON.
 */
export function personal(text: string): string | null {
    const flat = (s: string) => s.toLowerCase().replace(/[\\/]+/g, "/");
    const user = os.userInfo().username;
    const shown = flat(text);
    for (const place of [os.homedir(), "c:\\users\\", repo, docsRepo]) {
        if (shown.includes(flat(place))) return place;
    }
    return user.length >= 4 && shown.includes(user.toLowerCase())
        ? "the user name"
        : null;
}

/** The Baseline's checks against the live window, plus the scene the capture names. */
export async function baselineFailures(scene: Scene): Promise<string[]> {
    const checks = new Checks();
    const s = await seen();
    const allow = new Set(scene.allow ?? []);
    checks.that(
        s.size[0] === WIDTH && s.size[1] === HEIGHT && s.size[2] === 1,
        `page ${WIDTH}x${HEIGHT} at 1x`,
        s.size,
    );
    checks.that(!s.aux, "secondary side bar closed");
    checks.that(!s.chat, "no chat view");
    checks.that(
        s.panel === (scene.panel ?? null),
        scene.panel ? `panel shows ${scene.panel}` : "panel closed",
        s.panel,
    );
    const toasts = s.toasts.filter((t) => !scene.toast?.test(t));
    checks.that(toasts.length === 0, "no other notification toast", toasts);
    checks.that(!s.center, "notification centre closed");
    checks.that(!s.dialog, "no dialog");
    checks.that(!s.find, "no find widget");
    if (!allow.has("quickInput")) checks.that(!s.quickInput, "no quick input");
    if (!allow.has("peek")) checks.that(!s.peek, "no peek view");
    if (!allow.has("suggest")) checks.that(!s.suggest, "no suggest widget");
    if (!allow.has("hover")) checks.that(!s.hover, "no editor hover");
    checks.that(!s.tooltip, "no tooltip of the workbench");
    if (!allow.has("rename")) checks.that(!s.rename, "no rename box");
    const side = scene.sideBar === undefined ? "Explorer" : scene.sideBar;
    checks.that(
        (s.sideBar ?? "").toLowerCase() === (side ?? "").toLowerCase(),
        side === null ? "side bar closed" : `side bar shows ${side}`,
        s.sideBar,
    );
    const tabs = await tabLabels();
    const named = (label: string, t: string | RegExp) =>
        typeof t === "string" ? t === label : t.test(label);
    checks.that(
        tabs.every((l) =>
            [...scene.tabs, ...(scene.mayShow ?? [])].some((t) => named(l, t)),
        ) && scene.tabs.every((t) => tabs.some((l) => named(l, t))),
        `tabs are ${scene.tabs.map(String).join(", ") || "none"}`,
        tabs,
    );
    const leak = personal(s.text);
    checks.that(leak === null, "no personal path or user name", leak);
    return checks.failed;
}

// --- The window -----------------------------------------------------------

/**
 * Sets the window's outer size through the OS - the driver's window commands fail on Electron.
 */
function resize(width: number, height: number): void {
    execFileSync(
        "pwsh",
        [
            "-NoProfile",
            "-File",
            path.join(import.meta.dirname, "Set-WindowSize.ps1"),
            "-TitlePart",
            WINDOW_TAG,
            "-Width",
            String(width),
            "-Height",
            String(height),
        ],
        { stdio: "pipe" },
    );
}

/** Sizes the window until the page itself is WIDTH x HEIGHT, since the size set is the outer one. */
export async function frame(): Promise<void> {
    // The window takes its title, and with it the tag the sizing script looks for, a moment after the
    // session starts.
    await browser.waitUntil(
        async () => {
            try {
                resize(WIDTH, HEIGHT);
                return true;
            } catch {
                return false;
            }
        },
        {
            timeout: 60_000,
            interval: 2_000,
            timeoutMsg: `No VS Code window with '${WINDOW_TAG}' in its title`,
        },
    );
    let outerWidth = WIDTH;
    let outerHeight = HEIGHT;
    for (let i = 0; i < 5; i++) {
        resize(outerWidth, outerHeight);
        await browser.pause(800);
        const [w, h] = await browser.execute(() => [
            window.innerWidth,
            window.innerHeight,
        ]);
        if (w === WIDTH && h === HEIGHT) return;
        outerWidth += WIDTH - w;
        outerHeight += HEIGHT - h;
    }
    const size = await browser.execute(() => [
        window.innerWidth,
        window.innerHeight,
        window.devicePixelRatio,
    ]);
    throw new Error(`The page is ${size.join("x")}, not ${WIDTH}x${HEIGHT}`);
}

/** Runs a workbench command and waits for it. */
export async function run(id: string, ...args: unknown[]): Promise<unknown> {
    return browser.executeWorkbench(
        (vscode, id: string, args: unknown[]) =>
            vscode.commands.executeCommand(id, ...args),
        id,
        args,
    );
}

/** Folds or opens the named sections of the side bar's current view, by their header titles. */
export async function setSections(
    expanded: boolean,
    ...names: string[]
): Promise<void> {
    await browser.execute(
        (expanded: boolean, names: string[]) => {
            const wanted = names.map((n) => n.toLowerCase());
            for (const header of Array.from(
                document.querySelectorAll(".part.sidebar .pane-header"),
            )) {
                const title = (
                    header.querySelector("h3.title")?.textContent ?? ""
                ).trim();
                if (
                    wanted.includes(title.toLowerCase()) &&
                    header.getAttribute("aria-expanded") !== String(expanded)
                ) {
                    (header as HTMLElement).click();
                }
            }
        },
        expanded,
        names,
    );
    await browser.pause(300);
}

/**
 * Brings the workbench back to the Baseline: no dirty buffer, no editor, no panel, no secondary side bar,
 * no notification, the Explorer with its folders and its Outline and Timeline collapsed.
 */
export async function reset(): Promise<void> {
    await browser.keys("Escape");
    await browser.executeWorkbench(async (vscode) => {
        for (const document of vscode.workspace.textDocuments) {
            if (!document.isDirty) continue;
            await vscode.window.showTextDocument(document, {
                preview: false,
            });
            await vscode.commands.executeCommand(
                "workbench.action.revertAndCloseActiveEditor",
            );
        }
        for (const command of [
            "workbench.action.closeAllEditors",
            "workbench.action.closePanel",
            "workbench.action.closeAuxiliaryBar",
            "notifications.clearAll",
            "notifications.hideList",
            "workbench.view.explorer",
            "workbench.files.action.collapseExplorerFolders",
        ]) {
            await vscode.commands.executeCommand(command);
        }
    });
    // A panel holding staged edits asks before it closes; the capture's edits are never kept.
    const dialog = await browser.$(
        "//*[contains(@class,'monaco-dialog-box')]//*[contains(@class,'monaco-button')][normalize-space(.)=\"Don't Save\" or normalize-space(.)='Discard']",
    );
    if (await dialog.isExisting()) await dialog.click();
    await setSections(false, "Outline", "Timeline");
    await park();
}

/** Rests the pointer on the empty foot of the activity bar, where nothing shows a tooltip. */
export async function park(): Promise<void> {
    await browser
        .action("pointer")
        .move({ x: 24, y: HEIGHT - 260, origin: "viewport" })
        .perform();
}

/** Opens a workspace file in an editor, not as a preview, and shows it in the Explorer. */
export async function open(rel: string, column = 1): Promise<void> {
    await browser.executeWorkbench(
        async (vscode, target: string, column: number) => {
            await vscode.window.showTextDocument(
                await vscode.workspace.openTextDocument(
                    vscode.Uri.file(target),
                ),
                { preview: false, viewColumn: column },
            );
            await vscode.commands.executeCommand(
                "workbench.files.action.showActiveFileInExplorer",
            );
            await vscode.commands.executeCommand(
                "workbench.action.focusActiveEditorGroup",
            );
        },
        file(rel),
        column,
    );
    await focusEditor();
}

/**
 * Waits until the active editor holds the focus: revealing a file moves it to the Explorer a moment after
 * the command has returned, and keys typed then go there.
 */
async function focusEditor(): Promise<void> {
    let held = 0;
    await browser.waitUntil(
        async () => {
            const inEditor: boolean = await browser.execute(
                () =>
                    (document.activeElement?.closest(".part.editor") ??
                        null) !== null,
            );
            held = inEditor ? held + 1 : 0;
            if (!inEditor) await run("workbench.action.focusActiveEditorGroup");
            return held >= 3;
        },
        {
            timeout: 10_000,
            interval: 200,
            timeoutMsg: "The editor never kept the focus",
        },
    );
}

export interface Edit {
    /** The edit applies to the first `from` after the first `after`. */
    after?: string;
    from: string;
    to: string;
}

/** Makes edits in a file's buffer, unsaved; fails on one that finds nothing to replace. */
export async function edit(rel: string, edits: Edit[]): Promise<void> {
    const missed: string[] = await browser.executeWorkbench(
        async (vscode, target: string, edits: Edit[]) => {
            const document = await vscode.workspace.openTextDocument(
                vscode.Uri.file(target),
            );
            const misses: string[] = [];
            for (const e of edits) {
                const text: string = document.getText();
                const anchor =
                    e.after === undefined ? 0 : text.indexOf(e.after);
                const at = anchor < 0 ? -1 : text.indexOf(e.from, anchor);
                if (at < 0) {
                    misses.push(e.from);
                    continue;
                }
                const change = new vscode.WorkspaceEdit();
                change.replace(
                    document.uri,
                    new vscode.Range(
                        document.positionAt(at),
                        document.positionAt(at + e.from.length),
                    ),
                    e.to,
                );
                await vscode.workspace.applyEdit(change);
            }
            return misses;
        },
        file(rel),
        edits,
    );
    if (missed.length > 0)
        throw new Error(`No ${missed.join(", ")} in ${rel} to edit`);
}

/** The text of a workspace file as its editor buffer holds it. */
export async function bufferText(rel: string): Promise<string> {
    return browser.executeWorkbench(
        async (vscode, target: string) =>
            (
                await vscode.workspace.openTextDocument(vscode.Uri.file(target))
            ).getText() as string,
        file(rel),
    );
}

/**
 * Puts the caret in the active editor at the first `text` after `after` (plus `offset` characters) and
 * scrolls its line to the editor's middle (or top). Returns the 0-based line.
 */
export async function caret(
    text: string,
    options: {
        after?: string;
        offset?: number;
        reveal?: "center" | "top";
    } = {},
): Promise<number> {
    const line: number = await browser.executeWorkbench(
        (
            vscode,
            text: string,
            after: string | null,
            offset: number,
            reveal: string,
        ) => {
            const editor = vscode.window.activeTextEditor;
            if (!editor) return -1;
            const all: string = editor.document.getText();
            const anchor = after === null ? 0 : all.indexOf(after);
            const at = anchor < 0 ? -1 : all.indexOf(text, anchor);
            if (at < 0) return -1;
            const position = editor.document.positionAt(at + offset);
            editor.selection = new vscode.Selection(position, position);
            editor.revealRange(
                new vscode.Range(position, position),
                reveal === "top"
                    ? vscode.TextEditorRevealType.AtTop
                    : vscode.TextEditorRevealType.InCenter,
            );
            return position.line as number;
        },
        text,
        options.after ?? null,
        options.offset ?? 0,
        options.reveal ?? "center",
    );
    if (line < 0) throw new Error(`No '${text}' in the active editor`);
    return line;
}

/** Moves the pointer onto a token the editor draws, as a hand does, and waits for its hover. */
export async function hoverToken(
    token: string,
    nth: number | "last" = 1,
): Promise<void> {
    // The innermost span holding the token: a squiggle or another decoration on it nests spans.
    const span = await browser.$(
        `(//div[contains(@class,'view-lines')]//span[normalize-space(.)='${token}'][not(.//span[normalize-space(.)='${token}'])])[${nth === "last" ? "last()" : nth}]`,
    );
    await span.waitForExist({
        timeout: 30_000,
        timeoutMsg: `No '${token}' drawn in an editor`,
    });
    await span.moveTo();
    try {
        await browser.waitUntil(async () => (await hoverText()) !== "", {
            timeout: 30_000,
        });
    } catch {
        throw new Error(`No hover card on '${token}'`);
    }
    await browser.pause(800);
}

/**
 * Moves the pointer onto the caret of the focused editor and waits for its hover: for a token whose
 * spans a decoration has split, the caret is the one place known to be on it.
 */
export async function hoverAtCaret(): Promise<void> {
    const cursor = await browser.$(
        ".editor-group-container.active .monaco-editor .cursors-layer .cursor",
    );
    await cursor.waitForExist({
        timeout: 15_000,
        timeoutMsg: "No caret drawn in the active editor",
    });
    await cursor.moveTo({ xOffset: 3, yOffset: 0 });
    try {
        await browser.waitUntil(async () => (await hoverText()) !== "", {
            timeout: 30_000,
        });
    } catch {
        throw new Error("No hover card at the caret");
    }
    await browser.pause(800);
}

/** The text of the editor hover card on screen, or "". */
export async function hoverText(): Promise<string> {
    return browser.execute(() =>
        Array.from(
            document.querySelectorAll(
                ".monaco-editor .monaco-hover:not(.hidden)",
            ),
        )
            .filter(
                (h) => (h as HTMLElement).getBoundingClientRect().height > 0,
            )
            .map((h) => (h as HTMLElement).innerText)
            .join("\n")
            .trim(),
    );
}

/** Runs `read` inside the newest webview panel (a preview, a graph, a grid), the toasts hidden first. */
export async function inPanel<T>(
    read: () => Promise<T>,
    timeout = 120_000,
): Promise<T> {
    return inNewestWebview(read, timeout);
}

/** Clicks an element inside a webview by script: a toast over the frame would take a pointer click. */
export async function press(selector: string): Promise<void> {
    const target = await browser.$(selector);
    await target.waitForExist({
        timeout: 60_000,
        timeoutMsg: `Nothing to press at ${selector}`,
    });
    await browser.execute((el: HTMLElement) => el.click(), target as never);
}

/** Picks a value of a pill dropdown (a styled native select) as a reader's pick does. Run in a webview. */
export async function pickPill(selector: string, value: string): Promise<void> {
    const picked: boolean = await browser.execute(
        (selector: string, value: string) => {
            const select = document.querySelector<HTMLSelectElement>(
                `${selector} select`,
            );
            if (!select) return false;
            const setter = Object.getOwnPropertyDescriptor(
                HTMLSelectElement.prototype,
                "value",
            )!.set!;
            setter.call(select, value);
            select.dispatchEvent(new Event("change", { bubbles: true }));
            return true;
        },
        selector,
        value,
    );
    if (!picked) throw new Error(`No pill ${selector}`);
}

/** The visible text of the page the current frame shows. */
export async function pageText(): Promise<string> {
    return browser.execute(() => document.body.innerText);
}

/** Waits until a model preview has drawn its subject and taken its load cover off. Run in the preview. */
export async function modelLoaded(timeout = 180_000): Promise<void> {
    try {
        await browser.waitUntil(
            async () =>
                browser.execute(() => {
                    const v = (window as any).aetDebugViewport;
                    return (
                        v !== undefined &&
                        v.parts.size > 0 &&
                        document.querySelector(".load-cover") === null
                    );
                }),
            { timeout, interval: 500 },
        );
    } catch {
        const notes: string = await browser.execute(
            () =>
                document
                    .querySelector(".validate-btn")
                    ?.getAttribute("title") ?? "",
        );
        throw new Error(`The model never drew; its notes say '${notes}'`);
    }
    await browser.pause(2500);
}

// --- Output ---------------------------------------------------------------

function target(id: string, suffix: string): string {
    const out = path.join(assets, `${id}.${theme}${suffix}`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    return out;
}

function failure(id: string, failed: string[]): Error {
    return new Error(
        `${id} (${theme}) not saved:\n  - ${failed.join("\n  - ")}`,
    );
}

async function rejectedFrame(id: string): Promise<void> {
    const look = path.join(rejected, `${id}.${theme}.png`);
    fs.mkdirSync(path.dirname(look), { recursive: true });
    await browser.saveScreenshot(look).catch(() => undefined);
}

/**
 * Checks the Baseline and the brief's checks, then saves `<id>.<theme>.png`. A failed check saves the
 * frame under rejected/ for a look instead, never into the documentation, and fails the capture.
 */
export async function shot(
    id: string,
    checks: Checks,
    scene: Scene,
): Promise<void> {
    const failed = [...checks.failed, ...(await baselineFailures(scene))];
    if (failed.length > 0) {
        await rejectedFrame(id);
        throw failure(id, failed);
    }
    const out = target(id, ".png");
    await browser.saveScreenshot(out);
    const png = fs.readFileSync(out);
    console.log(
        `saved ${out}: ${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`,
    );
}

function ffmpeg(args: string[]): void {
    execFileSync(
        process.env.FFMPEG ?? "ffmpeg",
        ["-hide_banner", "-loglevel", "error", "-y", ...args],
        { stdio: "inherit" },
    );
}

/**
 * Films the page for `seconds` while `act` plays the brief's recording, holding the first and last half
 * second; then checks, and only then writes `<id>.<theme>.webm` (VP9, 1200x750, muted) and its poster, the
 * last frame.
 */
export async function record(
    id: string,
    seconds: number,
    act: () => Promise<void>,
    check: (checks: Checks) => Promise<void>,
    scene: Scene,
): Promise<void> {
    const dir = path.join(root, "film");
    // Off whatever the steps before it left under the pointer, its tooltip gone before the first frame.
    await park();
    await browser.pause(700);
    const reel = await film(dir);
    try {
        const started = Date.now();
        await browser.pause(500);
        await act();
        const spent = Date.now() - started;
        if (spent > seconds * 1000 - 500)
            throw failure(id, [
                `the recording's steps took ${(spent / 1000).toFixed(1)} s, more than its ${seconds} s less the held last half second`,
            ]);
        await browser.pause(seconds * 1000 - spent);
        const { pattern, last } = await reel.cut(started, seconds);
        const checks = new Checks();
        await check(checks);
        checks.failed.push(...(await baselineFailures(scene)));
        if (checks.failed.length > 0) {
            await rejectedFrame(id);
            throw failure(id, checks.failed);
        }
        const out = target(id, ".webm");
        const poster = target(id, ".poster.png");
        const scale = ["-vf", "scale=1200:750:flags=lanczos"];
        ffmpeg([
            "-framerate",
            String(FRAMES_PER_SECOND),
            "-i",
            pattern,
            ...scale,
            "-c:v",
            "libvpx-vp9",
            "-pix_fmt",
            "yuv420p",
            "-b:v",
            "0",
            "-crf",
            "34",
            "-row-mt",
            "1",
            "-an",
            out,
        ]);
        ffmpeg([
            "-i",
            last,
            ...scale,
            "-frames:v",
            "1",
            "-update",
            "1",
            poster,
        ]);
        console.log(`saved ${out} and ${poster}`);
    } finally {
        reel.drop();
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

/** Writes a file of the pristine export back over the workspace's copy. */
export function restore(rel: string): void {
    fs.copyFileSync(path.join(pristine, rel), file(rel));
}

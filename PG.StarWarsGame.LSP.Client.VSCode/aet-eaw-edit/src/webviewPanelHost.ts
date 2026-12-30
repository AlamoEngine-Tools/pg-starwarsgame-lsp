// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What every webview panel in this extension is made of.
//
// There were three of them and each had built its own: its own `static _panels` map, its own
// case-insensitive key function (two were byte-identical, comment included), its own `disposeAll`,
// its own `_post`, its own `createWebviewPanel` options, and its own copy of the HTML skeleton with
// the same CSP and the same codicon <link>. The three skeletons had already drifted - one was
// missing the body reset the other two had - which is the sort of difference nobody notices until a
// footer is off the bottom of a window.
//
// What actually differs between the three is a view type, a title, a script name and a message
// switch. Everything above is here.
//
// So does the project a panel belongs to (#276): every panel is handed one when it opens, talks to
// that project's server through it, is filed under it and titled with it. A panel has no other way
// to reach a server.

import * as vscode from "vscode";

import { confirmDiscard } from "./confirmDiscard";
import { logLine } from "./log";
import { PanelProject, projectSubjectKey, projectTitle } from "./panelProject";
import { pathKey } from "./pathKey";
import { ReadyGate } from "./readyGate";
import { savePanelSize } from "./stores";
import type {
    CommonToHost,
    HostRequest,
    HostResponse,
    ConfirmDiscard,
    DiscardAnswer,
    PartFailed,
} from "./protocol/panels/common";
import type { RequestMethod } from "./protocol/requests";

/** What makes one panel different from another. */
export interface WebviewPanelSpec {
    /** The project the panel belongs to for its whole life. */
    readonly project: PanelProject;
    /**
     * The VS Code view type. Not cosmetic: a `menus` contribution in package.json targets a panel
     * by this, which is why the localisation editor has two of them - a credits file has a crawl to
     * preview and a text file has nothing of the sort.
     */
    readonly viewType: string;
    readonly title: string;
    /**
     * The title names the project whatever the number of projects the window runs. For a panel
     * that shows a whole project: its own title names no subject, so the project is the one thing
     * that says what the tab holds.
     */
    readonly alwaysNamesProject?: boolean;
    readonly column: vscode.ViewColumn;
    /** Bundle to load, relative to `out/webview`. */
    readonly script: string;
    /**
     * Extra CSS for the page itself.
     *
     * Only for what the host has to establish before the bundle runs - a grid that fills the tab
     * needs `height: 100%` on html/body, and a bundle cannot set that on itself in time. The story
     * graph passes none because it resets the page from inside its own styled-components global.
     */
    readonly bodyStyle?: string;
    /** The grid has its own filter box, but Ctrl+F in a table is muscle memory. */
    readonly enableFindWidget?: boolean;
    /**
     * Widen `img-src` to allow `blob:`.
     *
     * Only the 3D preview needs it: three.js's texture loaders hand decoded pixels to the GPU through
     * a blob URL. Opt-in rather than granted to every panel, because the others load nothing but the
     * data: URIs the server already encoded for them.
     */
    readonly allowBlobImages?: boolean;
}

/** A page that fills its tab: html, body and the root take the whole height, with no margin. */
export const FILLING_BODY_STYLE =
    "  html, body { margin: 0; padding: 0; height: 100%; }\n" +
    "  #root { height: 100%; }";

/**
 * A webview panel with its plumbing already done.
 *
 * Subclasses supply a spec and handle messages; everything about creating the panel, addressing its
 * webview and tearing it down lives here.
 *
 * Typed by the panel's protocol (#208): `TIn` is what its webview sends, `TOut` what it is sent, both
 * declared once in `protocol/panels/` and imported by the webview as well, so the two sides cannot
 * drift apart without the compiler noticing.
 */
export abstract class WebviewPanelHost<
    TIn extends { type: string } = WebviewMessage,
    TOut extends { type: string } = { type: string },
> {
    /** Every open panel of every kind, so a change in the project count can retitle them. */
    private static readonly _live = new Set<
        WebviewPanelHost<{ type: string }, { type: string }>
    >();
    private static _projectCount = 0;

    /**
     * Tells every panel how many projects the window runs, and retitles the open ones: a title
     * names its project only while there are several, unless its panel names it always.
     */
    static setProjectCount(count: number): void {
        WebviewPanelHost._projectCount = count;
        for (const host of WebviewPanelHost._live) {
            host._applyTitle();
        }
    }

    /** The project this panel belongs to, and the only server it talks to. */
    readonly project: PanelProject;
    /** The panel's own title, before the project name is added. */
    private _title: string;
    /** Whether the title names the project with one project too. */
    private readonly _alwaysNamesProject: boolean;

    /**
     * The tab was closed.
     *
     * An event rather than an overridable method: the registry needs to hear about it and so does
     * the subclass, and neither should have to remember to call the other. Subscribing beats
     * `super.onDisposed()`, which is exactly the call that gets forgotten.
     */
    readonly onDidDispose: vscode.Event<void>;
    protected readonly panel: vscode.WebviewPanel;

    /**
     * The server methods this panel's webview may call through {@link HostRequest}. A request for
     * anything else is answered with null rather than passed on: the webview reaches the server only
     * where its panel says it may.
     */
    protected readonly relayMethods: readonly RequestMethod[] = [];

    /** Holds a message until the page says it is ready - see {@link sendWhenReady}. */
    private readonly _gate = new ReadyGate<TOut>((message) =>
        this.post(message),
    );

    /**
     * @param adopt A panel VS Code already created, for a custom editor. Custom editors are handed
     *     their panel rather than making one, and every other thing this class does - the CSP, the
     *     script URI, the codicon stylesheet, the message plumbing - applies to it identically. The
     *     alternative was a second copy of that scaffolding, which is how the three panels had
     *     already drifted apart once.
     */
    protected constructor(
        extensionUri: vscode.Uri,
        spec: WebviewPanelSpec,
        adopt?: vscode.WebviewPanel,
    ) {
        this.project = spec.project;
        this._title = spec.title;
        this._alwaysNamesProject = spec.alwaysNamesProject === true;
        const localResourceRoots = [
            // Everything the webviews load lives under out/. The VSIX is packaged with
            // `vsce package --no-dependencies`, so anything addressed via node_modules 404s in
            // the published extension - it only works in dev because the folder happens to be
            // there. See copyCodicons in esbuild.js.
            vscode.Uri.joinPath(extensionUri, "out", "webview"),
            vscode.Uri.joinPath(extensionUri, "out", "codicons"),
        ];

        this.panel =
            adopt ??
            vscode.window.createWebviewPanel(
                spec.viewType,
                spec.title,
                spec.column,
                {
                    enableScripts: true,
                    retainContextWhenHidden: true,
                    ...(spec.enableFindWidget
                        ? { enableFindWidget: true }
                        : {}),
                    localResourceRoots,
                },
            );

        if (adopt !== undefined) {
            // An adopted panel arrives with scripts disabled and no roots. retainContextWhenHidden
            // is NOT settable here - it is a creation option, so a custom editor declares it in its
            // registration instead.
            this.panel.webview.options = {
                enableScripts: true,
                localResourceRoots,
            };
        }

        const scriptUri = this.panel.webview.asWebviewUri(
            vscode.Uri.joinPath(extensionUri, "out", "webview", spec.script),
        );
        const codiconUri = this.panel.webview.asWebviewUri(
            vscode.Uri.joinPath(extensionUri, "out", "codicons", "codicon.css"),
        );

        // The dock widths are baked into the page, and they live in the user's document, which only
        // the server reads. So the page is built once that document has been read: built before, the
        // first panel after a restart opened at the default widths and saved them back on the first
        // drag. If the server never answers, the wait ends with the gateway's and the defaults stand.
        let disposed = false;
        this.panel.onDidDispose(() => {
            disposed = true;
        });
        const build = (): void => {
            if (disposed) {
                return;
            }
            this.panel.webview.html = buildWebviewHtml(
                scriptUri,
                codiconUri,
                this.panel.webview.cspSource,
                spec.bodyStyle,
                spec.allowBlobImages,
                this.project.stores.panelLayout.read(),
            );
        };
        void this.project.stores.loaded().then(build, build);

        this.onDidDispose = this.panel.onDidDispose;
        this._applyTitle();
        WebviewPanelHost._live.add(this);
        this.onDidDispose(() => WebviewPanelHost._live.delete(this));
        this.panel.webview.onDidReceiveMessage((msg: TIn | CommonToHost) => {
            // The page listens now: what was held for it goes. The message still reaches the
            // panel, for one that does more once its page is up.
            if (msg.type === "ready") {
                this._gate.open();
            }
            // Handled here for every editor at once. A dock width is the base class's business -
            // no subclass has an opinion about it, and five identical cases in five switches is
            // exactly the duplication this class exists to prevent.
            if (msg.type === "setPanelLayout") {
                const { key, value } = msg as {
                    key?: unknown;
                    value?: unknown;
                };
                if (typeof key === "string" && typeof value === "number") {
                    savePanelSize(this.project.stores, key, value);
                }
                return;
            }
            if (msg.type === "request") {
                void this._relay(msg as HostRequest);
                return;
            }
            // A part of the page failed to draw. The page says so in the part's place; what and
            // why is written here, for the bug report.
            if (msg.type === "partFailed") {
                const { part, message, stack } = msg as PartFailed;
                logLine(
                    `Webview part '${String(part)}' failed: ${String(message)}${stack ? `\n${String(stack)}` : ""}`,
                );
                return;
            }
            // One question for every editor that stages changes, so it is asked the same way in
            // each and answered for good in one place.
            if (msg.type === "confirmDiscard") {
                const { id, count } = msg as ConfirmDiscard;
                void confirmDiscard(Number(count) || 0).then((confirmed) => {
                    const answer: DiscardAnswer = {
                        type: "discardAnswer",
                        id,
                        confirmed,
                    };
                    void this.panel.webview.postMessage(answer);
                });
                return;
            }
            // Caught here, once, because a rejected handler used to vanish: the hand-off button
            // "did nothing" and nothing anywhere said why.
            Promise.resolve(this.onMessage(msg as TIn)).catch(
                (error: unknown) => {
                    console.error(
                        `EaWEdit: Webview message '${msg.type}' failed`,
                        error,
                    );
                },
            );
        });
    }

    /**
     * Passes one of the webview's requests to the project's server and posts the answer back, null
     * for a method off the allow-list or a failed request. Always answers: the webview's requester
     * would otherwise wait for its timeout.
     */
    private async _relay(msg: HostRequest): Promise<void> {
        const method = typeof msg.method === "string" ? msg.method : "";
        const outcome = (this.relayMethods as readonly string[]).includes(
            method,
        )
            ? await this.project.gateway
                  .requestRaw<unknown>(
                      method,
                      this.relayParams(method, msg.params),
                  )
                  .catch(() => undefined)
            : undefined;
        const response: HostResponse = {
            type: "response",
            id: msg.id,
            result: outcome?.ok ? outcome.value : null,
        };
        void this.panel.webview.postMessage(response);
    }

    /** The params a relayed request goes to the server with; a panel adds what only the host knows. */
    protected relayParams(_method: string, params: unknown): unknown {
        return params;
    }

    /**
     * Retitles the panel; the project's name is added while the window runs several, and always
     * for a panel that names its project always.
     */
    protected setTitle(title: string): void {
        this._title = title;
        this._applyTitle();
    }

    private _applyTitle(): void {
        this.panel.title = projectTitle(
            this._title,
            this.project.name,
            WebviewPanelHost._projectCount,
            this._alwaysNamesProject,
        );
    }

    reveal(preserveFocus = false): void {
        this.panel.reveal(this.panel.viewColumn, preserveFocus);
    }

    dispose(): void {
        this.panel.dispose();
    }

    /** Handles one message from the webview. */
    protected abstract onMessage(msg: TIn): void | Promise<void>;

    protected post(msg: TOut): void {
        void this.panel.webview.postMessage(msg);
    }

    /**
     * Posts a message once the page listens: now when it said it is ready, else held until it does -
     * the latest only, since what a page shows is the latest subject. A message posted before then
     * was lost, and the page opened empty.
     */
    protected sendWhenReady(msg: TOut): void {
        this._gate.send(msg);
    }
}

/** An untyped message from a webview, for a panel whose protocol is not declared yet. */
export interface WebviewMessage {
    type: string;

    [key: string]: unknown;
}

/**
 * The open panels of one kind, keyed by project and subject.
 *
 * An instance held as a `static` on each panel class, rather than a base-class static: a static
 * field on a base is shared by every subclass, so all three kinds would have landed in one map and
 * `disposeAll` on any of them would have closed the lot.
 *
 * There is no lookup by subject alone (#276): the same subject opened from two projects is two
 * panels on two servers, and a lookup that ignored the project handed one project's tab to the
 * other.
 */
export class PanelRegistry<
    T extends WebviewPanelHost<{ type: string }, { type: string }>,
> {
    private readonly _panels = new Map<string, T>();

    get all(): T[] {
        return [...this._panels.values()];
    }

    /** The open panels of one project: the ones a refresh from its server is for. */
    forProject(projectKey: string): T[] {
        return this.all.filter((p) => p.project.key === projectKey);
    }

    get(projectKey: string, subject: string): T | undefined {
        return this._panels.get(projectSubjectKey(projectKey, subject));
    }

    has(projectKey: string, subject: string): boolean {
        return this._panels.has(projectSubjectKey(projectKey, subject));
    }

    /**
     * Registers a panel under its own project and the subject, and arranges for it to remove
     * itself when its tab closes.
     */
    track(subject: string, panel: T): T {
        const key = projectSubjectKey(panel.project.key, subject);
        this._panels.set(key, panel);
        panel.onDidDispose(() => this._panels.delete(key));
        return panel;
    }

    disposeAll(): void {
        // Copied first: disposing runs the hook that mutates the map.
        for (const panel of this.all) {
            panel.dispose();
        }
    }
}

/**
 * Identifies a panel that stands for a file.
 *
 * A path key because Windows hands the same file back under different spellings, and two panels for
 * one file each hold their own staged queue and their own content hash - whichever saved second
 * would be refused as stale, having silently lost the other's work.
 */
export function panelKey(filePath: string): string {
    return pathKey(filePath);
}

/**
 * Escapes a value for a double-quoted HTML attribute.
 *
 * The stored layout is carried in the markup rather than an inline script, so it has to be safe as
 * markup. Keys come from our own components today, but a stored blob is data from disk and one that
 * closed the attribute would rewrite the page.
 */
function escapeAttribute(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

/**
 * The page every webview of this extension loads: the CSP, the codicon stylesheet, the bundle and
 * the root element carrying the stored layout and the l10n bundle. Exported for the one panel that
 * belongs to no project (the What's New page), so it shares this skeleton rather than a copy.
 */
export function buildWebviewHtml(
    scriptUri: vscode.Uri,
    codiconUri: vscode.Uri,
    cspSource: string,
    bodyStyle?: string,
    allowBlobImages = false,
    panelLayout: Record<string, number> = {},
): string {
    // A bundled script, so script-src is the extension origin rather than 'unsafe-inline' - which
    // is what the old sidebar webview needed, having its JS inlined as a template literal.
    // style-src still needs 'unsafe-inline' for styled-components' injected style tags; the codicon
    // stylesheet and its .ttf load from the extension origin (cspSource covers style-src and
    // font-src).
    // l10n-exempt: the page's markup and security policy, no text a reader sees
    return `<!DOCTYPE html>
<html lang="${escapeAttribute(vscode.env.language)}">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy"
      content="default-src 'none'; style-src 'unsafe-inline' ${cspSource}; script-src ${cspSource}; font-src ${cspSource}; img-src ${cspSource} data:${allowBlobImages ? " blob:" : ""};">
<link rel="stylesheet" href="${codiconUri}">${
        bodyStyle
            ? `
<style>
${bodyStyle}
</style>`
            : ""
    }
</head>
<body>
<div id="root" data-panel-layout="${escapeAttribute(JSON.stringify(panelLayout))}" data-l10n="${escapeAttribute(JSON.stringify(vscode.l10n.bundle ?? {}))}"></div>
<script src="${scriptUri}"></script>
</body>
</html>`;
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import * as vscode from "vscode";

import { PanelProject } from "./panelProject";
import type {
    TextureViewerSubject,
    TextureViewerToHost,
    TextureViewerToWebview,
} from "./protocol/panels/textureViewer";
import { fetchTexture } from "./textureFetch";
import { LatestRequest } from "./latestRequest";
import { PanelRegistry, WebviewPanelHost } from "./webviewPanelHost";

/** The Mod Browser's list of textures, which names each texture's entry. */
const TEXTURES_PAGE = "textures";
/** The Mod Browser's outline the list of textures belongs to, which names the project's layers. */
const ASSETS_OUTLINE = "assets";

/**
 * The texture viewer (#498): one texture at a time, its levels and channels in the dock and the
 * picture on a stage that zooms and pans.
 *
 * One panel per project that retargets, as the encyclopedia does: clicking through a mod's textures
 * shows each in turn rather than leaving a trail of tabs. The bytes are the ones the Mod Browser's
 * Picture tile draws - the game's texture lookup, by the texture's name.
 */
export class TextureViewerPanel extends WebviewPanelHost<
    TextureViewerToHost,
    TextureViewerToWebview
> {
    /** The open viewers, at most one per project - filed under the empty subject. */
    private static readonly _panels = new PanelRegistry<TextureViewerPanel>();

    private _ready = false;
    private _pending: TextureViewerSubject | null = null;
    /** The texture shown, and its file for Reveal. */
    private _name = "";
    private _file: string | null = null;
    /** The texture asked for last, so an answer for one shown before is dropped. */
    private readonly _loads = new LatestRequest();

    private constructor(extensionUri: vscode.Uri, project: PanelProject) {
        super(extensionUri, {
            project,
            viewType: "aetTextureViewer",
            title: vscode.l10n.t("Texture viewer"),
            column: vscode.ViewColumn.Active,
            script: "textureViewer.js",
            bodyStyle:
                "  html, body { margin: 0; padding: 0; height: 100%; }\n" +
                "  #root { height: 100%; }",
        });
    }

    /** Shows a texture by its name, opening the project's viewer or retargeting the open one. */
    static async show(
        extensionUri: vscode.Uri,
        project: PanelProject,
        name: string,
    ): Promise<void> {
        const panel =
            TextureViewerPanel._panels.get(project.key, "") ??
            TextureViewerPanel._panels.track(
                "",
                new TextureViewerPanel(extensionUri, project),
            );
        panel.setTitle(vscode.l10n.t("Texture viewer - {0}", name));
        panel.reveal();
        await panel._load(name);
    }

    static disposeAll(): void {
        TextureViewerPanel._panels.disposeAll();
    }

    protected async onMessage(msg: TextureViewerToHost): Promise<void> {
        switch (msg.type) {
            case "ready":
                this._ready = true;
                if (this._pending !== null) {
                    this.post(this._pending);
                    this._pending = null;
                }
                return;
            case "reveal":
                if (this._file) {
                    await vscode.commands.executeCommand(
                        "revealFileInOS",
                        vscode.Uri.file(this._file),
                    );
                }
                return;
            case "copyName":
                if (this._name) {
                    await vscode.env.clipboard.writeText(this._name);
                }
                return;
            default:
                return;
        }
    }

    /**
     * The texture's entry - where it comes from and its file - and its bytes, sent together. The entry
     * is the Mod Browser's own, found by its name in the list of textures.
     */
    private async _load(name: string): Promise<void> {
        const current = this._loads.begin();
        this._name = name;
        this._file = null;
        const gateway = this.project.gateway;

        const listed = await gateway.request("aet/getSymbolPage", {
            page: TEXTURES_PAGE,
            query: name,
            limit: 20,
        });
        const row = listed.ok
            ? listed.value.rows.find(
                  (r) => r.name.toLowerCase() === name.toLowerCase(),
              )
            : undefined;
        const node = row
            ? await gateway.request("aet/getSymbolNode", {
                  page: TEXTURES_PAGE,
                  id: row.id,
              })
            : undefined;
        const entry = node?.ok ? node.value : undefined;
        const reveal = entry?.actions?.find((a) => a.action === "reveal");
        const outline = await gateway.request("aet/getSymbolOutline", {
            outline: ASSETS_OUTLINE,
        });
        // A texture of the list may be an icon of the mega texture rather than a file.
        const texture = await fetchTexture(gateway, name, {
            megaTexture: true,
        });
        if (!current()) {
            return;
        }

        this._file = entry?.file ?? null;
        this._send({
            type: "subject",
            name,
            origin: row?.origin ?? null,
            originName: row?.originName ?? null,
            layers: outline.ok ? outline.value.layers : [],
            revealReason: this._file ? null : (reveal?.reason ?? "notFound"),
            data: texture.data,
            error: texture.error,
        });
    }

    private _send(subject: TextureViewerSubject): void {
        if (this._ready) {
            this.post(subject);
        } else {
            this._pending = subject;
        }
    }
}

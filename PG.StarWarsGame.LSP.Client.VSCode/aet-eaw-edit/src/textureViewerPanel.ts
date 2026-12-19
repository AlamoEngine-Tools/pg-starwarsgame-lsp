// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import * as vscode from "vscode";

import { PanelProject } from "./panelProject";
import type {
    TextureViewerToHost,
    TextureViewerToWebview,
} from "./protocol/panels/textureViewer";
import { fetchTexture } from "./textureFetch";
import { RetargetingPanel } from "./retargetingPanel";
import { PanelRegistry } from "./webviewPanelHost";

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
export class TextureViewerPanel extends RetargetingPanel<
    TextureViewerToHost,
    TextureViewerToWebview
> {
    /** The open viewers, at most one per project - filed under the empty subject. */
    private static readonly _panels = new PanelRegistry<TextureViewerPanel>();

    private constructor(extensionUri: vscode.Uri, project: PanelProject) {
        super(extensionUri, {
            project,
            viewType: "aetTextureViewer",
            title: vscode.l10n.t("Texture viewer"),
            script: "textureViewer.js",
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

    /**
     * The texture's entry - where it comes from and its file - and its bytes, sent together. The entry
     * is the Mod Browser's own, found by its name in the list of textures.
     */
    private async _load(name: string): Promise<void> {
        const current = this.begin();
        this.name = name;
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

        this.file = entry?.file ?? null;
        this.sendWhenReady({
            type: "subject",
            name,
            origin: row?.origin ?? null,
            originName: row?.originName ?? null,
            layers: outline.ok ? outline.value.layers : [],
            revealReason: this.file ? null : (reveal?.reason ?? "notFound"),
            data: texture.data,
            error: texture.error,
        });
    }
}

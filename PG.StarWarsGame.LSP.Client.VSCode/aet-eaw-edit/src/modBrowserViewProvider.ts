// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The Mod Browser's outlines in the sidebar (#270): picking one opens the project's browser on it.
// The lists themselves live in the panel, where they can be paged and searched.

import * as vscode from "vscode";

import type { LspGateway } from "./lsp/lspGateway";
import type { ProjectTree } from "./projectGroupedTree";
import { DEFAULT_OUTLINE, type SymbolOutline } from "./protocol/modBrowser";

export const OPEN_MOD_BROWSER = "aet-eaw-edit.lsp.openModBrowser";

/** One outline. */
export class ModBrowserOutlineItem extends vscode.TreeItem {
    constructor(
        public readonly outline: SymbolOutline,
        label: string,
        icon: string,
    ) {
        super(label, vscode.TreeItemCollapsibleState.None);
        this.contextValue = "aetModBrowserOutline";
        this.iconPath = new vscode.ThemeIcon(icon);
        this.command = {
            command: OPEN_MOD_BROWSER,
            title: vscode.l10n.t("Open in the Mod Browser"),
            arguments: [this],
        };
    }
}

/**
 * An outline's name and picture in the view. The server names the outlines by key (#383); the words
 * are the client's, and an outline it has none for is listed by its key.
 *
 * The pictures are glyphs of the extension's own icon font (resources/icons/font), which VS Code paints in
 * the theme's icon colour. None is one of VS Code's symbol icons: it paints those in the colour of their
 * symbol kind, and an outline in a colour among plain ones reads as marked.
 */
function outlineLook(outline: SymbolOutline): { label: string; icon: string } {
    switch (outline) {
        case "gameData":
            return {
                label: vscode.l10n.t("Game Data"),
                icon: "aet-eaw-edit-game-data",
            };
        case "assets":
            return {
                label: vscode.l10n.t("Assets"),
                icon: "aet-eaw-edit-assets",
            };
        case "scripts":
            return {
                label: vscode.l10n.t("Scripts"),
                icon: "aet-eaw-edit-scripts",
            };
        case "schema":
            return {
                label: vscode.l10n.t("Schema"),
                icon: "aet-eaw-edit-schema",
            };
        case "localisation":
            return {
                label: vscode.l10n.t("Localisation"),
                icon: "aet-eaw-edit-localisation",
            };
        case "story":
            return {
                label: vscode.l10n.t("Story"),
                icon: "aet-eaw-edit-story",
            };
        default:
            return { label: outline, icon: "list-unordered" };
    }
}

/**
 * One project's outlines, as its server names them (#383): the view keeps no list of its own, so a
 * new outline on the server is a new row here. None are listed until the server has answered.
 */
export class ModBrowserViewProvider implements ProjectTree<ModBrowserOutlineItem> {
    static readonly viewId = "aet-eaw-edit.lsp.modBrowser";

    /** The outlines the server named, in its order; null until it has. */
    private _outlines: readonly SymbolOutline[] | null = null;

    private readonly _onDidChangeTreeData = new vscode.EventEmitter<
        ModBrowserOutlineItem | undefined
    >();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    constructor(private readonly lsp: LspGateway) {}

    async getChildren(
        element?: ModBrowserOutlineItem,
    ): Promise<ModBrowserOutlineItem[]> {
        if (element) {
            return [];
        }
        if (this._outlines === null) {
            await this._load();
        }
        return (this._outlines ?? []).map((outline) => {
            const look = outlineLook(outline);
            return new ModBrowserOutlineItem(outline, look.label, look.icon);
        });
    }

    getTreeItem(element: ModBrowserOutlineItem): vscode.TreeItem {
        return element;
    }

    /**
     * Asks the server for every outline's summary once the scan is done, so the project counts as
     * ready only when a browser opened now would show its counts at once. The answers themselves
     * are not kept: the panel asks again when it opens, and the server answers from its index.
     */
    async preload(): Promise<void> {
        await this._load();
        if (this._outlines === null) {
            return;
        }
        this._onDidChangeTreeData.fire(undefined);
        await Promise.all(
            this._outlines.map((outline) =>
                this.lsp.request("aet/getSymbolOutline", { outline }),
            ),
        );
    }

    refresh(): void {
        this._onDidChangeTreeData.fire(undefined);
    }

    /**
     * Asks which outlines there are. Any outline's answer names them all; the default one is asked
     * for. Left unknown on a failure, so the next look at the view asks again.
     */
    private async _load(): Promise<void> {
        if (!this.lsp.isRunning) {
            return;
        }
        const outcome = await this.lsp.request("aet/getSymbolOutline", {
            outline: DEFAULT_OUTLINE,
        });
        if (outcome.ok) {
            this._outlines = outcome.value.outlines;
        }
    }
}

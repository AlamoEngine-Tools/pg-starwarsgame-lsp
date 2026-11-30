// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import * as vscode from "vscode";

import { creditsCrawl } from "./creditsCrawl";
import { isCredits, LocalisationSession } from "./localisationSession";
import {
    PanelRegistry,
    panelSetKey,
    WebviewPanelHost,
} from "./webviewPanelHost";
import { PanelProject } from "./panelProject";
import type {
    LocalisationEditorToHost,
    LocalisationEditorToWebview,
} from "./protocol/panels/localisationEditor";

/**
 * The localisation grid, hosted in a real editor tab.
 *
 * One panel per set of files, keyed case-insensitively by their paths: two tabs on one file would
 * each hold their own staged queue and their own content hash, so whichever saved second would be
 * refused as stale having silently lost the other's work.
 *
 * The tab is only where the grid is shown. What the grid's host side does - reading the set,
 * validating and saving, the prompt for unsaved work - is its {@link LocalisationSession} (#384).
 */
export class LocalisationEditorPanel extends WebviewPanelHost<
    LocalisationEditorToHost,
    LocalisationEditorToWebview
> {
    private static readonly _panels =
        new PanelRegistry<LocalisationEditorPanel>();

    private readonly _session: LocalisationSession;

    private constructor(
        filePaths: string[],
        focusLanguage: string | undefined,
        label: string,
        category: string,
        extensionUri: vscode.Uri,
        project: PanelProject,
    ) {
        // Two view types, so a menu contribution can target one kind of file. The credits editor
        // has a crawl to preview; the translation editor has nothing of the sort.
        //
        // Two editors as well, not one that decides what it is looking at: a credits file is an
        // ordered list addressed by position, a translation file a lookup table addressed by key,
        // and the single grid that tried to be both put credits behaviour into text files
        // repeatedly. The category comes from the tree, so the choice is made before the webview
        // exists - the script cannot be swapped afterwards.
        super(extensionUri, {
            project,
            viewType: isCredits(category)
                ? "aetCreditsEditor"
                : "aetTranslationEditor",
            title: vscode.l10n.t("Loc: {0}", label),
            column: vscode.ViewColumn.Active,
            script: isCredits(category)
                ? "creditsEditor.js"
                : "translationEditor.js",
            enableFindWidget: true,
            // The grid fills the tab exactly. Without this the editor sits inside whatever margin
            // and padding the host's default stylesheet gives the body, and a full-height layout
            // then overflows by that much - which pushes the footer under the table off the bottom
            // of the window.
            bodyStyle:
                "  html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; }\n" +
                "  #root { height: 100%; }",
        });

        this._session = new LocalisationSession(
            {
                project,
                extensionUri,
                post: (message) => this.post(message),
                openFile: (filePath, fileLabel, fileCategory) =>
                    LocalisationEditorPanel.show(
                        filePath,
                        fileLabel,
                        fileCategory,
                        extensionUri,
                        project,
                    ),
            },
            filePaths,
            label,
            category,
            focusLanguage,
        );

        // A disposed webview cannot veto its own close, so the session, which mirrored the staged
        // queue as it changed, is what offers to save it.
        this.onDidDispose(() => {
            creditsCrawl.closed(this);
            void this._session.promptSaveOnClose();
        });

        // Reported so a crawl command contributed to the editor title bar knows which grid it
        // belongs to - a menu command carries no argument identifying the tab it was clicked on.
        // A translation file has no crawl, and says so.
        const crawl = isCredits(category) ? this._session : null;
        this.panel.onDidChangeViewState((e) => {
            if (e.webviewPanel.active) {
                creditsCrawl.front(this, crawl);
            }
        });
        creditsCrawl.front(this, crawl);
    }

    static show(
        filePath: string,
        label: string,
        category: string,
        extensionUri: vscode.Uri,
        project: PanelProject,
    ): void {
        LocalisationEditorPanel.showSet(
            [filePath],
            label,
            category,
            extensionUri,
            project,
        );
    }

    /**
     * Opens a set of single-language files as one table.
     *
     * Keyed on the whole set, so opening the set and then one of its files reveals the same tab
     * rather than a second one holding a competing staged queue for the same files.
     *
     * @param focusLanguage Shown alone at first - what opening one language of a set means. The
     *     other columns are hidden, not absent, so they are one click away in the column menu.
     */
    static showSet(
        filePaths: string[],
        label: string,
        category: string,
        extensionUri: vscode.Uri,
        project: PanelProject,
        focusLanguage?: string,
    ): void {
        const id = panelSetKey(filePaths);
        const existing = LocalisationEditorPanel._panels.get(project.key, id);
        if (existing) {
            // The set and every language in it map to one tab - deliberately, so they cannot stage
            // competing edits against the same files. Revealing alone is therefore not enough:
            // clicking a language while the set is open has to change which columns are shown, or
            // the click does nothing at all.
            existing._session.focusOn(focusLanguage);
            existing.reveal();
            return;
        }

        LocalisationEditorPanel._panels.track(
            id,
            new LocalisationEditorPanel(
                filePaths,
                focusLanguage,
                label,
                category,
                extensionUri,
                project,
            ),
        );
    }

    /**
     * Tells every open tab of one project its file may have changed underneath it. All of that
     * project's, because `aet/localisationIndexUpdated` carries no payload - it cannot say which
     * file moved - and only that project's, because another project's server said nothing about
     * its own files.
     */
    static invalidateAll(projectKey: string): void {
        for (const panel of LocalisationEditorPanel._panels.forProject(
            projectKey,
        )) {
            panel._session.invalidate();
        }
    }

    static disposeAll(): void {
        LocalisationEditorPanel._panels.disposeAll();
    }

    protected onMessage(msg: LocalisationEditorToHost): Promise<void> {
        return this._session.handle(msg);
    }
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import * as vscode from "vscode";

import { PanelProject } from "./panelProject";
import {
    panelKey,
    panelTitle,
    type StoryGraphTarget,
} from "./storyGraphTarget";
import {
    STORY_GRAPH_RELAY_METHODS,
    StoryGraphSession,
} from "./storyGraphSession";
import { PanelRegistry, WebviewPanelHost } from "./webviewPanelHost";
import type {
    StoryGraphToHost,
    StoryGraphToWebview,
} from "./protocol/panels/storyGraph";
import { RequestMethod } from "./protocol";

/**
 * The story graph as a tab of its own, one panel per campaign FACTION and SCOPE - a campaign's
 * factions are separate story chains and never share a graph, and within a faction each tactical
 * battle is a sub-graph of its own: the galactic panel shows a battle as one portal, the battle's
 * panel shows the galactic events it touches as portals back. The webview (a rete.js app bundled to
 * out/webview/storyGraph.js) is a pure renderer.
 *
 * Everything the graph has its host do is a {@link StoryGraphSession}'s (#385): this class only
 * hosts one - it files the tab under its project, hands the session the graph's messages and opens
 * another scope as another tab.
 */
export class StoryGraphPanel extends WebviewPanelHost<
    StoryGraphToHost,
    StoryGraphToWebview
> {
    private static readonly _panels = new PanelRegistry<StoryGraphPanel>();

    private readonly _session: StoryGraphSession;

    /** Parameter completion and the filter pills' pins, which the webview asks for through the shared request relay. */
    protected override readonly relayMethods: readonly RequestMethod[] =
        STORY_GRAPH_RELAY_METHODS;

    private constructor(
        target: StoryGraphTarget,
        extensionUri: vscode.Uri,
        project: PanelProject,
    ) {
        // No bodyStyle: this webview resets the page from inside its own styled-components global,
        // which is where the rest of its canvas styling lives.
        super(extensionUri, {
            project,
            viewType: "aetStoryGraph",
            title: panelTitle(target),
            column: vscode.ViewColumn.Active,
            script: "storyGraph.js",
        });

        this._session = new StoryGraphSession(
            {
                project,
                post: (message) => this.post(message),
                // A portal opens the scope it stands for as a tab of its own.
                openGraph: (scope, centerOn, simulate) =>
                    StoryGraphPanel.show(
                        scope,
                        extensionUri,
                        project,
                        centerOn,
                        simulate,
                    ),
            },
            target,
        );

        // A disposed webview cannot veto its own close, so the session, which mirrored the staged
        // queue as it changed, offers to save what is left.
        this.onDidDispose(() => {
            this._session.dispose();
            void this._session.promptSaveOnClose();
        });
    }

    /**
     * Opens or reveals the panel for a target. `centerOn` is a node the revealed graph should
     * centre on - how a portal lands the reader on the event it stands for rather than wherever
     * the other panel was last left. The panel is filed under its project, so two projects'
     * campaigns of one name open two tabs, each on its own server.
     */
    static show(
        target: StoryGraphTarget,
        extensionUri: vscode.Uri,
        project: PanelProject,
        centerOn?: string,
        simulate = false,
    ): void {
        const key = panelKey(target);
        const existing = StoryGraphPanel._panels.get(project.key, key);
        if (existing) {
            existing.reveal();
            existing._session.reveal(centerOn, simulate);
            return;
        }
        const panel = StoryGraphPanel._panels.track(
            key,
            new StoryGraphPanel(target, extensionUri, project),
        );
        panel._session.landOn(centerOn, simulate);
    }

    /**
     * Called on `aet/storyGraphChanged` - refreshes the panels the change reached.
     *
     * The notification names CAMPAIGNS while a panel is one campaign faction, so every faction of
     * an invalidated campaign refreshes. That is wider than it needs to be and deliberately so: a
     * thread can be listed by more than one faction's manifest, so narrowing by faction here would
     * have to repeat the server's closure walk to stay correct. Only the notifying project's panels
     * are reached: another project's campaign of the same name is another campaign.
     */
    static refreshInvalidated(campaigns: string[], projectKey: string): void {
        const invalidated = new Set(campaigns.map((c) => c.toLowerCase()));
        for (const panel of StoryGraphPanel._panels.forProject(projectKey)) {
            if (invalidated.has(panel._session.target.campaign.toLowerCase())) {
                panel._session.invalidate();
            }
        }
    }

    static disposeAll(): void {
        StoryGraphPanel._panels.disposeAll();
    }

    /**
     * Called on `aet/storySimChanged` - the panel showing that session re-fetches its state.
     *
     * A session is one scope: the galactic story, or one battle. The server names the scope a
     * change happened in and pushes both when a battle's resolution reaches the galaxy, so the
     * routing here is exact rather than fanned out over the faction.
     */
    static simChanged(target: StoryGraphTarget, projectKey: string): void {
        StoryGraphPanel._panels
            .get(projectKey, panelKey(target))
            ?._session.simChanged();
    }

    /** A completion request is for this panel's campaign faction, which the session knows. */
    protected override relayParams(method: string, params: unknown): unknown {
        return this._session.relayParams(method, params);
    }

    protected async onMessage(msg: StoryGraphToHost): Promise<void> {
        await this._session.handle(msg);
    }
}

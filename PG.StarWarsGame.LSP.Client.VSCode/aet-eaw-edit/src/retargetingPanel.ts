// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import * as vscode from "vscode";

import { LatestRequest } from "./latestRequest";
import { PanelProject } from "./panelProject";
import { FILLING_BODY_STYLE, WebviewPanelHost } from "./webviewPanelHost";

/** What a retargeting page sends besides its own vocabulary: the reader's Reveal and Copy name. */
interface RetargetingToHost {
    type: string;
}

/**
 * A panel that shows one subject at a time and is retargeted rather than opened again: the texture
 * viewer and the sound player. Clicking through a mod's textures or sounds shows each in turn in
 * the one tab, rather than leaving a trail of them.
 *
 * The two were one panel written twice: the subject's name and file, the answer for the subject
 * asked for last, the subject held until the page listens, Reveal and Copy name. They are here
 * once; a panel adds what its subject is and how it is read.
 */
export abstract class RetargetingPanel<
    TIn extends RetargetingToHost,
    TOut extends { type: string },
> extends WebviewPanelHost<TIn, TOut> {
    /** The subject shown, for Copy name. */
    protected name = "";
    /** The subject's file, for Reveal; null where it has none on disk. */
    protected file: string | null = null;
    private readonly loads = new LatestRequest();

    protected constructor(
        extensionUri: vscode.Uri,
        spec: {
            project: PanelProject;
            viewType: string;
            title: string;
            script: string;
        },
    ) {
        super(extensionUri, {
            ...spec,
            column: vscode.ViewColumn.Active,
            bodyStyle: FILLING_BODY_STYLE,
        });
    }

    /**
     * Starts reading a subject: its file is unknown until its entry is read. What it returns says,
     * once the answers are in, whether this is still the subject asked for last.
     */
    protected begin(): () => boolean {
        this.file = null;
        return this.loads.begin();
    }

    protected async onMessage(msg: TIn): Promise<void> {
        switch (msg.type) {
            case "reveal":
                if (this.file) {
                    await vscode.commands.executeCommand(
                        "revealFileInOS",
                        vscode.Uri.file(this.file),
                    );
                }
                return;
            case "copyName":
                if (this.name) {
                    await vscode.env.clipboard.writeText(this.name);
                }
                return;
            default:
                return;
        }
    }
}

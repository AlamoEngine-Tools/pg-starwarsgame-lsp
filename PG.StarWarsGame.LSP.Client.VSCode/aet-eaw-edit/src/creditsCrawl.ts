// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import * as vscode from "vscode";

import { CrawlTarget } from "./crawlTarget";

/**
 * Set while the tab in front shows a credits grid. The crawl's title-bar buttons are shown by it on
 * a Mod Browser tab, which shows a credits file only some of the time (package.json, editor/title).
 */
export const CREDITS_CRAWL_KEY = "aet-eaw-edit.creditsCrawl.available";

/** The credits grid the crawl commands apply to, as every tab that can show one reports it. */
export const creditsCrawl = new CrawlTarget((available) => {
    void vscode.commands.executeCommand(
        "setContext",
        CREDITS_CRAWL_KEY,
        available,
    );
});

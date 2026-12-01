// The story graph panel, as the SET tests read it.
import { browser } from "@wdio/globals";
import { command, tabLabels } from "../protocol.js";
import { rail, tabs } from "./modBrowser.js";

/**
 * Runs a read inside the newest webview panel, then leaves it. The toasts are hidden first - kept in
 * the notification centre - because one over the panel takes a pointer click meant for it.
 */
export async function inNewestWebview<T>(read: () => Promise<T>, timeout = 90_000): Promise<T> {
    const workbench = await browser.getWorkbench();
    let views: Awaited<ReturnType<typeof workbench.getAllWebviews>> = [];
    await browser.waitUntil(async () => (views = await workbench.getAllWebviews()).length > 0, {
        timeout,
        timeoutMsg: "No webview panel opened",
    });
    await browser.executeWorkbench((vscode) => vscode.commands.executeCommand("notifications.hideToasts"));
    const view = views[views.length - 1];
    await view.open();
    try {
        return await read();
    } finally {
        await view.close();
    }
}

/**
 * Opens a campaign's story graph for a faction, as a reader does since the command lands in the Mod
 * Browser (#386): Open Story Graph opens the story's page there, and the page's action opens the graph.
 * The graph is then the newest panel.
 */
export async function openStoryGraph(campaign: string, faction: string): Promise<void> {
    await command("aet-eaw-edit.lsp.openStoryGraph", { campaignName: campaign, factionName: faction });
    // The browser is not the newest panel while a graph opened before it is still open: the panel is the
    // one on screen whose page in front is this story's and offers its graph. Another project's browser on
    // the same story sits hidden behind it.
    const action = 'nav.preview-actions .dock-tile[title="Open story graph"]';
    const story = `${faction} - ${campaign}`.toLowerCase();
    const workbench = await browser.getWorkbench();
    let clicked = false;
    let seen: string[] = [];
    await browser.waitUntil(
        async () => {
            seen = [];
            for (const view of (await workbench.getAllWebviews()).reverse()) {
                if (!(await view.elem.isDisplayed())) {
                    seen.push("hidden");
                    continue;
                }
                await view.open();
                try {
                    const tile = await browser.$(action);
                    seen.push(
                        `tile ${await tile.isExisting()}, tabs ${JSON.stringify(await tabs())}, rail ${JSON.stringify(
                            (await rail()).slice(0, 12).map((n) => `${n.depth}:${n.label}`),
                        )}`,
                    );
                    if (
                        (await tile.isExisting()) &&
                        (await tabs()).some((t) => t.on && t.name.toLowerCase() === story) &&
                        (await tile.isClickable())
                    ) {
                        await tile.click();
                        clicked = true;
                        return true;
                    }
                } finally {
                    await view.close();
                }
            }
            return clicked;
        },
        { timeout: 120_000, interval: 1_000 },
    ).catch(async (e) => {
        throw new Error(
            `The Mod Browser did not open the story of ${faction} in ${campaign}: ${seen.join(" | ")} ` +
                `tabs ${JSON.stringify(await tabLabels())} (${e})`,
        );
    });
    // The graph's own tab, newer than the browser it was opened from.
    await browser.waitUntil(async () => (await tabLabels()).some((t) => t.startsWith(`Story - ${campaign} - ${faction}`)), {
        timeout: 60_000,
        timeoutMsg: `No story graph tab opened for ${faction} in ${campaign}`,
    });
}

/**
 * The modes the story graph's switch offers, as their tooltips name them; a disabled one says why. The
 * switch renders even for a campaign the game never loads, so the graph's own status is checked first.
 */
export async function storyModes(campaign: string, faction: string): Promise<string[]> {
    await openStoryGraph(campaign, faction);
    return inNewestWebview(async () => {
        const position = await browser.$("button.rotary-pos");
        await position.waitForExist({ timeout: 90_000 });
        await graphLoaded();
        return browser.execute(() =>
            Array.from(document.querySelectorAll("button.rotary-pos")).map((b) => b.getAttribute("title") ?? ""),
        );
    });
}

/** Waits until the graph has drawn its events, failing on a campaign it reports missing. Run inside the panel. */
export async function graphLoaded(timeout = 120_000): Promise<void> {
    await browser.waitUntil(
        async () => {
            const status: string = await browser.execute(() => document.querySelector("p.status")?.textContent ?? "");
            if (/was not found/.test(status)) throw new Error(`The story graph says: ${status}`);
            return browser.execute(() => document.querySelector(".minimap") !== null && !document.querySelector(".minimap-empty"));
        },
        { timeout, timeoutMsg: "The story graph drew nothing" },
    );
}

/** Closes every editor and panel. */
export async function closeAll(): Promise<void> {
    await browser.executeWorkbench((vscode) => vscode.commands.executeCommand("workbench.action.closeAllEditors"));
}

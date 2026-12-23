// The story graph panel, as the SET tests read it.
import { browser } from "@wdio/globals";
import { command, tabLabels } from "../protocol.js";
import { rail, tabs } from "./modBrowser.js";

/** The tooltip of the dial's Simulation while the simulator's setting is off. */
export const SIMULATION_OFF = "Simulation - off in the experimental settings";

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
 * The same inside the webview panel on screen: with several panels open, the one a click just brought
 * forward is not always the newest.
 */
export async function inShownWebview<T>(read: () => Promise<T>, timeout = 90_000): Promise<T> {
    const workbench = await browser.getWorkbench();
    let shown: Awaited<ReturnType<typeof workbench.getAllWebviews>>[number] | undefined;
    await browser.waitUntil(
        async () => {
            for (const view of await workbench.getAllWebviews()) {
                if (await view.elem.isDisplayed()) {
                    shown = view;
                }
            }
            return shown !== undefined;
        },
        { timeout, timeoutMsg: "No webview panel is on screen" },
    );
    await browser.executeWorkbench((vscode) => vscode.commands.executeCommand("notifications.hideToasts"));
    await shown!.open();
    try {
        return await read();
    } finally {
        await shown!.close();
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

// What the story graph specs read and press, in one place: when the panel's markup moves, it is
// corrected here and not in every spec that pressed the same button.

/** A point on screen, in the panel. */
export interface Point {
    x: number;
    y: number;
}

/** A box on screen, in the panel. */
export interface Box {
    left: number;
    right: number;
    top: number;
    bottom: number;
}

/** A dot of a card: its middle, and whether it is drawn as a ring. */
export interface Dot extends Point {
    hollow: boolean;
}

/** An event's card as drawn: its band, its reward strip and its dots. */
export interface EventCard {
    band: Box;
    strip: Box | null;
    in: Dot | null;
    out: Dot | null;
    reward: Dot | null;
}

export const middleOf = (box: Box): Point => ({ x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 });

/** The mounted card of the event with this name, or null while it is not drawn. Run inside the panel. */
export async function eventCard(label: string): Promise<EventCard | null> {
    return browser.execute((name: string) => {
        const node = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="node"]')).find(
            (n) => (n.querySelector(".band .title")?.textContent ?? "").trim() === name,
        );
        if (!node) return null;
        const box = (el: Element | null) => {
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const dot = (selector: string) => {
            const el = node.querySelector<HTMLElement>(selector);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2, hollow: el.classList.contains("hollow") };
        };
        return {
            band: box(node.querySelector(".band"))!,
            strip: box(node.querySelector(".reward-strip")),
            in: dot(".input-socket"),
            out: dot(".output-socket"),
            reward: dot(".reward-socket"),
        };
    }, label);
}

/** The dock's foot: the minimap and the canvas tools over it. */
export const FOOT = ".right-dock .dock-overview";

/** Presses the foot's tool with this title, then gives the canvas `settle` ms to follow. Run inside the panel. */
export async function pressFootTool(title: string, settle = 400): Promise<void> {
    await browser.execute(
        (selector: string, name: string) =>
            document.querySelector<HTMLButtonElement>(`${selector} button[title="${name}"]`)?.click(),
        FOOT,
        title,
    );
    await browser.pause(settle);
}

/** The canvas's zoom in percent, as the foot's readout says it. Run inside the panel. */
export async function zoomPercent(): Promise<number> {
    const text: string = await browser.execute(
        (selector: string) => (document.querySelector(`${selector} .zoom-readout`)?.textContent ?? "").trim(),
        FOOT,
    );
    const match = /^(\d+)%$/.exec(text);
    if (!match) throw new Error(`The readout says '${text}'`);
    return Number(match[1]);
}

/** A point in the panel as a pointer target: an offset from the body's middle. Run inside the panel. */
export async function pointerTarget(p: Point) {
    const middle = await browser.execute(() => {
        const r = document.body.getBoundingClientRect();
        return {
            x: (Math.max(r.left, 0) + Math.min(r.right, window.innerWidth)) / 2,
            y: (Math.max(r.top, 0) + Math.min(r.bottom, window.innerHeight)) / 2,
        };
    });
    return { origin: await browser.$("body"), x: Math.round(p.x - middle.x), y: Math.round(p.y - middle.y) };
}

/** Two presses at one point, close enough together to be a double-click. Run inside the panel. */
export async function doubleClickAt(p: Point): Promise<void> {
    await browser.action("pointer").move(await pointerTarget(p)).down().up().pause(60).down().up().perform();
    await browser.pause(300);
}

/** The number pairs of a path's `d`, as points: the corners of a path drawn as straight lines. */
export function pathCorners(d: string): Point[] {
    const numbers = (d.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g) ?? []).map(Number);
    const points: Point[] = [];
    for (let i = 0; i + 1 < numbers.length; i += 2) points.push({ x: numbers[i], y: numbers[i + 1] });
    return points;
}

// The story captures of the briefs: the campaign in the Mod Browser and the Rebel graph of
// Campaign_Endor_Bigger.
import fs from "node:fs";
import { browser } from "@wdio/globals";
import { command } from "../protocol.js";
import {
    BROWSER_TAB,
    openOutline,
    rail,
    railExpand,
    tabs,
} from "../specs/modBrowser.js";
import {
    eventCard,
    graphLoaded,
    openStoryGraph,
    type Point,
    pointerTarget,
    pressFootTool,
} from "../specs/storyGraph.js";
import {
    bufferText,
    type Capture,
    Checks,
    file,
    inPanel,
    park,
    press,
    record,
    restore,
    run,
    type Scene,
    shot,
} from "./harness.js";

const CAMPAIGN = "Campaign_Endor_Bigger";
const STORY_XML = "Data/XML/Story_Endor_Bigger.xml";
const GRAPH_TAB = /^Story - Campaign_Endor_Bigger - Rebel$/;
/** Every graph frame: the graph alone, the side bar closed to give it the width its events need. */
const GRAPH_SCENE: Scene = { tabs: [GRAPH_TAB], sideBar: null };
/** The events story/graph names, in the brief's order. */
const EVENTS = [
    "Rebels_Arrive_Endor",
    "Ewoks_Notice",
    "Endor_Scoreboard_Zeroed",
    "Battle_Of_Endor_Again",
    "Battle_Of_Endor_Again_Lost",
    "Battle_Of_Endor_Again_Won",
    "Ewoks_Grow_Further",
];

/**
 * Opens the Rebel graph from its story's page in the Mod Browser, waits until it has drawn and closes the
 * browser again, so the graph is the only tab.
 */
export async function openRebelGraph(): Promise<void> {
    // The side bar closed: the graph's whole width fits at a zoom that draws the events themselves, where
    // with the Explorer open the fit lands just below it and shows only the overview's coloured boxes.
    await run("workbench.action.closeSidebar");
    await openStoryGraph(CAMPAIGN, "Rebel");
    await inPanel(() => graphLoaded());
    await browser.executeWorkbench(async (vscode) => {
        for (const tab of vscode.window.tabGroups.all.flatMap(
            (g: any) => g.tabs,
        ))
            if (/^Mod Browser(?: - .+)?$/.test(tab.label))
                await vscode.window.tabGroups.close(tab);
    });
    await browser.pause(800);
    await fit();
}

/**
 * Presses Fit graph to view, then zooms in a little at a time until the graph draws its events as nodes
 * rather than as the overview's boxes, as long as every node stays inside the canvas.
 */
export async function fit(): Promise<void> {
    await inPanel(async () => {
        await pressFootTool("Fit graph to view", 1_500);
        const canvas = await browser.$(".canvas-area");
        for (let i = 0; i < 6 && (await nodesShown()).length === 0; i++) {
            await browser
                .action("wheel")
                .scroll({ origin: canvas, x: 0, y: 0, deltaY: -40 })
                .perform();
            await browser.pause(600);
        }
    });
}

interface ShownNode {
    name: string;
    inside: boolean;
}

/** The events the graph draws as nodes, and whether each lies wholly inside the canvas. Run in the graph. */
async function nodesShown(): Promise<ShownNode[]> {
    return browser.execute(() => {
        const area = document
            .querySelector(".canvas-area")!
            .getBoundingClientRect();
        return Array.from(document.querySelectorAll("span.title")).map((t) => {
            let node: Element | null = t;
            while (node && !node.querySelector(".input-socket"))
                node = node.parentElement;
            const r = node?.getBoundingClientRect();
            return {
                name: (t.textContent ?? "").trim(),
                inside:
                    r !== undefined &&
                    r.left >= area.left &&
                    r.right <= area.right &&
                    r.top >= area.top &&
                    r.bottom <= area.bottom,
            };
        });
    });
}

/** The events a story file defines, by name. */
function eventsOf(rel: string): string[] {
    return [
        ...fs
            .readFileSync(file(rel), "utf8")
            .matchAll(/<Event\s+Name="([^"]+)"/g),
    ].map((m) => m[1]);
}

/** Drags the Mod Browser's rail wider by `by` pixels, or narrower. Run in the browser. */
async function widenRail(by: number): Promise<void> {
    await browser
        .action("pointer")
        .move({ origin: await browser.$(".resize-handle-e") })
        .down()
        .move({ origin: "pointer", x: by, y: 0, duration: 200 })
        .up()
        .perform();
    // Off the handle by way of the page: parked outside the panel's frame, the pointer leaves it hovered.
    await browser
        .action("pointer")
        .move({ origin: await browser.$("section.entry-head") })
        .perform();
    await browser.pause(500);
}

const BATTLE = "Story_Plots_Endor_Bigger_Land";
/** How much wider the campaign's tree is drawn than the rail opens, so its names read in full. */
const RAIL_EXTRA = 110;

const campaignView: Capture = {
    async run() {
        // The Story outline in the view first, as a reader opens it; the command then unfolds the story.
        await openOutline("Story");
        await command("aet-eaw-edit.lsp.openStoryGraph", {
            campaignName: CAMPAIGN,
            factionName: "Rebel",
        });
        const checks = new Checks();
        await inPanel(async () => {
            await browser.waitUntil(
                async () =>
                    (await tabs()).some(
                        (t) => t.on && t.name === `Rebel - ${CAMPAIGN}`,
                    ),
                {
                    timeout: 60_000,
                    timeoutMsg: "The story's page never opened",
                },
            );
            await railExpand(BATTLE, 4);
            await widenRail(RAIL_EXTRA);
            const nodes = await rail();
            checks.that(
                nodes.some((n) => n.aside === CAMPAIGN || n.label === CAMPAIGN),
                `the tree shows ${CAMPAIGN}`,
                nodes,
            );
            checks.that(
                nodes.some((n) => n.label === "Story_Endor_Bigger.xml"),
                "the tree shows the galactic thread Story_Endor_Bigger.xml",
                nodes.map((n) => n.label),
            );
            const at = nodes.findIndex((n) => n.label === BATTLE);
            const end = nodes.findIndex(
                (n, i) => i > at && n.depth <= nodes[at].depth,
            );
            const under = nodes
                .slice(at + 1, end < 0 ? undefined : end)
                .map((n) => n.label);
            checks.that(
                under.includes("Story_Endor_Bigger_Land.xml") &&
                    under.includes("Story_Endor_Bigger"),
                "the battle holds its plot file and its script",
                under,
            );
            const cut: string[] = await browser.execute(() =>
                Array.from(document.querySelectorAll("nav.rail .label"))
                    .filter((l) => l.scrollWidth > l.clientWidth)
                    .map((l) => (l.textContent ?? "").trim()),
            );
            checks.that(cut.length === 0, "the tree's names read in full", cut);
        });
        try {
            await shot("story/campaign-view", checks, {
                tabs: [BROWSER_TAB],
                sideBar: "Empire at War Edit: Mod Browser",
            });
        } finally {
            // The width is kept for the session; the captures after this one take the rail as it opens.
            await inPanel(() => widenRail(-RAIL_EXTRA));
        }
    },
};

const graph: Capture = {
    async run() {
        await openRebelGraph();
        const checks = new Checks();
        const { shown, portal } = await inPanel(async () => ({
            shown: await nodesShown(),
            portal: await browser.execute(() => {
                const area = document
                    .querySelector(".canvas-area")!
                    .getBoundingClientRect();
                return Array.from(document.querySelectorAll(".canvas *")).some(
                    (e) => {
                        if (
                            e.children.length > 0 ||
                            (e.textContent ?? "").trim() !==
                                "Story_Plots_Endor_Bigger_Land.xml"
                        )
                            return false;
                        const r = e.getBoundingClientRect();
                        return (
                            r.width > 0 &&
                            r.left >= area.left &&
                            r.right <= area.right
                        );
                    },
                );
            }),
        }));
        for (const name of EVENTS) {
            const node = shown.find((n) => n.name === name);
            checks.that(
                node?.inside === true,
                `${name} is drawn as an event node inside the frame`,
                node ?? shown.map((n) => n.name),
            );
        }
        checks.that(
            portal,
            "Battle_Of_Endor_Again's battle portal is inside the frame",
        );
        await shot("story/graph", checks, GRAPH_SCENE);
    },
};

const colourKey: Capture = {
    async run() {
        await openRebelGraph();
        const checks = new Checks();
        const seen = await inPanel(async () => {
            await press('button[title="Colour key"]');
            await (
                await browser.$(".colour-key")
            ).waitForDisplayed({ timeout: 10_000 });
            await browser.pause(1_000);
            return browser.execute(() => {
                const key = document.querySelector(
                    ".colour-key",
                ) as HTMLElement;
                const canvas = document.querySelector(
                    ".canvas-area",
                ) as HTMLElement;
                return {
                    text: key.innerText,
                    keyLeft: key.getBoundingClientRect().left,
                    canvasLeft: canvas.getBoundingClientRect().left,
                    canvasWidth: canvas.getBoundingClientRect().width,
                };
            });
        });
        checks.that(
            /NODES/i.test(seen.text) && /EDGES/i.test(seen.text),
            "the flyout shows node and edge styles",
            seen.text.slice(0, 120),
        );
        checks.that(
            /Inactive|Waiting/.test(seen.text) && /Requires/.test(seen.text),
            "the flyout keys borders and edges",
            seen.text.slice(0, 200),
        );
        checks.that(
            seen.keyLeft - seen.canvasLeft > seen.canvasWidth * 0.4,
            "the graph is visible beside the flyout",
            seen,
        );
        await shot("story/colour-key", checks, GRAPH_SCENE);
    },
};

/**
 * Zooms the graph in on an event, a wheel step at a time over it, until its node is drawn at least
 * `height` page pixels tall. Zoomed out, the graph draws its nodes on a canvas, so the first steps aim at
 * the event's rectangle in the overview minimap. Run in the graph.
 */
async function zoomOn(name: string, height: number): Promise<void> {
    const index = eventsOf(STORY_XML).indexOf(name);
    const canvas = await browser.$(".canvas-area");
    for (let i = 0; i < 14; i++) {
        const at: { x: number; y: number; h: number } = await browser.execute(
            (index: number, name: string) => {
                const area = document
                    .querySelector(".canvas-area")!
                    .getBoundingClientRect();
                const title = Array.from(
                    document.querySelectorAll("span.title"),
                ).find((s) => (s.textContent ?? "").trim() === name);
                let node: Element | null = title ?? null;
                while (node && !node.querySelector(".input-socket"))
                    node = node.parentElement;
                if (node) {
                    const r = node.getBoundingClientRect();
                    return {
                        x: r.x + r.width / 2 - area.x - area.width / 2,
                        y: r.y + r.height / 2 - area.y - area.height / 2,
                        h: r.height,
                    };
                }
                const box = (el: Element | null | undefined) =>
                    ["x", "y", "width", "height"].map((a) =>
                        Number(el?.getAttribute(a) ?? 0),
                    );
                const [vx, vy, vw, vh] = box(
                    document.querySelector(".minimap .mm-view"),
                );
                const [mx, my, mw, mh] = box(
                    document.querySelectorAll(".minimap .mm-node")[index],
                );
                return {
                    x: ((mx + mw / 2 - vx) / vw - 0.5) * area.width,
                    y: ((my + mh / 2 - vy) / vh - 0.5) * area.height,
                    h: 0,
                };
            },
            index,
            name,
        );
        if (at.h >= height) return;
        await browser
            .action("wheel")
            .scroll({
                origin: canvas,
                x: Math.round(at.x),
                y: Math.round(at.y),
                deltaY: -250,
            })
            .perform();
        await browser.pause(450);
    }
    throw new Error(`The graph never zoomed in far enough on ${name}`);
}

const event: Capture = {
    async run() {
        await openRebelGraph();
        const checks = new Checks();
        const slots = await inPanel(async () => {
            await zoomOn("Battle_Of_Endor_Again", 520);
            await browser.pause(1_000);
            await park();
            return browser.execute(() => {
                const area = document
                    .querySelector(".canvas-area")!
                    .getBoundingClientRect();
                const node = Array.from(
                    document.querySelectorAll('[data-testid="node"]'),
                ).find(
                    (n) =>
                        (
                            n.querySelector(".band .title")?.textContent ?? ""
                        ).trim() === "Battle_Of_Endor_Again",
                );
                return Array.from(node?.querySelectorAll("label") ?? []).map(
                    (l) => {
                        const r = l.getBoundingClientRect();
                        return {
                            text: (l.textContent ?? "").trim(),
                            title: l.getAttribute("title") ?? "",
                            inside:
                                r.left >= area.left &&
                                r.right <= area.right &&
                                r.top >= area.top &&
                                r.bottom <= area.bottom,
                        };
                    },
                );
            });
        });
        const reward = slots.filter((l) => /^Reward \d+ - /.test(l.title));
        for (const wanted of [
            "Planet",
            "Mode",
            "Attacker faction",
            "Map file",
            "Defender faction",
            "Plot file",
        ]) {
            checks.that(
                reward.some((l) => l.text === wanted && l.inside),
                `the LINK_TACTICAL slot ${wanted} is in the frame under its schema label`,
                reward,
            );
        }
        await shot("story/event", checks, GRAPH_SCENE);
    },
};

const simulation: Capture = {
    async run() {
        await openRebelGraph();
        await inPanel(async () => {
            await press('button.rotary-pos[title="Simulation"]');
            await (
                await browser.$('button.btn[title="Assume the trigger met"]')
            ).waitForExist({
                timeout: 60_000,
                timeoutMsg: "The simulation asked nothing",
            });
            const trace: string = await browser.execute(
                () =>
                    (
                        document.querySelector(
                            ".bottom-panels",
                        ) as HTMLElement | null
                    )?.innerText ?? "",
            );
            if (!/Trace/.test(trace))
                await press('button.icon-btn[title="Trace"]');
            await browser.pause(1_500);
        });
        let trace: string[] = [];
        await record(
            "story/simulation",
            8,
            async () => {
                await inPanel(async () => {
                    await browser.pause(1_000);
                    await press('button.btn[title="Assume the trigger met"]');
                    const auto = await browser.$(
                        'button.sim-answer[title^="Auto-resolve"]',
                    );
                    await auto.waitForExist({
                        timeout: 4_000,
                        timeoutMsg: "The battle never went pending",
                    });
                    await browser.pause(1_900);
                    await press('button.sim-answer[title^="Auto-resolve"]');
                    const lost = await browser.$(
                        'button.sim-answer[title$="lost - the galaxy takes the defeat"]',
                    );
                    await lost.waitForExist({
                        timeout: 3_000,
                        timeoutMsg: "Auto-resolve offered no Lost",
                    });
                    await browser.pause(1_400);
                    await press(
                        'button.sim-answer[title$="lost - the galaxy takes the defeat"]',
                    );
                    await browser.pause(1_500);
                    trace = await browser.execute(() =>
                        (
                            (
                                document.querySelector(
                                    ".bottom-panels",
                                ) as HTMLElement | null
                            )?.innerText ?? ""
                        ).split("\n"),
                    );
                });
            },
            async (checks) => {
                const named = trace
                    .map((l) => l.trim())
                    .filter((l) => EVENTS.includes(l));
                checks.that(
                    named[named.length - 1] === "Ewoks_Grow_Further",
                    "the trace ends with Ewoks_Grow_Further",
                    named.slice(-3),
                );
            },
            GRAPH_SCENE,
        );
    },
};

/** Drags with the driver's pointer from one point of the panel to another, held a moment at both ends. */
async function drag(from: Point, to: Point, duration = 600): Promise<void> {
    await browser
        .action("pointer")
        .move(await pointerTarget(from))
        .pause(150)
        .down()
        .pause(100)
        .move({ ...(await pointerTarget(to)), duration })
        .pause(150)
        .up()
        .perform();
}

const WON = "Battle_Of_Endor_Again_Won";

/** The card of an event, which must be drawn. Run in the graph. */
async function card(name: string) {
    const found = await eventCard(name);
    if (found === null || found.in === null || found.out === null)
        throw new Error(`The graph draws no card of ${name}`);
    return { band: found.band, in: found.in, out: found.out };
}

/** Drops the palette's New event at a point of the panel, the way the browser's own drag does. */
async function dropNewEvent(at: Point): Promise<void> {
    await browser.execute((at: Point) => {
        const tile = Array.from(
            document.querySelectorAll(".palette-tile"),
        ).find((t) => /New event/.test(t.textContent ?? ""))!;
        const source = tile.closest('[draggable="true"]') ?? tile;
        const dataTransfer = new DataTransfer();
        const place = {
            clientX: at.x,
            clientY: at.y,
            bubbles: true,
            cancelable: true,
            dataTransfer,
        };
        source.dispatchEvent(
            new DragEvent("dragstart", { bubbles: true, dataTransfer }),
        );
        const under = document.elementFromPoint(at.x, at.y)!;
        under.dispatchEvent(new DragEvent("dragover", place));
        under.dispatchEvent(new DragEvent("drop", place));
        source.dispatchEvent(
            new DragEvent("dragend", { bubbles: true, dataTransfer }),
        );
    }, at);
}

const editMode: Capture = {
    async run() {
        await openRebelGraph();
        const drop = await inPanel(async () => {
            await press('button.rotary-pos[title="Edit"]');
            await browser.pause(1_500);
            await pressFootTool("Fit graph to view", 1_000);
            await zoomOn(WON, 220);
            // The won branch ends near the canvas's right edge: the graph is moved to make room beside it.
            const area = await browser.execute(() => {
                const r = document
                    .querySelector(".canvas-area")!
                    .getBoundingClientRect();
                return { left: r.left, top: r.top };
            });
            const { band } = await card(WON);
            const hold = { x: area.left + 620, y: area.top + 70 };
            await drag(hold, {
                x: hold.x - (band.left - area.left - 260),
                y: hold.y - (band.top - area.top - 360),
            });
            await browser.pause(800);
            const moved = await card(WON);
            return { x: moved.band.right + 170, y: moved.band.top - 190 };
        });
        let buffer = "";
        await record(
            "story/edit-mode",
            8,
            async () => {
                await inPanel(async () => {
                    await dropNewEvent(drop);
                    // The new card opens with its name selected for typing over.
                    await (
                        await browser.$("input.title-edit")
                    ).waitForDisplayed({
                        timeout: 3_000,
                        timeoutMsg: "The dropped event asked for no name",
                    });
                    await browser.pause(500);
                    await browser.keys(["Control", "a"]);
                    for (const ch of "Ewoks_Celebrate") {
                        await browser.keys(ch);
                        await browser.pause(45);
                    }
                    await browser.keys("Enter");
                    await browser.pause(400);
                    await drag(
                        (await card(WON)).out,
                        (await card("Ewoks_Celebrate")).in,
                    );
                    await browser.pause(600);
                    await press("button.toolbar-save");
                    await browser.pause(1_000);
                });
                buffer = await bufferText(STORY_XML);
            },
            async (checks) => {
                const added =
                    /<Event\s+Name="Ewoks_Celebrate">[\s\S]*?<\/Event>/.exec(
                        buffer,
                    )?.[0] ?? "";
                checks.that(
                    added !== "",
                    "Story_Endor_Bigger.xml holds an Event named Ewoks_Celebrate",
                );
                checks.that(
                    /<Prereq>\s*Battle_Of_Endor_Again_Won\s*<\/Prereq>/.test(
                        added,
                    ),
                    "with Battle_Of_Endor_Again_Won as its prerequisite",
                    added,
                );
            },
            // Saving writes the staged edits into the thread file's editor, which opens dirty beside the graph.
            { ...GRAPH_SCENE, mayShow: ["Story_Endor_Bigger.xml"] },
        );
        restore(STORY_XML);
    },
};

export const storyCaptures: Record<string, Capture> = {
    "story/campaign-view": campaignView,
    "story/graph": graph,
    "story/event": event,
    "story/simulation": simulation,
    "story/edit-mode": editMode,
    "story/colour-key": colourKey,
};

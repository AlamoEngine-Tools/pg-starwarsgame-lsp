// STY-21: edges on a graph of more than 60 events (#223). Such a graph mounts no edge of its own: the
// canvas draws them. They carry arrowheads from 12% zoom up, and in Edit mode they take corners as a
// mounted edge does: a double-click adds one, it drags, and a double-click on it or Delete removes it.
// The corners are saved with the layout and come back with the graph. Before, the canvas drew no
// arrowhead, and a corner could not be set at all.
import fs from "node:fs";
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import {
    closeAll,
    doubleClickAt,
    eventCard,
    graphLoaded,
    inNewestWebview,
    openStoryGraph,
    type Point,
    pointerTarget,
    pressFootTool as press,
    zoomPercent as percent,
} from "./storyGraph.js";

const LAYOUT = "C:\\temp\\aet-test-STY-corners\\.aetswg\\story-layout.json";

/** Where the fixture's layout puts the two linked events; a card is 280 wide and its dots run 12 out. */
const OPENING = { x: 0, y: 0 };
const FINALE = { x: 700, y: 500 };
const RUN = 12;
/** Halfway between the two dots, where the edge turns down. */
const TURN_X = (OPENING.x + 280 + RUN + FINALE.x - RUN) / 2;

/** The corners the layout holds, over every edge. */
function saved(): Point[] {
    const layout = JSON.parse(fs.readFileSync(LAYOUT, "utf8")) as {
        waypoints?: Record<string, { points: Point[] }[]>;
    };
    return Object.values(layout.waypoints ?? {}).flatMap((edges) => edges.flatMap((e) => e.points));
}

async function savedCorners(count: number): Promise<Point[]> {
    await browser.waitUntil(async () => saved().length === count, {
        timeout: 10_000,
        timeoutMsg: `The layout holds ${JSON.stringify(saved())}, not ${count} corners`,
    });
    return saved();
}

/** The canvas's pan and zoom, and its place in the panel. Run inside the panel. */
async function view(): Promise<{ x: number; y: number; k: number }> {
    return browser.execute(() => {
        const canvas = document.querySelector(".canvas")!;
        const box = canvas.getBoundingClientRect();
        const holder = Array.from(canvas.children).find((c) => /scale\(/.test((c as HTMLElement).style.transform));
        const t = (holder as HTMLElement).style.transform;
        const [x, y] = /translate\(([-\d.e]+)px,\s*([-\d.e]+)px\)/.exec(t)!.slice(1).map(Number);
        return { x: box.left + x, y: box.top + y, k: Number(/scale\(([-\d.e]+)\)/.exec(t)![1]) };
    });
}

/** A point of the graph, in the panel. Run inside the panel. */
async function onScreen(p: Point): Promise<Point> {
    const v = await view();
    return { x: p.x * v.k + v.x, y: p.y * v.k + v.y };
}

/** How many rows of the overview canvas carry ink in the column at `p`, `reach` px up and down. Run inside the panel. */
async function inkRows(p: Point, reach: number): Promise<number> {
    return browser.execute(
        (at: Point, r: number) => {
            const canvas = document.querySelector<HTMLCanvasElement>("canvas.lod-canvas:not(.flow-canvas)")!;
            const box = canvas.getBoundingClientRect();
            const dpr = canvas.width / box.width;
            const x = Math.round((at.x - box.left) * dpr);
            const y = Math.round((at.y - box.top) * dpr);
            const half = Math.round(r * dpr);
            const data = canvas.getContext("2d")!.getImageData(x, y - half, 1, 2 * half + 1).data;
            let rows = 0;
            for (let i = 3; i < data.length; i += 4) if (data[i] > 30) rows++; // a muted line is drawn at 40%, over two pixels
            return rows / dpr;
        },
        p,
        reach,
    );
}

/** Whether the vertical stretch of the edge at graph x runs past `p`. Run inside the panel. */
const upright = async (p: Point): Promise<boolean> => {
    const at = await onScreen(p);
    for (let dx = -2; dx <= 2; dx++) if ((await inkRows({ x: at.x + dx, y: at.y }, 8)) > 14) return true;
    return false;
};

/** The height of an event's dots in the graph. Run inside the panel. */
async function bandOf(label: string): Promise<number> {
    const dot = (await eventCard(label))?.in;
    if (!dot) throw new Error(`${label} is not drawn`);
    const v = await view();
    return (dot.y - v.y) / v.k;
}

/** The two linked events on screen, large enough to be cards. Run inside the panel. */
async function zoomToPair(): Promise<void> {
    await press("Fit graph to view");
    for (let i = 0; i < 20 && (await percent()) < 70; i++) await press("Zoom in");
    await browser.waitUntil(async () => (await eventCard("Finale")) !== null && (await eventCard("Opening")) !== null, {
        timeout: 15_000,
        timeoutMsg: "The two linked events were not drawn",
    });
    await browser.pause(400);
}

async function drag(from: Point, to: Point): Promise<void> {
    await browser
        .action("pointer")
        .move(await pointerTarget(from))
        .pause(100)
        .down()
        .pause(100)
        .move({ ...(await pointerTarget(to)), duration: 250 })
        .pause(100)
        .up()
        .perform();
    await browser.pause(300);
}

const enterEdit = async (): Promise<void> => {
    await (await browser.$('button.rotary-pos[title="Edit"]')).click();
    await browser.pause(300);
};

async function open(): Promise<void> {
    await openStoryGraph("Corners_Campaign", "Empire");
    await inNewestWebview(async () => {
        await graphLoaded();
        await zoomToPair();
    });
}

describe("STY-21", () => {
    /** Halfway down the edge's vertical stretch, without a corner. */
    let middle: Point;
    let dots: { opening: number; finale: number };

    before(async () => {
        await serverReady();
        await open();
        dots = await inNewestWebview(async () => ({
            opening: await bandOf("Opening"),
            finale: await bandOf("Finale"),
        }));
        middle = { x: TURN_X, y: (dots.opening + dots.finale) / 2 };
    });

    it("mounts no edge and draws it on the canvas, between the two dots", async () => {
        await inNewestWebview(async () => {
            expect(await browser.execute(() => document.querySelectorAll('[data-testid="connection"]').length)).toBe(0);
            expect(await upright(middle)).toBe(true);
        });
    });

    it("draws the arrowhead at the edge's end, on cards and on plates", async () => {
        await inNewestWebview(async () => {
            const tip = { x: FINALE.x - RUN, y: dots.finale };
            const head = async (): Promise<number> => {
                const at = await onScreen(tip);
                const size = Math.max(12 * (await view()).k, 5);
                // Near its back the head is nearly its whole height; the line alone is under 3.
                return inkRows({ x: at.x - size * 0.6, y: at.y }, 10);
            };
            expect(await head()).toBeGreaterThan(4);

            for (let i = 0; i < 20 && (await percent()) > 24; i++) await press("Zoom out");
            expect(await percent()).toBeGreaterThanOrEqual(12);
            await browser.pause(600);
            expect(await head()).toBeGreaterThan(2.5);
            await zoomToPair();
        });
    });

    it("adds nothing on a double-click outside Edit mode", async () => {
        await inNewestWebview(async () => {
            await doubleClickAt(await onScreen(middle));
            await browser.pause(800);
            expect(saved()).toEqual([]);
            await zoomToPair();
        });
    });

    it("adds a corner where the edge is double-clicked in Edit mode, without zooming", async () => {
        await inNewestWebview(async () => {
            await enterEdit();
            const zoom = await percent();
            await doubleClickAt(await onScreen(middle));
            const [corner] = await savedCorners(1);
            expect(Math.abs(corner.x - middle.x)).toBeLessThanOrEqual(3);
            expect(Math.abs(corner.y - middle.y)).toBeLessThanOrEqual(3);
            expect(await percent()).toBe(zoom);
        });
    });

    it("moves the corner by dragging it, without panning, and the edge turns there", async () => {
        await inNewestWebview(async () => {
            const [corner] = saved();
            const before = await view();
            const to = { x: corner.x + 90, y: corner.y + 60 };
            await drag(await onScreen(corner), await onScreen(to));
            await browser.waitUntil(async () => saved()[0]?.x !== corner.x, {
                timeout: 10_000,
                timeoutMsg: "The corner stayed where it was",
            });
            const [moved] = saved();
            expect(saved().length).toBe(1);
            expect(Math.abs(moved.x - to.x)).toBeLessThanOrEqual(3);
            expect(Math.abs(moved.y - to.y)).toBeLessThanOrEqual(3);
            expect(await view()).toEqual(before);
            expect(await upright({ x: moved.x, y: (dots.opening + moved.y) / 2 })).toBe(true);
        });
    });

    it("keeps the corner when the graph opens again", async () => {
        const [corner] = saved();
        await closeAll();
        await open();
        await inNewestWebview(async () => {
            expect(saved()).toEqual([corner]);
            expect(await upright({ x: corner.x, y: (dots.opening + corner.y) / 2 })).toBe(true);
        });
    });

    it("removes a corner with Delete and one with a double-click, for good", async () => {
        await inNewestWebview(async () => {
            await enterEdit();
            const at = await onScreen(saved()[0]);
            await drag(at, at); // a press picks it
            await browser.keys("Delete");
            await savedCorners(0);
            expect(await upright(middle)).toBe(true);

            await doubleClickAt(await onScreen(middle));
            const [added] = await savedCorners(1);
            await doubleClickAt(await onScreen(added));
            await savedCorners(0);
        });
        await closeAll();
        await open();
        await inNewestWebview(async () => {
            expect(saved()).toEqual([]);
            expect(await upright(middle)).toBe(true);
        });
    });
});

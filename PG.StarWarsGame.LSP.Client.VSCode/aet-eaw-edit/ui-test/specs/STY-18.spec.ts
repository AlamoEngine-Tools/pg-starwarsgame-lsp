// STY-18: groups and the dotted grid (#223). The canvas shows a dotted grid behind the nodes, on until
// it is turned off with the toggle beside the lane toggles, and the choice comes back when the graph
// opens again. A thread or a chapter alone is a tinted region without a border, titled above it; with
// both on, the thread is the region and the chapter a dashed outline over it, titled at its foot.
// Before, the canvas had no grid, and every lane had a border and its title inside its top edge.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, graphLoaded, inNewestWebview, openStoryGraph } from "./storyGraph.js";

const FOOT = ".right-dock .dock-overview";

/**
 * What the canvas behind the nodes holds, read from its pixels: how many are drawn at all, the box
 * of the faint tint, and the rows where a strong pixel - a title or an outline - sits. Run inside the panel.
 */
interface Ground {
    drawn: number;
    tint: { top: number; bottom: number } | null;
    strongRows: number[];
    /** The strong pixels per row, so an outline's edge reads as a long run. */
    strongPerRow: Record<number, number>;
}

async function ground(): Promise<Ground> {
    await browser.pause(400);
    return browser.execute(() => {
        const canvas = document.querySelector<HTMLCanvasElement>(".swimlane-canvas")!;
        const { width, height } = canvas;
        const data = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
        let drawn = 0;
        const tintPerRow = new Array<number>(height).fill(0);
        const strongPerRow: Record<number, number> = {};
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const a = data[(y * width + x) * 4 + 3];
                if (a === 0) continue;
                drawn++;
                if (a >= 15 && a <= 45) tintPerRow[y]++;
                if (a > 150) strongPerRow[y] = (strongPerRow[y] ?? 0) + 1;
            }
        }
        // A row is inside the region when the tint fills a long run of it, not a text edge.
        const rows = tintPerRow.flatMap((n, y) => (n > 100 ? [y] : []));
        return {
            drawn,
            tint: rows.length ? { top: rows[0], bottom: rows[rows.length - 1] } : null,
            strongRows: Object.keys(strongPerRow).map(Number),
            strongPerRow,
        };
    });
}

async function pressed(title: string): Promise<boolean> {
    return browser.execute(
        (selector: string, name: string) =>
            document.querySelector(`${selector} button[title="${name}"]`)?.getAttribute("aria-pressed") === "true",
        FOOT,
        title,
    );
}

async function press(title: string): Promise<void> {
    await browser.execute(
        (selector: string, name: string) =>
            document.querySelector<HTMLButtonElement>(`${selector} button[title="${name}"]`)?.click(),
        FOOT,
        title,
    );
    await browser.pause(400);
}

/** Turns a toggle to `on`, whatever it was. */
async function set(title: string, on: boolean): Promise<void> {
    if ((await pressed(title)) !== on) await press(title);
    expect(await pressed(title)).toBe(on);
}

async function open(): Promise<void> {
    await openStoryGraph("Groups_Campaign", "Empire");
    await inNewestWebview(async () => {
        await graphLoaded();
    });
}

describe("STY-18", () => {
    before(async () => {
        await serverReady();
        await open();
    });

    it("shows the dotted grid by default and hides it with its toggle", async () => {
        await inNewestWebview(async () => {
            await set("Toggle thread lanes", false);
            await set("Toggle chapter lanes", false);
            expect(await pressed("Toggle dotted grid")).toBe(true);
            expect((await ground()).drawn).toBeGreaterThan(100);

            await press("Toggle dotted grid");
            expect(await pressed("Toggle dotted grid")).toBe(false);
            expect((await ground()).drawn).toBe(0);
        });
    });

    it("keeps the grid turned off when the graph opens again", async () => {
        await browser.pause(800); // the choice is saved by a notification
        await closeAll();
        await open();
        await inNewestWebview(async () => {
            await browser.waitUntil(async () => !(await pressed("Toggle dotted grid")), {
                timeout: 15_000,
                timeoutMsg: "The grid came back on",
            });
            expect((await ground()).drawn).toBe(0);
        });
    });

    it("draws a thread alone as a tinted region without a border, titled above it", async () => {
        await inNewestWebview(async () => {
            await set("Toggle thread lanes", true);
            const g = await ground();
            expect(g.tint).not.toBeNull();
            expect(g.strongRows.length).toBeGreaterThan(0);
            // Every strong pixel - the title - is above the region: no border, no title inside.
            expect(g.strongRows.every((y) => y < g.tint!.top)).toBe(true);
        });
    });

    it("draws a chapter alone the same way", async () => {
        await inNewestWebview(async () => {
            await set("Toggle thread lanes", false);
            await set("Toggle chapter lanes", true);
            const g = await ground();
            expect(g.tint).not.toBeNull();
            expect(g.strongRows.every((y) => y < g.tint!.top)).toBe(true);
        });
    });

    it("draws the chapter as a dashed outline over the thread's region with both on, titled at its foot", async () => {
        await inNewestWebview(async () => {
            await set("Toggle thread lanes", true);
            const g = await ground();
            expect(g.tint).not.toBeNull();
            const { top, bottom } = g.tint!;
            const near = (row: number) => g.strongRows.filter((y) => Math.abs(y - row) <= 3);
            // The outline: long runs of strong pixels along the region's top and bottom edges.
            expect(near(top).some((y) => g.strongPerRow[y] > 60)).toBe(true);
            expect(near(bottom).some((y) => g.strongPerRow[y] > 60)).toBe(true);
            // The thread's title above the region and the chapter's below it.
            expect(g.strongRows.some((y) => y < top - 4)).toBe(true);
            expect(g.strongRows.some((y) => y > bottom + 4)).toBe(true);
        });
    });

    after(async () => {
        await inNewestWebview(async () => {
            await set("Toggle thread lanes", false);
            await set("Toggle chapter lanes", false);
            await set("Toggle dotted grid", true);
        });
    });
});

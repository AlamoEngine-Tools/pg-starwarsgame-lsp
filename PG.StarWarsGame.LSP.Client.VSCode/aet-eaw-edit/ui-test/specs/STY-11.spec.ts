// STY-11: the story graph's dock foot holds view controls only (#222, reshaped for #223): the minimap,
// full width and centred, with two pills floating over it - what is drawn behind the nodes (the two
// lanes and the dotted grid) on its right edge, centred, and zoom out, the zoom in percent, zoom in,
// fit and arrange on its lower-right corner. The readout follows the canvas, however it was zoomed.
// Before, the tools stood in a two-column grid at the minimap's right with a zoom slider under both.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { graphLoaded, inNewestWebview, openStoryGraph } from "./storyGraph.js";

const FOOT = ".right-dock .dock-overview";

interface Box {
    left: number;
    right: number;
    top: number;
    bottom: number;
}

interface Foot {
    foot: Box;
    minimap: Box;
    lanes: { box: Box; tools: string[] } | null;
    zoom: { box: Box; tools: string[] } | null;
    readout: string;
    slider: boolean;
}

async function foot(): Promise<Foot | null> {
    return browser.execute((selector: string) => {
        const el = document.querySelector(selector);
        const minimap = el?.querySelector(".minimap");
        if (!el || !minimap) return null;
        const box = (e: Element): Box => {
            const r = e.getBoundingClientRect();
            return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const pill = (name: string) => {
            const p = el.querySelector(`.canvas-pill.${name}`);
            return p
                ? {
                      box: box(p),
                      tools: Array.from(p.querySelectorAll("button")).map((b) => b.getAttribute("title") ?? ""),
                  }
                : null;
        };
        // The foot's content box: inside its padding, where the minimap is laid out.
        const style = getComputedStyle(el);
        const outer = box(el);
        return {
            foot: {
                ...outer,
                left: outer.left + parseFloat(style.paddingLeft),
                right: outer.right - parseFloat(style.paddingRight),
            },
            minimap: box(minimap),
            lanes: pill("lanes"),
            zoom: pill("zoom"),
            readout: (el.querySelector(".canvas-pill.zoom .zoom-readout")?.textContent ?? "").trim(),
            slider: el.querySelector(".zoom-slider") !== null,
        };
    }, FOOT);
}

/** The zoom the readout says, in percent. */
async function percent(): Promise<number> {
    const text = (await foot())?.readout ?? "";
    const match = /^(\d+)%$/.exec(text);
    if (!match) throw new Error(`The readout says '${text}'`);
    return Number(match[1]);
}

async function press(title: string): Promise<void> {
    await browser.execute(
        (selector: string, name: string) =>
            document.querySelector<HTMLButtonElement>(`${selector} button[title="${name}"]`)?.click(),
        FOOT,
        title,
    );
    await browser.pause(600);
}

const inside = (inner: Box, outer: Box) =>
    inner.left >= outer.left - 0.5 &&
    inner.right <= outer.right + 0.5 &&
    inner.top >= outer.top - 0.5 &&
    inner.bottom <= outer.bottom + 0.5;

describe("STY-11", () => {
    before(async () => {
        await serverReady();
        await openStoryGraph("Sandbox_Alderaans_Demise_Rebel", "Rebel");
        await inNewestWebview(async () => {
            await graphLoaded();
            await browser.pause(1500);
        });
    });

    it("draws the minimap across the foot, centred, with no slider", async () => {
        await inNewestWebview(async () => {
            const at = (await foot())!;
            expect(Math.abs(at.minimap.left - at.foot.left)).toBeLessThanOrEqual(1);
            expect(Math.abs(at.foot.right - at.minimap.right)).toBeLessThanOrEqual(1);
            expect(at.slider).toBe(false);
        });
    });

    it("floats the lanes and the grid in a pill on the minimap's right edge, centred", async () => {
        await inNewestWebview(async () => {
            const { minimap, lanes } = (await foot())!;
            expect(lanes?.tools).toEqual(["Toggle thread lanes", "Toggle chapter lanes", "Toggle dotted grid"]);
            expect(inside(lanes!.box, minimap)).toBe(true);
            expect(minimap.right - lanes!.box.right).toBeLessThanOrEqual(8);
            const middle = (b: Box) => (b.top + b.bottom) / 2;
            expect(Math.abs(middle(lanes!.box) - middle(minimap))).toBeLessThanOrEqual(2);
        });
    });

    it("floats zoom, the readout, fit and arrange in a pill on the minimap's lower-right corner", async () => {
        await inNewestWebview(async () => {
            const { minimap, lanes, zoom, readout } = (await foot())!;
            expect(zoom?.tools).toEqual([
                "Zoom out",
                "Zoom in",
                "Fit graph to view",
                "Arrange - recompute the automatic layout",
            ]);
            expect(readout).toMatch(/^\d+%$/);
            expect(inside(zoom!.box, minimap)).toBe(true);
            expect(minimap.right - zoom!.box.right).toBeLessThanOrEqual(8);
            expect(minimap.bottom - zoom!.box.bottom).toBeLessThanOrEqual(10);
            expect(zoom!.box.top).toBeGreaterThan(lanes!.box.bottom);
        });
    });

    it("zooms in and out by a quarter from the pill, and the readout follows; fit brings it back", async () => {
        await inNewestWebview(async () => {
            const start = await percent();
            await press("Zoom in");
            expect(Math.abs((await percent()) - start * 1.25)).toBeLessThanOrEqual(1);
            await press("Zoom out");
            expect(Math.abs((await percent()) - start)).toBeLessThanOrEqual(1);
            await press("Zoom in");
            await press("Zoom in");
            await press("Fit graph to view");
            expect(Math.abs((await percent()) - start)).toBeLessThanOrEqual(1);
        });
    });
});

// STY-20: the far view (#223). Between zoom 0.12 and 0.32 an event is a plate - its band in the
// trigger's colour with the name, its reward strip, its dots; below 0.12 a block in the trigger's
// colour with a line in the reward's colour, and in the lifecycle colour while simulating. The
// minimap draws the same blocks and the thread regions. Before, every unmounted event was a rectangle
// tinted in its lifecycle colour, and the minimap drew grey boxes.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { graphLoaded, inNewestWebview, openStoryGraph } from "./storyGraph.js";

const FOOT = ".right-dock .dock-overview";

async function percent(): Promise<number> {
    const text: string = await browser.execute(
        (s: string) => (document.querySelector(`${s} .zoom-readout`)?.textContent ?? "").trim(),
        FOOT,
    );
    const match = /^(\d+)%$/.exec(text);
    if (!match) throw new Error(`The readout says '${text}'`);
    return Number(match[1]);
}

async function press(title: string): Promise<void> {
    await browser.execute(
        (s: string, n: string) => document.querySelector<HTMLButtonElement>(`${s} button[title="${n}"]`)?.click(),
        FOOT,
        title,
    );
    await browser.pause(300);
}

/** Zooms out from where the view is until the readout is at most `most` percent. */
async function zoomOutTo(most: number): Promise<void> {
    for (let i = 0; i < 30 && (await percent()) > most; i++) await press("Zoom out");
    expect(await percent()).toBeLessThanOrEqual(most);
    await browser.pause(800);
}

/**
 * How many pixels of the overview canvas are each named colour, given as a token and how much of it
 * is washed into the panel colour (1 is the token itself). The colours are resolved and composited
 * by a canvas of the page's own, so they match what the overview draws pixel for pixel.
 */
async function counts(colours: Record<string, [string, number]>): Promise<Record<string, number>> {
    return browser.execute((wanted: Record<string, [string, number]>) => {
        const host = document.querySelector(".canvas")!;
        const probe = document.createElement("canvas").getContext("2d")!;
        const rgb = (token: string, share: number): number[] => {
            const style = getComputedStyle(host);
            probe.globalAlpha = 1;
            probe.fillStyle = style.getPropertyValue("--colour-panel").trim();
            probe.fillRect(0, 0, 1, 1);
            probe.globalAlpha = share;
            probe.fillStyle = style.getPropertyValue(token).trim();
            probe.fillRect(0, 0, 1, 1);
            return Array.from(probe.getImageData(0, 0, 1, 1).data.slice(0, 3));
        };
        const targets = Object.entries(wanted).map(([name, [token, share]]) => ({ name, c: rgb(token, share) }));
        const canvas = document.querySelector<HTMLCanvasElement>("canvas.lod-canvas:not(.flow-canvas)")!;
        const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
        const found: Record<string, number> = Object.fromEntries(targets.map((t) => [t.name, 0]));
        for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] < 250) continue;
            for (const t of targets) {
                if (
                    Math.abs(data[i] - t.c[0]) <= 2 &&
                    Math.abs(data[i + 1] - t.c[1]) <= 2 &&
                    Math.abs(data[i + 2] - t.c[2]) <= 2
                ) {
                    found[t.name]++;
                }
            }
        }
        return found;
    }, colours);
}

/** The fills of the minimap's blocks, lines and regions, as the tokens they name. */
async function minimap(): Promise<{ nodes: string[]; lines: string[]; regions: number }> {
    return browser.execute(() => {
        const fills = (selector: string) =>
            Array.from(document.querySelectorAll<SVGElement>(selector)).map((r) => r.style.fill);
        return {
            nodes: fills(".minimap rect.mm-node"),
            lines: fills(".minimap rect.mm-line"),
            regions: document.querySelectorAll(".minimap rect.mm-region").length,
        };
    });
}

const ORANGE = "--colour-data-orange";
const YELLOW = "--colour-data-yellow";
const PURPLE = "--colour-data-purple";

describe("STY-20", () => {
    before(async () => {
        await serverReady();
        await openStoryGraph("Far_Campaign", "Empire");
        await inNewestWebview(async () => {
            await graphLoaded();
            await press("Fit graph to view");
        });
    });

    it("draws an event as a plate between 12% and 32%: the band washed in the trigger's colour, the reward strip in the reward's", async () => {
        await inNewestWebview(async () => {
            await zoomOutTo(31);
            expect(await percent()).toBeGreaterThanOrEqual(12);
            const found = await counts({
                flagBand: [ORANGE, 0.36],
                timerBand: [YELLOW, 0.36],
                speechStrip: [PURPLE, 0.2],
            });
            expect(found.flagBand).toBeGreaterThan(50);
            expect(found.timerBand).toBeGreaterThan(50);
            expect(found.speechStrip).toBeGreaterThan(20);
        });
    });

    it("draws an event as a block below 12%: the trigger's colour, the reward's as a line", async () => {
        await inNewestWebview(async () => {
            await zoomOutTo(11);
            const found = await counts({ flag: [ORANGE, 1], timer: [YELLOW, 1], speech: [PURPLE, 1] });
            expect(found.flag).toBeGreaterThan(20);
            expect(found.timer).toBeGreaterThan(20);
            expect(found.speech).toBeGreaterThan(3);
        });
    });

    it("draws the minimap as the blocks, and the thread regions with the lanes on", async () => {
        await inNewestWebview(async () => {
            const view = await minimap();
            expect(view.nodes.sort()).toEqual([`var(${ORANGE})`, `var(${YELLOW})`]);
            expect(view.lines).toEqual([`var(${PURPLE})`]);
            expect(view.regions).toBe(0);

            await press("Toggle thread lanes");
            expect((await minimap()).regions).toBe(1);
            await press("Toggle thread lanes");
        });
    });

    it("fills the blocks with the lifecycle colour while simulating", async () => {
        await inNewestWebview(async () => {
            await (await browser.$('button.rotary-pos[title="Simulation"]')).click();
            await browser.pause(1_500);
            await zoomOutTo(11);
            const found = await counts({ flag: [ORANGE, 1], timer: [YELLOW, 1] });
            expect(found.flag).toBe(0);
            expect(found.timer).toBe(0);
            const view = await minimap();
            expect(view.nodes.some((f) => f === `var(${ORANGE})` || f === `var(${YELLOW})`)).toBe(false);
        });
    });
});

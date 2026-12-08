// STY-19: the story graph is sharp at every zoom (#223). Zoomed in to edit a field, a card's text is
// drawn at that zoom, as crisp as at 100%. Before, the cards were drawn once and the picture was
// stretched, so the text blurred the further in the canvas was zoomed.
import { browser, expect } from "@wdio/globals";
import { decode } from "fast-png";
import { serverReady } from "../protocol.js";
import { graphLoaded, inNewestWebview, openStoryGraph } from "./storyGraph.js";

const FOOT = ".right-dock .dock-overview";

async function percent(): Promise<number> {
    const text: string = await browser.execute(
        (selector: string) =>
            (document.querySelector(`${selector} .zoom-readout`)?.textContent ?? "").trim(),
        FOOT,
    );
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
    await browser.pause(300);
}

/** Zooms by the canvas tools until the readout says `target`, then lets the view settle. */
async function zoomTo(target: number): Promise<void> {
    for (let i = 0; i < 20 && (await percent()) > target; i++) await press("Zoom out");
    for (let i = 0; i < 20 && (await percent()) < target; i++) await press("Zoom in");
    expect(await percent()).toBe(target);
    await browser.pause(1_000);
}

/**
 * How hard the edges of the card's title are on screen: the mean of the largest brightness steps
 * between two neighbouring pixels, over the title cut out of a window screenshot. Crisp text steps
 * from ink to ground in one pixel; a stretched picture of it takes two or more, and its steps
 * shrink. The share of steps taken is 5% at 100% and shrinks with the zoom, since the edges grow
 * with the text's size and its area with the square of it - so both zooms count the same edges.
 * An element screenshot inside a webview returns the whole window, so the cut is made here: the
 * title's box in the panel, moved by the panel's frame in the window.
 */
async function sharpness(zoom: number): Promise<number> {
    const box = await inNewestWebview(() =>
        browser.execute(() => {
            const r = document.querySelector('[data-testid="node"] .band .title')!.getBoundingClientRect();
            return { x: r.left, y: r.top, w: r.width, h: r.height };
        }),
    );
    const frame = await browser.execute(() => {
        const r = Array.from(document.querySelectorAll("iframe.webview"))
            .map((f) => f.getBoundingClientRect())
            .find((f) => f.width > 0 && f.height > 0)!;
        return { x: r.left, y: r.top, dpr: window.devicePixelRatio };
    });
    const shot = decode(Buffer.from(await browser.takeScreenshot(), "base64"));
    const left = Math.round((frame.x + box.x) * frame.dpr);
    const top = Math.round((frame.y + box.y) * frame.dpr);
    const width = Math.round(box.w * frame.dpr);
    const height = Math.round(box.h * frame.dpr);
    const channels = shot.channels;
    const lum = (x: number, y: number) => {
        const i = ((top + y) * shot.width + left + x) * channels;
        return 0.299 * shot.data[i] + 0.587 * shot.data[i + 1] + 0.114 * shot.data[i + 2];
    };
    const steps: number[] = [];
    for (let y = 0; y < height; y++) {
        for (let x = 1; x < width; x++) steps.push(Math.abs(lum(x, y) - lum(x - 1, y)));
    }
    steps.sort((a, b) => b - a);
    const edges = steps.slice(0, Math.max(1, Math.floor((steps.length * 0.05 * 100) / zoom)));
    return edges.reduce((a, b) => a + b, 0) / edges.length;
}

describe("STY-19", () => {
    before(async () => {
        await serverReady();
        await openStoryGraph("Sharp_Campaign", "Empire");
        await inNewestWebview(async () => {
            await graphLoaded();
        });
    });

    it("draws a card's text as crisp at 200% as at 100%", async () => {
        await inNewestWebview(() => zoomTo(100));
        const atHundred = await sharpness(100);
        await inNewestWebview(() => zoomTo(200));
        const atTwoHundred = await sharpness(200);
        // Measured 66 and 30 with the layer kept promoted, 70 and 66 with it dropped when still.
        expect(atTwoHundred).toBeGreaterThanOrEqual(atHundred * 0.85);
    });
});

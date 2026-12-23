// PRV-106: the dock header with the dial opens as it was left, folded or open. Before, folding it was kept
// and opening it again was not, so a header folded once opened folded in every preview from then on.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { model, openInPreview, press } from "./preview.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";

const FOLD = 'button.header-fold[title="Fold the dock header away"]';
const OPEN = 'button.header-fold[title="Open the dock header"]';

/** Whether the header is folded. Run inside the preview. */
async function folded(): Promise<boolean> {
    return browser.execute(() => document.querySelector(".dock-header.with-dial.folded") !== null);
}

/** Opens the preview in a panel of its own and says whether its header opens folded. */
async function opensFolded(): Promise<boolean> {
    await openInPreview(model("Ev_slave1.alo"));
    return inNewestWebview(async () => {
        await (await browser.$(".dock-header.with-dial")).waitForDisplayed({ timeout: 120_000 });
        const now = await folded();
        // The dial is drawn with the model, so an open header shows it a moment later.
        if (!now) {
            await (await browser.$(".dock-header.with-dial .rotary")).waitForDisplayed({ timeout: 120_000 });
        }
        return now;
    });
}

/** Presses the header's chevron, then closes the preview once the host has the new state. */
async function pressAndClose(chevron: string, after: boolean): Promise<void> {
    await inNewestWebview(async () => {
        await press(chevron);
        await browser.waitUntil(async () => (await folded()) === after, {
            timeout: 10_000,
            timeoutMsg: `The header is not ${after ? "folded" : "open"}`,
        });
    });
    await browser.pause(1_000);
    await closeAll();
}

describe("PRV-106", () => {
    before(async () => {
        await serverReady();
    });

    it("opens the header with its dial before it was ever folded", async () => {
        expect(await opensFolded()).toBe(false);
    });

    it("opens folded after it was folded", async () => {
        await pressAndClose(FOLD, true);
        expect(await opensFolded()).toBe(true);
    });

    it("opens with its dial after it was opened again", async () => {
        await pressAndClose(OPEN, false);
        expect(await opensFolded()).toBe(false);
    });
});

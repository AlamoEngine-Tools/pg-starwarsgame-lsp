// PRV-98: a dock width outlives a restart. Part one drags the preview's dock and waits for the width to reach
// the user document; part two (PRV-98.2) opens the first panel of a new window and reads the width back.
import { browser } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { model, openInPreview } from "./preview.js";
import { inNewestWebview } from "./storyGraph.js";

/** The width this part leaves the dock at; PRV-98.2 expects the same number back. */
const DRAGGED_WIDTH = 380;

describe("PRV-98", () => {
    before(async () => {
        await serverReady();
    });

    it("stores a dragged dock width", async () => {
        await openInPreview(model("Ev_slave1.alo"));
        await inNewestWebview(async () => {
            const dock = await browser.$(".right-dock");
            await dock.waitForDisplayed({ timeout: 120_000 });
            const handle = await browser.$(".right-dock .resize-handle-w");
            const start = Math.round((await dock.getSize()).width);
            await handle.dragAndDrop({ x: start - DRAGGED_WIDTH, y: 0 });
            await browser.waitUntil(async () => Math.round((await dock.getSize()).width) === DRAGGED_WIDTH, {
                timeout: 10_000,
                timeoutMsg: "the dock did not take the dragged width",
            });
        });
        // The width travels host -> server -> user document; give it time to be written before the window
        // closes.
        await browser.pause(2_000);
    });
});

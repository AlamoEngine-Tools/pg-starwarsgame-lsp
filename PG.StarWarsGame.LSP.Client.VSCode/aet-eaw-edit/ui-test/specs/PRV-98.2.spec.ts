// PRV-98, second part: the first panel of a new window opens at the dock width part one stored, even when it
// opens before the server has answered - the panel waits for the user document rather than showing defaults.
import { browser, expect } from "@wdio/globals";
import { model, openInPreview } from "./preview.js";
import { inNewestWebview } from "./storyGraph.js";

/** The width PRV-98 left the dock at. Not imported: importing a spec file runs its tests too. */
const DRAGGED_WIDTH = 380;

describe("PRV-98", () => {
    it("opens the first panel after a restart at the stored dock width", async () => {
        // No serverReady first: the panel is to open while the server is still starting.
        await openInPreview(model("Ev_slave1.alo"));
        await inNewestWebview(async () => {
            const dock = await browser.$(".right-dock");
            await dock.waitForDisplayed({ timeout: 120_000 });
            expect(Math.round((await dock.getSize()).width)).toBe(DRAGGED_WIDTH);
        });
    });
});

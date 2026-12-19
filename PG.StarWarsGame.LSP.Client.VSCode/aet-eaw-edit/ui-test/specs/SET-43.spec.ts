// SET-43: the grid's Columns flyout closes when the table scrolls under it. It is pinned to the window, so
// left open it stood still while the rows moved away from it. Runs on the vanilla FoC workspace, whose text
// file is long enough to scroll - once the rows it shares with the game are shown, since all of them are.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { footer, columns as gridColumns, GRID_ROWS, inherited, openTextPage, toggleInherited } from "./locGrid.js";

const TEXT = "mastertextfile_english.dat";

describe("SET-43", () => {
    before(async () => {
        await serverReady();
    });

    it("closes the Columns flyout when the table scrolls", async () => {
        await openTextPage(TEXT);
        await inNewestWebview(async () => {
            await browser.waitUntil(async () => (await gridColumns()).length > 1, {
                timeout: 60_000,
                timeoutMsg: `No grid for ${TEXT}`,
            });
            if ((await inherited()).checked) {
                await toggleInherited();
            }
            await browser.waitUntil(
                async () => (await browser.execute((rows: string) => document.querySelectorAll(rows).length, GRID_ROWS)) > 20,
                { timeout: 60_000, timeoutMsg: `Too few rows to scroll - ${await footer()}` },
            );
            await browser.execute(() =>
                document.querySelector<HTMLButtonElement>('button[title="Choose which language columns to show"]')?.click(),
            );
            const flyout = await browser.$('.column-flyout[role="menu"]');
            await flyout.waitForExist({ timeout: 5_000, timeoutMsg: "The Columns flyout did not open" });

            // Whatever scrolls the rows: the nearest ancestor of a row that can scroll down.
            const scrolled: { scroller: string; top: number } = await browser.execute((rows: string) => {
                let at = document.querySelector(rows)?.parentElement ?? null;
                while (at !== null && !(at.scrollHeight > at.clientHeight && /auto|scroll/.test(getComputedStyle(at).overflowY))) {
                    at = at.parentElement;
                }
                if (at === null) {
                    return { scroller: "", top: 0 };
                }
                at.scrollTop += 600;
                return { scroller: at.className, top: at.scrollTop };
            }, GRID_ROWS);
            expect(scrolled.top).toBeGreaterThan(0);

            await flyout.waitForExist({
                timeout: 5_000,
                reverse: true,
                timeoutMsg: `The Columns flyout stayed open while the rows scrolled in '${scrolled.scroller}'`,
            });
        });
    });
});

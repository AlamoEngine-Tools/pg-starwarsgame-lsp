// PRV-91: a changed search, sort or pill keeps the rows a list has loaded. Load more took the list to 400 rows; the
// next search asked for 200 again and the rows loaded by hand were gone (#379). So they are once a search that held
// fewer is cleared: a list remembers the most rows it had.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { foot, openOutline, pickInPill, railClick, resetSearch, rows, setMaxRows, tableReady, typePattern } from "./modBrowser.js";

const STEP = 200;

/** The foot's count line, as numbers: the rows loaded and the rows the search holds. */
async function counted(): Promise<{ loaded: number; total: number }> {
    const match = /Showing ([\d,]+) of ([\d,]+)/.exec((await foot()).text);
    expect(match).not.toBeNull();
    const n = (s: string): number => Number(s.replace(/,/g, ""));
    return { loaded: n(match![1]), total: n(match![2]) };
}

/** Waits for a changed search to settle, then expects as many rows loaded as before, or all the search holds. */
async function keeps(loaded: number, what: string): Promise<void> {
    await browser.pause(1_500);
    let last = { loaded: 0, total: 0 };
    await browser
        .waitUntil(
            async () => {
                last = await counted();
                return last.loaded === Math.min(loaded, last.total) && (await rows()).length === last.loaded;
            },
            { timeout: 30_000 },
        )
        .catch(() => undefined);
    expect({ after: what, ...last }).toEqual({ after: what, loaded: Math.min(loaded, last.total), total: last.total });
}

describe("PRV-91", () => {
    before(async () => {
        await serverReady();
        await setMaxRows(STEP);
    });

    after(async () => {
        await setMaxRows("default");
    });

    it("keeps the rows loaded by Load more when the search, the sort or a pill changes", async () => {
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await tableReady();
            await railClick("Game Objects");
            await tableReady();
            await browser.waitUntil(async () => (await counted()).loaded === STEP, { timeout: 60_000 });

            await (await browser.$("button=Load more")).click();
            await browser.waitUntil(async () => (await rows()).length === 2 * STEP, { timeout: 30_000 });
            const loaded = 2 * STEP;

            // The sort: the server's, by name.
            await (await browser.$("//th[.//span[contains(@class,'th-label') and normalize-space()='Name']]")).click();
            await keeps(loaded, "sort");

            // A pattern most names hold.
            await typePattern("_");
            expect((await counted()).total).toBeGreaterThan(loaded);
            await keeps(loaded, "pattern");

            // A pattern few names hold, then none: the rows it left out are loaded again.
            await typePattern("Nebulon");
            await browser.waitUntil(async () => (await counted()).total < STEP, { timeout: 30_000 });
            await resetSearch();
            await browser.waitUntil(async () => (await counted()).total > loaded, {
                timeout: 30_000,
                timeoutMsg: "The search was not cleared",
            });
            await keeps(loaded, "pattern cleared");

            // An origin, the one of the first row.
            const origin = (await rows())[0].byColumn.Origin;
            await pickInPill("Origin", [origin]);
            await keeps(loaded, "origin");
        });
    });
});

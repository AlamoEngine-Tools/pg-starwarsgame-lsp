// SET-41: a language of the Localisation outline opens its file with that language's column alone, and
// another language of the same file re-aims the grid that is open instead of opening a second (#386).
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { columnChoices, columns, filterRows, openTextPageUnder, rowTexts } from "./locGrid.js";

const SET = "mastertextfile.properties";

/** Waits for the grid's columns to be the ones named, and says which it found when they are not. */
async function columnsBecome(wanted: string[]): Promise<void> {
    let found: string[] = [];
    await browser.waitUntil(
        async () => {
            found = await columns();
            return JSON.stringify(found) === JSON.stringify(wanted);
        },
        { timeout: 20_000, timeoutMsg: `The grid's columns are not ${wanted.join(", ")}` },
    ).catch(() => undefined);
    expect(found).toEqual(wanted);
}

describe("SET-41", () => {
    before(async () => {
        await serverReady();
    });

    it("shows the language's column alone for a file opened beneath a language", async () => {
        await openTextPageUnder("ENGLISH", SET);
        await inNewestWebview(async () => {
            await columnsBecome(["Key", "ENGLISH"]);
            // Hidden, not gone: the column menu still offers the other language of the set.
            expect((await columnChoices()).some((c) => c.includes("GERMAN"))).toBe(true);
        });
    });

    it("re-aims the open grid at another language of the file, and keeps the grid as it was left", async () => {
        await inNewestWebview(async () => {
            await filterRows("ALPHA");
            await browser.waitUntil(async () => (await rowTexts()).length === 1, {
                timeout: 15_000,
                timeoutMsg: "The search did not narrow the grid to one row",
            });
            await browser.execute(() => document.querySelector(".grid-frame")?.setAttribute("data-set-41", "kept"));
        });
        // In the rail that is in front: the page stays open while another of its languages is picked.
        await openTextPageUnder("GERMAN", SET, undefined, true);
        await inNewestWebview(async () => {
            await columnsBecome(["Key", "GERMAN"]);
            // The same grid, not a new one: it is the frame that was marked, and the search typed into
            // it still narrows it.
            expect(
                await browser.execute(() => document.querySelector(".grid-frame")?.getAttribute("data-set-41") ?? null),
            ).toBe("kept");
            expect(await rowTexts()).toHaveLength(1);
        });
    });
});

// SET-42: the Text list of the Localisation outline opens the project's text file itself, with every
// language, also while the file is open on one language (#386).
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { columns, openTextFile, openTextPageUnder } from "./locGrid.js";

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

describe("SET-42", () => {
    before(async () => {
        await serverReady();
    });

    it("opens the text file with every language from the Text list", async () => {
        await openTextFile(SET);
        await inNewestWebview(async () => {
            await columnsBecome(["Key", "ENGLISH", "GERMAN"]);
        });
    });

    it("shows every language again for a file that is open on one", async () => {
        await openTextPageUnder("GERMAN", SET);
        await inNewestWebview(async () => {
            await columnsBecome(["Key", "GERMAN"]);
        });
        await openTextFile(SET);
        await inNewestWebview(async () => {
            await columnsBecome(["Key", "ENGLISH", "GERMAN"]);
        });
    });
});

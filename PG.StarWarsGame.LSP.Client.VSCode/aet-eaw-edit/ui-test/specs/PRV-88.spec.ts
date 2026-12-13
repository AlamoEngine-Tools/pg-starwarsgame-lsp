// PRV-88: language siblings are one entry (#384) - a project whose format holds one language per file lists
// the set once beneath each of its languages (#386), named for the file without its language, and opens it
// as one grid with a column per language. Runs on the two-language properties project the grid's set spec (SET-36) uses.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { columns as gridColumns, openTextPage, rowTexts } from "./locGrid.js";
import { openOutline, rail, railChildren, railExpand } from "./modBrowser.js";

const SET = "mastertextfile.properties";

describe("PRV-88", () => {
    before(async () => {
        await serverReady();
    });

    it("lists the set once and opens it as one grid of its two languages", async () => {
        await openOutline("Localisation");
        await inNewestWebview(async () => {
            await browser.waitUntil(async () => (await rail()).some((n) => n.depth === 0), {
                timeout: 60_000,
                timeoutMsg: "The rail lists nothing",
            });
            // One entry for the two files beneath each language, and none for either file alone.
            await railExpand("Text", 0);
            expect((await railChildren("Text")).map((n) => n.label)).toEqual(["ENGLISH", "GERMAN"]);
            for (const language of ["ENGLISH", "GERMAN"]) {
                await railExpand(language, 1);
                expect((await railChildren(language)).map((n) => n.label)).toEqual([SET]);
            }
        });

        await openTextPage(SET);
        await inNewestWebview(async () => {
            expect(await gridColumns()).toEqual(["Key", "ENGLISH", "GERMAN"]);
            expect((await rowTexts()).map((r) => r.split(" | ")[0])).toEqual(["TEXT_SET_ALPHA", "TEXT_SET_BETA"]);
        });
    });
});

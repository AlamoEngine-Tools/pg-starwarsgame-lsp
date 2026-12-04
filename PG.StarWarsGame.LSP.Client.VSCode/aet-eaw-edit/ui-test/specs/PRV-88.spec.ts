// PRV-88: language siblings are one Localisation list (#384) - a project whose format holds one language
// per file lists the set once, named for the file without its language, and opens it as one grid with a
// column per language. Runs on the two-language properties project the grid's set spec (SET-36) uses.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { columns as gridColumns, rowTexts } from "./locGrid.js";
import { openOutline, rail } from "./modBrowser.js";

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
            // One list for the two files, and none for either language alone.
            expect((await rail()).filter((n) => n.depth === 0).map((n) => n.label)).toEqual(["mastertextfile.properties"]);

            expect(await gridColumns()).toEqual(["Key", "ENGLISH", "GERMAN"]);
            expect((await rowTexts()).map((r) => r.split(" | ")[0])).toEqual(["TEXT_SET_ALPHA", "TEXT_SET_BETA"]);
        });
    });
});

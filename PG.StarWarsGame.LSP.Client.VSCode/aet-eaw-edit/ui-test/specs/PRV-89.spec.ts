// PRV-89: the grid is the Localisation page (#384) - a localisation file opens as the grid inside the Mod
// Browser's own tab, an edit staged there is saved into the file, and picking another outline lets the grid
// go and shows that outline's table. Runs on the two-language properties project of SET-36, and puts its
// files back as it found them.
import fs from "node:fs";
import { browser, expect } from "@wdio/globals";
import { serverReady, tabLabels } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { columns as gridColumns, editCell, GRID, openTextPage, rowTexts, save, saveTitle } from "./locGrid.js";
import { BROWSER_TAB, openOutline, tableReady } from "./modBrowser.js";

const english = "C:\\temp\\aet-test-SET-set\\Data\\Text\\MasterTextFile_ENGLISH.properties";
const german = "C:\\temp\\aet-test-SET-set\\Data\\Text\\MasterTextFile_GERMAN.properties";
const SET = "mastertextfile.properties";
const nothingStaged = "Save - nothing is staged";

const gridShown = async (): Promise<boolean> => browser.execute((grid: string) => document.querySelector(grid) !== null, GRID);

describe("PRV-89", () => {
    let originals: string[] = [];

    before(async () => {
        originals = [fs.readFileSync(english, "utf8"), fs.readFileSync(german, "utf8")];
        await serverReady();
    });

    after(() => {
        fs.writeFileSync(english, originals[0]);
        fs.writeFileSync(german, originals[1]);
    });

    it("shows the grid in the browser's own tab and saves an edit into the file", async () => {
        await openTextPage(SET);
        // The grid is a page of the browser, not an editor tab of its own.
        await browser.waitUntil(async () => (await tabLabels()).some((label) => BROWSER_TAB.test(label)), { timeout: 60_000 });
        expect((await tabLabels()).some((label) => label.startsWith("Loc:"))).toBe(false);

        await inNewestWebview(async () => {
            expect(await gridColumns()).toEqual(["Key", "ENGLISH", "GERMAN"]);
            await editCell("TEXT_SET_BETA", "Beta Two", 1);
            await browser.waitUntil(async () => (await saveTitle()) !== nothingStaged, {
                timeout: 15_000,
                timeoutMsg: "The edit was not staged",
            });
            await save();
            await browser.waitUntil(async () => (await saveTitle()) === nothingStaged, {
                timeout: 30_000,
                timeoutMsg: "The save left the edit staged",
            });
        });

        await browser.waitUntil(async () => fs.readFileSync(english, "utf8") !== originals[0], {
            timeout: 30_000,
            timeoutMsg: "The save did not reach the file",
        });
        expect(fs.readFileSync(english, "utf8")).toBe(originals[0].replace("TEXT_SET_BETA=Beta", "TEXT_SET_BETA=Beta Two"));
        expect(fs.readFileSync(german, "utf8")).toBe(originals[1]);
    });

    it("lets the grid go for another outline's table, and shows it again with what was saved", async () => {
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await tableReady();
            expect(await gridShown()).toBe(false);
        });

        await openTextPage(SET);
        await inNewestWebview(async () => {
            await browser.waitUntil(gridShown, { timeout: 60_000, timeoutMsg: "The grid did not come back" });
            await browser.waitUntil(async () => (await rowTexts()).some((r) => r.startsWith("TEXT_SET_BETA | Beta Two")), {
                timeout: 30_000,
                timeoutMsg: "The grid does not show the saved text",
            });
        });
    });
});

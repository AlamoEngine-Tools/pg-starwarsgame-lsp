// PRJ-15: a localisation file opened while one project ran - in that project's Mod Browser (#386) - keeps its
// project when a second starts, and saves to it.
// The setup leaves beta.pgproj renamed to beta.pgproj.off, so Alpha runs alone at first.
import fs from "node:fs";
import { browser, expect } from "@wdio/globals";
import { projectsReady, serverReady, tabLabels } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { editCell, openTextPage, save, saveTitle } from "./locGrid.js";

const root = "C:\\temp\\aet-test-PRJ-multi";
const alphaCsv = `${root}\\alpha\\Data\\Text\\MasterTextFile.csv`;
const locTab = async (): Promise<string | undefined> => (await tabLabels()).find((t) => t.startsWith("Mod Browser"));

describe("PRJ-15", () => {
    before(async () => {
        await serverReady();
    });

    it("keeps the tab's project when a second project starts", async () => {
        await openTextPage("MasterTextFile.csv", undefined, "Alpha");
        await browser.waitUntil(async () => (await locTab()) !== undefined, { timeout: 60_000 });
        // The browser's tab names its project with one project too, and the same one once a second runs.
        expect(await locTab()).toMatch(/ - Alpha$/);

        fs.renameSync(`${root}\\beta\\beta.pgproj.off`, `${root}\\beta\\beta.pgproj`);
        await projectsReady(2);
        await browser.pause(2_000);
        expect(await locTab()).toMatch(/ - Alpha$/);
        expect((await tabLabels()).filter((t) => t.startsWith("Mod Browser"))).toHaveLength(1);
    });

    it("saves to Alpha's file", async () => {
        const original = fs.readFileSync(alphaCsv, "utf8");
        try {
            await inNewestWebview(async () => {
                await editCell("TEXT_ALPHA_ONE", "Alpha changed");
                await save();
                await browser.waitUntil(async () => (await saveTitle()) === "Save - nothing is staged", {
                    timeout: 30_000,
                    timeoutMsg: "The save left the edit staged",
                });
            });
            expect(fs.readFileSync(alphaCsv, "utf8")).toContain("TEXT_ALPHA_ONE,Alpha changed");
        } finally {
            fs.writeFileSync(alphaCsv, original);
        }
    });
});

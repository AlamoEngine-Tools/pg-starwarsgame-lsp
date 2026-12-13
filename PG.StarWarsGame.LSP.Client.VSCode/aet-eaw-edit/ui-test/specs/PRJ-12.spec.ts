// PRJ-12: a dependency's localisation file is read-only - saving and exporting are refused and nothing is
// written.
import fs from "node:fs";
import { expect } from "@wdio/globals";
import { notification, projectsReady } from "../protocol.js";
import { rail } from "./modBrowser.js";
import { inNewestWebview, inShownWebview } from "./storyGraph.js";
import { confirmDialog, editCell, openTextPage, pressAction, save, saveTitle } from "./locGrid.js";

const shared = "C:\\temp\\aet-test-PRJ-multi\\shared\\Data\\Text";
const readOnly = (verb: string): RegExp =>
    new RegExp(
        `^EaWEdit: ${verb} - '[^']*shared[\\\\/]Data[\\\\/]Text[\\\\/]MasterTextFile\\.csv' belongs to Shared, which is read-only\\. ` +
            "Copy the file into the project's text directory to override it, then edit the copy\\.$",
        "i",
    );

describe("PRJ-12", () => {
    before(async () => {
        await projectsReady(2);
    });

    it("lists both projects' files under a language, the project's first", async () => {
        await openTextPage("MasterTextFile.csv", "Alpha", "Alpha");
        await inShownWebview(async () => {
            const files = (await rail()).filter((n) => n.depth === 2);
            expect(files.slice(0, 2).map((n) => [n.label, n.aside])).toEqual([
                ["MasterTextFile.csv", "Alpha"],
                ["MasterTextFile.csv", "Shared"],
            ]);
        });
    });

    it("refuses to save or export the shared file", async () => {
        await openTextPage("MasterTextFile.csv", "Alpha", "Shared");
        await inNewestWebview(async () => {
            await editCell("TEXT_SHARED_ONE", "Changed");
            expect(await saveTitle()).toMatch(/^Save - /);
            await save();
        });
        const refused = await notification((m) => readOnly("Could not save").test(m));
        expect(refused).toMatchObject({ type: "error", actions: ["Reload"] });

        await inNewestWebview(async () => {
            // The edit stays staged.
            expect(await saveTitle()).not.toBe("Save - nothing is staged");
            await pressAction("Export DAT");
            await confirmDialog("Export");
        });
        const exported = await notification((m) => readOnly("DAT export failed").test(m));
        expect(exported.type).toBe("error");

        expect(fs.readFileSync(`${shared}\\MasterTextFile.csv`, "utf8")).toContain("TEXT_SHARED_ONE,Shared one");
        expect(fs.readdirSync(shared).filter((f) => f.toLowerCase().endsWith(".dat"))).toEqual([]);
    });
});

// PRJ-13: a localisation file opens in its project's Mod Browser, one per project (#386), and the grid's
// own Export acts on its own project.
import fs from "node:fs";
import { browser, expect } from "@wdio/globals";
import { notification, pickQuickItem, projectsReady, tabLabels } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { columns, confirmDialog, openTextFile, pressAction } from "./locGrid.js";

const root = "C:\\temp\\aet-test-PRJ-multi";
const dats = (project: string): string[] =>
    fs.readdirSync(`${root}\\${project}\\Data\\Text`).filter((f) => f.toLowerCase().endsWith(".dat"));
const browserTabs = async (): Promise<string[]> => (await tabLabels()).filter((t) => t.startsWith("Mod Browser"));

describe("PRJ-13", () => {
    before(async () => {
        await projectsReady(2);
        await closeAll();
    });

    it("opens the shared file in each project's own Mod Browser", async () => {
        await openTextFile("Alpha", "Text files", "Shared", "MasterTextFile.csv");
        await browser.waitUntil(async () => (await browserTabs()).length === 1, { timeout: 60_000 });
        expect((await browserTabs())[0]).toMatch(/ - Alpha$/);
        await openTextFile("Beta", "Text files", "Shared", "MasterTextFile.csv");
        await browser.waitUntil(async () => (await browserTabs()).length === 2, {
            timeout: 60_000,
            timeoutMsg: "Beta's shared file revealed Alpha's browser instead of opening its own",
        });
        expect((await browserTabs())[1]).toMatch(/ - Beta$/);
        // Alpha's own file turns Alpha's browser to its page: no tab of its own.
        await openTextFile("Alpha", "Text files", "Alpha", "MasterTextFile.csv");
        await browser.pause(3_000);
        expect(await browserTabs()).toHaveLength(2);
        expect((await tabLabels()).filter((t) => t.startsWith("Loc: "))).toEqual([]);
    });

    it("exports Alpha's own file without asking for a project, whatever project is selected", async () => {
        const beta = dats("beta");
        // Beta's browser is let go, so Alpha's - turned to Alpha's own file - is the newest panel.
        await browser.executeWorkbench(async (vscode) => {
            const tab = vscode.window.tabGroups.all
                .flatMap((g: any) => g.tabs)
                .find((t: any) => /^Mod Browser - Beta$/.test(t.label));
            if (tab) await vscode.window.tabGroups.close(tab);
        });
        await browser.executeWorkbench((vscode) => {
            void vscode.commands.executeCommand("aet-eaw-edit.lsp.selectProject");
        });
        await pickQuickItem("Beta");
        await inNewestWebview(async () => {
            expect(await columns()).toContain("Key");
            await pressAction("Export DAT");
            await confirmDialog("Export");
        });
        await notification((m) => /^EaWEdit: Exported \d+ DAT files?\.$/.test(m));
        expect(dats("alpha").length).toBeGreaterThan(0);
        expect(dats("beta")).toEqual(beta);
        for (const file of dats("alpha")) fs.rmSync(`${root}\\alpha\\Data\\Text\\${file}`);
    });
});

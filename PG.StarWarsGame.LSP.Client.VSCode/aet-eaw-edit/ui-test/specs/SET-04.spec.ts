// SET-04: with no setting at all, everything but the experimental story simulator is on.
import path from "node:path";
import { browser, expect } from "@wdio/globals";
import { copyBugReport, eaw, hoverWhenReady, serverReady, viewItems } from "../protocol.js";
import { openOutline, rail, tableReady } from "./modBrowser.js";
import { inNewestWebview, SIMULATION_OFF, storyModes } from "./storyGraph.js";

describe("SET-04", () => {
    // With no setting, the baseline comes from the newest release; before the 0.5.0 baseline release
    // that is the default branch, which an EaW project refuses (SET-12 records which one was seen).
    // The schema comes from the newest release in the range this server reads, else from the default
    // branch; a schema it refuses - a newer major (Unsupported) or an older one (Retired) - leaves
    // nothing below a schema to answer from.
    before(async function () {
        await serverReady();
        const report = await copyBugReport();
        if (
            report.includes("- Project: BaselineRefused") ||
            report.includes("- Schema: Unsupported") ||
            report.includes("- Schema: Retired")
        )
            this.skip();
    });

    it("answers the Lua hover", async () => {
        const script = path.join(eaw, "Data", "Scripts", "Story", "Story_empire_acti_m02_land.lua");
        expect(await hoverWhenReady(script, 185, 18)).toContain("Find_First_Object");
    });

    it("hints the English text after a story dialog key", async () => {
        const dialog = path.join(eaw, "Data", "Scripts", "Story", "Dialog_e_focusdemo.txt");
        let hints: string[] = [];
        await browser.waitUntil(
            async () => {
                hints = await browser.executeWorkbench(async (vscode, file: string) => {
                    const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
                    await vscode.window.showTextDocument(document);
                    const found = await vscode.commands.executeCommand(
                        "vscode.executeInlayHintProvider",
                        document.uri,
                        new vscode.Range(8, 0, 9, 0),
                    );
                    return (found ?? []).map((h: any) =>
                        typeof h.label === "string" ? h.label : h.label.map((p: any) => p.value).join(""),
                    );
                }, dialog);
                return hints.length > 0;
            },
            { timeout: 60_000, interval: 2000, timeoutMsg: "No inlay hint on line 9" },
        );
        expect(hints.join(" ").trim().length).toBeGreaterThan(0);
    });

    it("fills the Mod Browser, its campaigns and its texts included", async () => {
        await openOutline("Story");
        await inNewestWebview(async () => {
            await tableReady();
            const sets = (await rail()).filter((n) => n.depth === 1).map((n) => n.label);
            expect(sets).toContain("Story_Campaign_Rebel");
            expect(sets).toContain("Story_Campaign_Empire");
        });
        await openOutline("Localisation");
        await inNewestWebview(async () => {
            await browser.waitUntil(async () => (await rail()).some((n) => n.label === "Text" && !n.inert), {
                timeout: 60_000,
                timeoutMsg: "The Localisation outline lists no text",
            });
        });
        expect(await viewItems("Mod Browser")).toEqual(expect.arrayContaining(["Game Data", "Assets", "Scripts", "Schema"]));
    });

    it("offers the story graph in View and Edit", async () => {
        expect(await storyModes("Full_Story_Campaign_Empire", "Empire")).toEqual(["View", "Edit", SIMULATION_OFF]);
    });

    it("reports the experimental simulator off", async () => {
        expect(await copyBugReport()).toContain("- Features off: storySimulator");
    });
});

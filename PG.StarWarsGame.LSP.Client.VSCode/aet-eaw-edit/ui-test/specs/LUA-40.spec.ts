// LUA-40 (#556): a script uses a library table it does not require. The finding offers the require as a
// quick fix, which adds it after the script's last require and ends the finding.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { applyQuickFix, diagnosticsWhen } from "./xmlEditor.js";

const script = "C:\\temp\\aet-test-lua40\\Data\\Scripts\\GameObject\\AetMissingRequire.lua";
const NOT_REQUIRED = "aetswg-006-0019";
const USE_LINE = 5;
const ADD = 'Add require("AetUtil/AetUtil")';

describe("LUA-40", () => {
    before(async () => {
        await serverReady();
    });

    it("adds the missing require", async () => {
        const all = await diagnosticsWhen(
            script,
            (found) => found.some((d) => d.code === NOT_REQUIRED),
            120_000,
            "The library table used without its require was never reported",
        );
        console.log("LUA-40 findings: " + JSON.stringify(all));
        expect(all.filter((d) => d.code === NOT_REQUIRED).map((d) => d.line)).toEqual([USE_LINE]);

        await applyQuickFix(script, USE_LINE, "AetUtil", ADD);

        const text: string = await browser.executeWorkbench(async (vscode, target: string) => {
            const document = await vscode.workspace.openTextDocument(vscode.Uri.file(target));
            return document.getText();
        }, script);
        expect(text.split(/\r?\n/).slice(0, 3)).toEqual(['require("AetBase")', 'require("AetUtil/AetUtil")', ""]);
    });

    it("ends the finding", async () => {
        await diagnosticsWhen(
            script,
            (found) => !found.some((d) => d.code === NOT_REQUIRED),
            30_000,
            "The added require did not end the finding",
        );
    });
});

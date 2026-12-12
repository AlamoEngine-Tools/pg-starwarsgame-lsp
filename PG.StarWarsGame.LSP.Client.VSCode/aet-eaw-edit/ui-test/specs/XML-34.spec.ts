// XML-34 (#185): Go to Definition on a model reference opens the model. A model tag and a model item of a
// tuple answer with the loose .alo the game opens for the name. A model the game ships and a model that is
// nowhere answer with nothing, and no error. The link opens in the preview, the editor an .alo has.
import { browser, expect } from "@wdio/globals";
import { type Finding, findings, openFile, serverReady } from "../protocol.js";
import { definition } from "./luaEditor.js";

const root = "C:\\temp\\aet-test-XML-goto";
const file = `${root}\\Data\\XML\\GotoUnits.xml`;
const model = `${root}\\Data\\Art\\Models\\Xml_goto.alo:1`.toLowerCase();

/** The definition targets at a 1-based line, as 'file:line' in lower case: a drive letter comes back in either. */
async function targets(line: number, text: string): Promise<string[]> {
    return (await definition(file, { line, text })).map((t) => t.toLowerCase());
}

/** The label of the active tab and the custom editor it shows; empty for none. */
async function activeEditor(): Promise<{ label: string; viewType: string }> {
    return browser.executeWorkbench((vscode) => {
        const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
        return { label: tab?.label ?? "", viewType: tab?.input?.viewType ?? "" };
    });
}

describe("XML-34", () => {
    before(async () => {
        await serverReady();
        await openFile(file);
    });

    it("answers a model tag with the loose model", async () => {
        let found: string[] = [];
        await browser.waitUntil(async () => (found = await targets(4, "Xml_goto")).length > 0, {
            timeout: 120_000,
            interval: 2_000,
            timeoutMsg: "Go to Definition on Space_Model_Name never answered",
        });
        expect(found).toEqual([model]);
    });

    it("answers a model item of a tuple, and nothing on its terrain", async () => {
        expect(await targets(14, "Xml_goto")).toEqual([model]);
        expect(await targets(14, "Temperate")).toEqual([]);
    });

    it("answers nothing for a model with no file to open", async () => {
        // The missing model's finding says the file checks have run. The shipped model carries none of
        // its codes, so the name is known - and still has no file to open.
        let onFile: Finding[] = [];
        await browser.waitUntil(async () => (onFile = await findings(file)).some((f) => f.line === 9), {
            timeout: 120_000,
            interval: 2_000,
            timeoutMsg: "The missing model never got a finding",
        });
        const missingCodes = onFile.filter((f) => f.line === 9).map((f) => f.code);
        expect(onFile.filter((f) => f.line === 6 && missingCodes.includes(f.code))).toEqual([]);
        expect(await targets(7, "RV_XWING")).toEqual([]);
        expect(await targets(10, "Xml_goto_gone")).toEqual([]);
    });

    it("opens the model in the preview on Go to Definition", async () => {
        await browser.executeWorkbench(async (vscode, target: string) => {
            const document = await vscode.workspace.openTextDocument(vscode.Uri.file(target));
            const editor = await vscode.window.showTextDocument(document, { preview: false });
            const at = new vscode.Position(3, document.lineAt(3).text.indexOf("Xml_goto") + 1);
            editor.selection = new vscode.Selection(at, at);
            await vscode.commands.executeCommand("editor.action.revealDefinition");
        }, file);
        await browser.waitUntil(async () => (await activeEditor()).label.toLowerCase() === "xml_goto.alo", {
            timeout: 60_000,
            timeoutMsg: "Go to Definition never opened the model",
        });
        expect((await activeEditor()).viewType).toBe("aet-eaw-edit.modelPreview");
    });
});

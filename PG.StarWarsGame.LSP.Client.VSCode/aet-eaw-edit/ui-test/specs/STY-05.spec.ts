// STY-05: a Campaign_Set is renamed from its node in the Mod Browser's campaign list - every member in the
// project rewritten in the set's value and in nothing else, written to disk, and one undo takes it back in all
// of them. A dependency's member is not the project's to write and stays in the set it names; a set of such
// members alone, and the campaigns of no set, show the entry disabled with the reason (#181, #386). One member
// is written by hand: a comment and a tag no schema knows both name the set, and both must stay.
import fs from "node:fs";
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { type MenuItem, openOutline, rail, railClick, railMenu, railMenuPick } from "./modBrowser.js";
import { inNewestWebview } from "./storyGraph.js";

const empire = "C:\\temp\\aet-test-STY-rename\\Data\\Xml\\Campaigns_Rename_Empire.xml";
const rebel = "C:\\temp\\aet-test-STY-rename\\Data\\Xml\\Campaigns_Rename_Rebel.xml";
// The set's value in its tag, padded or not: the hand-written member pads it as the shipped files do.
const setTag = /(<Campaign_Set>\s*)Rename_Set(\s*<\/Campaign_Set>)/;

const core = "C:\\temp\\aet-test-STY-rename-core\\Data\\Xml\\Campaigns_Rename_Core.xml";

/** The Campaign list's sets as the rail draws them: name and what each holds. */
async function sets(): Promise<{ label: string; holds: string }[]> {
    return inNewestWebview(async () =>
        (await rail()).filter((n) => n.depth === 1).map((n) => ({ label: n.label, holds: n.count })),
    );
}

/** A set's context menu. */
async function menuOf(set: string): Promise<MenuItem[]> {
    return inNewestWebview(() => railMenu(set, 1));
}

/** What the window holds for each member's file while it has it loaded. */
async function buffers(): Promise<{ open: boolean; dirty: boolean; text: string }[]> {
    return browser.executeWorkbench(
        (vscode, files: string[]) =>
            files.map((file) => {
                const document = vscode.workspace.textDocuments.find(
                    (d: { uri: { fsPath: string } }) => d.uri.fsPath.toLowerCase() === file.toLowerCase(),
                );
                return { open: document !== undefined, dirty: document?.isDirty ?? false, text: document?.getText() ?? "" };
            }),
        [empire, rebel],
    );
}

describe("STY-05", () => {
    let originals: string[] = [];
    let expected: string[] = [];

    before(async () => {
        originals = [fs.readFileSync(empire, "utf8"), fs.readFileSync(rebel, "utf8")];
        expected = originals.map((text) => text.replace(setTag, "$1Renamed_Set$2"));
        expect(expected[1]).toContain("<Campaign_Set> Renamed_Set </Campaign_Set>");
        await serverReady();
        await openOutline("Story");
        await inNewestWebview(() => railClick("Campaign"));
        await browser.waitUntil(async () => (await sets()).length > 0, {
            timeout: 120_000,
            timeoutMsg: "The Campaign list holds no set",
        });
    });

    it("shows the rename disabled, with the reason, where there is no set to rename", async () => {
        expect(await sets()).toEqual([
            { label: "Rename_Set", holds: "3 factions" },
            { label: "Ungrouped", holds: "1 campaign" },
        ]);
        expect(await menuOf("Ungrouped")).toEqual([
            { label: "Rename set...", disabled: true, side: "No Campaign_Set" },
        ]);
    });

    it("renames the set in every member of the project, each changed in the one value, and writes them", async () => {
        const foreign = fs.readFileSync(core, "utf8");
        expect(await menuOf("Rename_Set")).toEqual([{ label: "Rename set...", disabled: false, side: "" }]);
        await inNewestWebview(() => railMenuPick("Rename_Set", "Rename set...", 1));

        const input = await browser.$(".quick-input-widget .quick-input-box input");
        await input.waitForDisplayed({ timeout: 15_000 });
        // The box opens on the name the set has.
        expect(await input.getValue()).toBe("Rename_Set");
        await browser.keys(["Control", "a"]);
        await browser.keys("Renamed_Set".split(""));
        await browser.keys("Enter");

        await browser.waitUntil(async () => fs.readFileSync(rebel, "utf8") !== originals[1], {
            timeout: 30_000,
            timeoutMsg: "The rename did not reach the members' files",
        });
        // The comment and the note that name the set stay as written: only the value is the set.
        expect(fs.readFileSync(empire, "utf8")).toBe(expected[0]);
        expect(fs.readFileSync(rebel, "utf8")).toBe(expected[1]);
        // Written, not left behind as unsaved documents. Waited for: the file is on disk a moment
        // before its document stops counting as unsaved.
        await browser.waitUntil(async () => !(await buffers()).some((b) => b.dirty), {
            timeout: 15_000,
            timeoutMsg: "A member stayed unsaved after the rename",
        });
        await browser.waitUntil(async () => (await sets()).some((s) => s.label === "Renamed_Set"), {
            timeout: 30_000,
            timeoutMsg: "The Campaign list still has the old name alone",
        });
        // The dependency's member names the old set still, which now holds nothing of the project's.
        expect(fs.readFileSync(core, "utf8")).toBe(foreign);
        expect(await sets()).toEqual([
            { label: "Rename_Set", holds: "1 faction" },
            { label: "Renamed_Set", holds: "2 factions" },
            { label: "Ungrouped", holds: "1 campaign" },
        ]);
        expect(await menuOf("Rename_Set")).toEqual([
            { label: "Rename set...", disabled: true, side: "No campaign in this project" },
        ]);
    });

    it("takes the rename back in every member with one undo, which leaves them unsaved", async () => {
        await browser.executeWorkbench(async (vscode, file: string) => {
            await vscode.window.showTextDocument(vscode.Uri.file(file), { preview: false });
            // Not awaited: an undo that asked first would not come back until it was answered.
            void vscode.commands.executeCommand("undo");
        }, empire);
        await browser.waitUntil(async () => (await buffers()).every((b) => b.open && b.dirty), {
            timeout: 15_000,
            timeoutMsg: "One undo did not take the rename back in both members",
        });
        // Undone in the member that was not in front, too, and without a question asked.
        expect(await buffers()).toEqual([
            { open: true, dirty: true, text: originals[0] },
            { open: true, dirty: true, text: originals[1] },
        ]);
        expect(await (await browser.$(".monaco-dialog-box")).isDisplayed()).toBe(false);
        // The undo is an edit like any other: the windows hold the old name again, the disk the new one.
        expect(fs.readFileSync(empire, "utf8")).toBe(expected[0]);
        expect(fs.readFileSync(rebel, "utf8")).toBe(expected[1]);
    });
});

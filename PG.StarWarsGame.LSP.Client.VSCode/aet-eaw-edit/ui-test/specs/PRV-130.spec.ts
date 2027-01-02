// PRV-130: Select All in the model tree is a command of the editor, with its default key on the preview's tab.
// It selects every row the tree lists - the rows a filter leaves when one is set - and while the keys are in the
// tree's filter it selects the filter's text and leaves the rows alone.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { modelShown, openUnit } from "./unitPreview.js";

const COMMAND = "aet-eaw-edit.lsp.modelTreeSelectAll";
/** A loose model of the workspace: opened as a file, it is shown by the editor a model has, not by a panel. */
const MODEL_FILE = ["Data", "Art", "Models", "Rv_xwing.alo"];
const NAMES = ".bone-tree .bone-row .tree-name";
const FIELD = ".tree-pane .search-plate .search-plate-field";
const TOGGLE = ".tree-pane .search-plate .search-plate-toggle";
const COUNT = ".section-count.as-button";

/** Each drawn row, selected or not. Run inside the preview. */
async function selected(): Promise<boolean[]> {
    return browser.execute(() =>
        Array.from(document.querySelectorAll(".bone-tree .bone-row")).map((row) => row.classList.contains("selected")),
    );
}

/** Waits until every drawn row is selected, and says how many rows that is. Run inside the preview. */
async function allSelected(how: string): Promise<number> {
    await browser.waitUntil(
        async () => {
            const rows = await selected();
            return rows.length > 0 && rows.every(Boolean);
        },
        { timeout: 10_000, timeoutMsg: `${how} did not select every row the tree lists` },
    );
    return (await selected()).length;
}

/** Lets the selection go by its count in the section's header. Run inside the preview. */
async function letGo(): Promise<void> {
    await (await browser.$(COUNT)).click();
    await browser.waitUntil(async () => !(await selected()).some(Boolean), {
        timeout: 5_000,
        timeoutMsg: "The selection was not let go",
    });
}

describe("PRV-130", () => {
    before(async () => {
        await serverReady();
    });

    it("selects every listed row by its default key and by the command, and the filter's text while the keys are in the filter", async () => {
        await openUnit("AT_AT_Walker");
        const byKey = await inNewestWebview(async () => {
            await modelShown();
            const names = await browser.$$(NAMES);
            const shown: string[] = await browser.execute(
                (selector: string) => Array.from(document.querySelectorAll(selector)).map((n) => (n.textContent ?? "").trim()),
                NAMES,
            );
            // A click puts the keys in the preview and leaves one row selected.
            await names[1].click();
            const before = (await selected()).filter(Boolean).length;
            await browser.keys(["Control", "a"]);
            const rows = await allSelected("The default key");
            const said = (await (await browser.$(COUNT)).getText()).trim();
            await letGo();
            return { before, rows, said, shown };
        });

        // The command itself, as the palette runs it.
        await browser.executeWorkbench(
            (vscode, command: string) => vscode.commands.executeCommand(command).then(undefined, () => undefined),
            COMMAND,
        );
        const byCommand = await inNewestWebview(async () => {
            const rows = await allSelected("The command");
            await letGo();
            return rows;
        });

        const pattern = byKey.shown[byKey.shown.length - 1];
        const filtered = await inNewestWebview(async () => {
            if (!(await (await browser.$(FIELD)).isExisting())) {
                await (await browser.$(TOGGLE)).click();
            }
            const field = await browser.$(FIELD);
            await field.waitForExist({ timeout: 5_000 });
            await field.setValue(pattern);
            await browser.waitUntil(async () => (await selected()).length < byKey.rows, {
                timeout: 10_000,
                timeoutMsg: `The filter ${pattern} left every row listed`,
            });
            // With the keys in the filter, its text is what is selected: the rows are left alone.
            await field.click();
            await browser.keys(["Control", "a"]);
            await browser.pause(700);
            const inField = await browser.execute((selector: string) => {
                const input = document.querySelector<HTMLInputElement>(selector);
                return input === null ? null : { value: input.value, from: input.selectionStart, to: input.selectionEnd };
            }, FIELD);
            const rowsWhileTyping = (await selected()).filter(Boolean).length;
            // Out of the filter, the same key selects the rows the filter leaves.
            await (await browser.$$(NAMES))[0].click();
            await browser.keys(["Control", "a"]);
            const listed = await allSelected("The default key under a filter");
            return { inField, rowsWhileTyping, listed };
        });
        await closeAll();

        console.log("PRV-130: " + JSON.stringify({ byKey: { ...byKey, shown: byKey.shown.length }, byCommand, pattern, filtered }));
        expect(byKey.before).toBe(1);
        expect(byKey.rows).toBeGreaterThan(4);
        expect(byKey.said).toBe(`${byKey.rows} selected`);
        expect(byCommand).toBe(byKey.rows);
        expect(filtered.inField).toEqual({ value: pattern, from: 0, to: pattern.length });
        expect(filtered.rowsWhileTyping).toBe(0);
        expect(filtered.listed).toBeGreaterThan(0);
        expect(filtered.listed).toBeLessThan(byKey.rows);
    });

    it("runs in the editor of a model file as it does in a unit's preview", async () => {
        await browser.executeWorkbench(async (vscode, parts: string[]) => {
            const folder = vscode.workspace.workspaceFolders?.[0];
            if (folder !== undefined) {
                await vscode.commands.executeCommand("vscode.open", vscode.Uri.joinPath(folder.uri, ...parts));
            }
        }, MODEL_FILE);
        await browser.waitUntil(
            async () =>
                (await browser.executeWorkbench(
                    (vscode) => vscode.window.tabGroups.activeTabGroup.activeTab?.input?.viewType ?? "",
                )) === "aet-eaw-edit.modelPreview",
            { timeout: 60_000, timeoutMsg: "The model file did not open in the editor a model has" },
        );
        const inFile = await inNewestWebview(async () => {
            await modelShown();
            await (await browser.$$(NAMES))[0].click();
            await browser.keys(["Control", "a"]);
            const rows = await allSelected("The default key in a model file's editor");
            const said = (await (await browser.$(COUNT)).getText()).trim();
            return { rows, said };
        });
        await closeAll();

        console.log("PRV-130 file: " + JSON.stringify(inFile));
        expect(inFile.rows).toBeGreaterThan(1);
        expect(inFile.said).toBe(`${inFile.rows} selected`);
    });
});

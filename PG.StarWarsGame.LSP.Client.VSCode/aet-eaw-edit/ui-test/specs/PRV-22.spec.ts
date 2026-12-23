// PRV-22: a click selects, a double click or Enter opens into the preview tab, pinning keeps it, the editor's
// Go to Definition command goes to the definition of the row the keys are on, by its default key and when run
// by name - and back in the browser the previews that were open are still drawn. The rail pins the path of its
// topmost row, as VS Code's tree does, and Reveal in tree goes to what is open (#497). The rail and the table
// draw only the rows in view. The rail's full keyboard walk stays a hand check; its Up and Down are checked here.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import {
    openOutline,
    openRow,
    panels,
    rail,
    railChildren,
    railChildCount,
    railClick,
    railDoubleClick,
    railExpand,
    resetSearch,
    rows,
    search,
    selectRow,
    tableReady,
    tabs,
} from "./modBrowser.js";

/** Scrolls the rail and lets it settle. Run inside the panel, as every helper here. */
async function scrollRail(top: number): Promise<void> {
    await browser.execute((to: number) => {
        document.querySelector<HTMLElement>("nav.rail")!.scrollTop = to;
    }, top);
    await browser.pause(300);
}

/** The labels of the first rows the rail shows, top to bottom, as they are drawn: what lies on top counts. */
function railTop(count: number): Promise<string[]> {
    return browser.execute((n: number) => {
        const box = document.querySelector<HTMLElement>("nav.rail")!.getBoundingClientRect();
        const labels: string[] = [];
        for (let y = box.top + 2; labels.length < n && y < box.bottom; ) {
            const row = document.elementFromPoint(box.left + box.width / 2, y)?.closest('[role="treeitem"]');
            if (row) labels.push((row.querySelector(".label")?.textContent ?? "").trim());
            y = row ? row.getBoundingClientRect().bottom + 2 : y + 4;
        }
        return labels;
    }, count);
}

/** Presses the topmost row the rail shows, or its twisty. */
function pressTop(twisty: boolean): Promise<void> {
    return browser.execute((fold: boolean) => {
        const box = document.querySelector<HTMLElement>("nav.rail")!.getBoundingClientRect();
        const row = document.elementFromPoint(box.left + box.width / 2, box.top + 8)!.closest('[role="treeitem"]')!;
        (fold ? row.querySelector<HTMLElement>(".twisty")! : (row as HTMLElement)).click();
    }, twisty);
}

/** The selected rail row, and whether it is in sight: inside the rail, and nothing pinned over it. */
function selectedRow(): Promise<{ label: string; depth: number; seen: boolean } | null> {
    return browser.execute(() => {
        const row = document.querySelector<HTMLElement>('nav.rail [role="treeitem"].selected');
        if (!row) return null;
        const at = row.getBoundingClientRect();
        const top = document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2);
        return {
            label: (row.querySelector(".label")?.textContent ?? "").trim(),
            depth: row.querySelectorAll(".guide").length,
            seen: top !== null && row.contains(top),
        };
    });
}

/** Folds Game Objects, as its twisty does. */
async function foldGameObjects(): Promise<void> {
    await scrollRail(0);
    const open = await browser.$(
        "//nav[contains(@class,'rail')]//*[@role='treeitem'][.//span[@class='label' and normalize-space()='Game Objects']]//span[contains(@class,'twisty')][@title='Collapse']",
    );
    await browser.execute((el: HTMLElement) => el.click(), open as unknown as HTMLElement);
    await browser.waitUntil(async () => (await railChildren("Game Objects")).length === 0, { timeout: 10_000 });
}

describe("PRV-22", () => {
    before(async () => {
        await serverReady();
    });

    it("pins the path of the topmost row while the tree scrolls, and folds and goes to a pinned row", async () => {
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await tableReady();
            await railClick("Game Objects");
            await tableReady();
            await browser.waitUntil(async () => (await railChildCount("Game Objects")) > 1_000, { timeout: 60_000 });
            const entries = await railChildren("Game Objects");

            // Of more than a thousand rows, the tree and the table draw those in view.
            const drawn = await browser.execute(() => ({
                tree: document.querySelectorAll('nav.rail [role="treeitem"]').length,
                table: document.querySelectorAll("table.data-table tbody tr[data-row-index]").length,
            }));
            expect(drawn.tree).toBeLessThan(200);
            expect(drawn.table).toBeLessThan(200);

            await scrollRail(12_000);
            expect((await railTop(1))[0]).toBe("Game Objects");

            // Pressing the pinned row goes to its own place.
            await pressTop(false);
            await browser.pause(500);
            expect((await railTop(2))[1]).toBe(entries[0].label);

            // Folding it from there leaves the tree at it.
            await scrollRail(12_000);
            await pressTop(true);
            await browser.waitUntil(async () => (await railChildren("Game Objects")).length === 0, { timeout: 10_000 });
            expect(await selectedRow()).toMatchObject({ label: "Game Objects", seen: true });

            // Every level of the path is pinned, and a folded list is not.
            await railClick("Game Objects");
            await search("Nebulon_B_Frigate");
            await selectRow("Nebulon_B_Frigate");
            await railExpand("Nebulon_B_Frigate", 1);
            await railExpand("Relations", 2);
            await railExpand("References", 3);
            const references = await railChildren("References");
            expect(references.length).toBeGreaterThan(1);
            await browser.execute((label: string) => {
                const nav = document.querySelector<HTMLElement>("nav.rail")!;
                const all = Array.from(nav.querySelectorAll<HTMLElement>('[role="treeitem"]'));
                const at = all.findIndex((n) => (n.querySelector(".label")?.textContent ?? "").trim() === label);
                nav.scrollTop = all[at + 1].getBoundingClientRect().top - nav.getBoundingClientRect().top + nav.scrollTop - 104;
            }, "References");
            await browser.pause(300);
            expect(await railTop(5)).toEqual(["Game Objects", "Nebulon_B_Frigate", "Relations", "References", references[0].label]);
            await foldGameObjects();
            // By its style: the folded tree fits the window, so nothing scrolls.
            expect(
                await browser.execute(() => getComputedStyle(document.querySelector("nav.rail .node.top")!).position),
            ).not.toBe("sticky");
            await railClick("Game Objects");
            await resetSearch();
        });
    });

    it("selects on a click, opens on a double click or Enter, pins and goes to the definition", async () => {
        let pinned = "";
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await tableReady();
            await railClick("Game Objects");
            await tableReady();
            await search("Nebulon");
            const [first, second, third] = (await rows()).map((r) => r.cells[0]).filter((n) => n !== "Nebulon_B_Frigate");
            expect(third).toBeDefined();
            pinned = first;

            await selectRow("Nebulon_B_Frigate");
            await browser.pause(1_000);
            expect((await tabs()).length).toBe(1);
            const relations = await rail();
            const at = relations.findIndex((n) => n.label === "Nebulon_B_Frigate");
            expect(relations[at].selected).toBe(true);
            expect(relations[at + 1].depth).toBeGreaterThan(relations[at].depth);
            // The entry is pictured by the list it is under; what it holds is pictured row by row.
            expect(relations[at].icon).toBe(false);
            expect(relations[at + 1].icon).toBe(true);

            await openRow("Nebulon_B_Frigate");
            await browser.waitUntil(async () => (await tabs()).length === 2, { timeout: 30_000 });
            expect((await tabs())[1]).toEqual({
                name: "Nebulon_B_Frigate",
                on: true,
                unpinned: true,
                title: "Preview - double click to keep it",
            });

            await (await browser.$("button.editor-tab-name=Game Objects")).click();
            await selectRow(first);
            await browser.keys("Enter");
            await browser.waitUntil(async () => (await tabs()).some((t) => t.name === first), { timeout: 30_000 });
            expect((await tabs()).map((t) => t.name)).toEqual(["Game Objects", first]);

            await (await browser.$('.editor-tab.unpinned button[title="Keep open"]')).click();
            expect((await tabs())[1].unpinned).toBe(false);

            await (await browser.$("button.editor-tab-name=Game Objects")).click();
            // The table's own tab kept its search and its selection.
            expect((await rows()).every((r) => /nebulon/i.test(r.cells[0]))).toBe(true);
            expect((await rows()).find((r) => r.selected)?.cells[0]).toBe(first);
            await selectRow(second);
            await browser.keys("Enter");
            await browser.waitUntil(async () => (await tabs()).length === 3, { timeout: 30_000 });
            expect((await tabs()).map((t) => [t.name, t.unpinned])).toEqual([
                ["Game Objects", false],
                [first, false],
                [second, true],
            ]);

            await (await browser.$("button.editor-tab-name=Game Objects")).click();
            await selectRow("Nebulon_B_Frigate");
            await browser.keys("F12");
        });
        await browser.waitUntil(
            async () => {
                const at = await browser.executeWorkbench((vscode) => {
                    const editor = vscode.window.activeTextEditor;
                    return editor ? `${editor.document.uri.fsPath}:${editor.selection.active.line + 1}` : "";
                });
                return /Spaceunitsfrigates\.xml:4$/i.test(at);
            },
            { timeout: 30_000, timeoutMsg: "F12 did not open Spaceunitsfrigates.xml at line 4" },
        );

        // Back in the browser, a preview that was open is still drawn. Opening the file changed the index,
        // and an open preview is asked for again in its place: it used to be dropped and never asked for
        // again, so its tab stayed on "Loading..." for good.
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await browser.pause(3_000);
            await (await browser.$(`button.editor-tab-name=${pinned}`)).click();
            await browser.waitUntil(async () => (await panels()).includes("Header"), {
                timeout: 20_000,
                timeoutMsg: `The preview of ${pinned} is not drawn after the file was opened`,
            });
        });
    });

    it("goes to the definition of the row the keys are on when the command runs, in a table and in the tree", async () => {
        const goes = async (name: string): Promise<void> => {
            await browser.executeWorkbench((vscode) =>
                vscode.commands.executeCommand("aet-eaw-edit.lsp.modBrowserGoToDefinition").then(undefined, () => undefined),
            );
            await browser.waitUntil(
                async () => {
                    const line: string = await browser.executeWorkbench((vscode) => {
                        const editor = vscode.window.activeTextEditor;
                        return editor ? editor.document.lineAt(editor.selection.active.line).text : "";
                    });
                    return line.toLowerCase().includes(`"${name.toLowerCase()}"`);
                },
                { timeout: 30_000, timeoutMsg: `The command did not go to the definition of ${name}` },
            );
        };

        let other = "";
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await (await browser.$("button.editor-tab-name=Game Objects")).click();
            await tableReady();
            other = (await rows()).map((r) => r.cells[0]).find((n) => n !== "Nebulon_B_Frigate")!;
            await selectRow(other);
        });
        await goes(other);

        // The tree's row holds the keys, not the table's: the command is for that one.
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await railClick("Nebulon_B_Frigate", 1);
            await browser.execute(() =>
                document.querySelector<HTMLElement>('nav.rail [role="treeitem"].selected')!.focus(),
            );
        });
        await goes("Nebulon_B_Frigate");
    });

    it("reveals what is open in the tree", async () => {
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            const home = await browser.$("button.editor-tab-name=Game Objects");
            const reveal = async (): Promise<void> => {
                await (await browser.$('button[title="Reveal in tree"]')).click();
            };
            await home.click();
            await railClick("Game Objects");
            await search("Nebulon_B_Frigate");
            await openRow("Nebulon_B_Frigate");
            await browser.waitUntil(async () => (await tabs()).some((t) => t.on && t.name === "Nebulon_B_Frigate"), { timeout: 30_000 });

            // Folded away and scrolled off.
            await foldGameObjects();
            await scrollRail(100_000);
            await reveal();
            await browser.waitUntil(async () => (await selectedRow())?.seen === true, {
                timeout: 20_000,
                timeoutMsg: "The open object is not in sight in the tree",
            });
            expect(await selectedRow()).toEqual({ label: "Nebulon_B_Frigate", depth: 1, seen: true });
            expect((await tabs()).find((t) => t.on)?.name).toBe("Nebulon_B_Frigate");

            // Deep in the tree: the path that led to it unfolds.
            await railExpand("Nebulon_B_Frigate", 1);
            await railExpand("Relations", 2);
            await railExpand("References", 3);
            const reference = (await railChildren("References")).find((n) => !n.inert)!;
            await railDoubleClick(reference.label, 4);
            await browser.waitUntil(async () => (await tabs()).some((t) => t.on && t.name === reference.label), { timeout: 30_000 });
            await foldGameObjects();
            await reveal();
            await browser.waitUntil(async () => (await selectedRow())?.seen === true, { timeout: 20_000 });
            expect(await selectedRow()).toEqual({ label: reference.label, depth: 4, seen: true });

            // Not among the rows the list is searched for: the search gives way.
            await home.click();
            await search("AT_AT");
            await (await browser.$(`button.editor-tab-name=${reference.label}`)).click();
            await foldGameObjects();
            await reveal();
            await browser.waitUntil(async () => (await selectedRow())?.seen === true, { timeout: 60_000 });
            expect(await selectedRow()).toEqual({ label: reference.label, depth: 4, seen: true });
        });
    });
});

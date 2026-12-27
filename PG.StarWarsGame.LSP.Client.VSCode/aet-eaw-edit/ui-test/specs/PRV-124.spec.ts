// PRV-124: a drag over the Mod Browser's table or its tree selects no characters. A cell took a text selection as
// a page of text does, so a drag painted the text of every cell from the press to the pointer.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { openOutline, railClick, tableReady } from "./modBrowser.js";

/** Drags from one of a selector's elements to another and says what the page then holds as selected text. Run inside the panel. */
async function textAfterDrag(selector: string, from: number, to: number): Promise<string> {
    const found = await browser.$$(selector);
    expect(found.length).toBeGreaterThan(Math.max(from, to));
    await browser.execute(() => window.getSelection()?.removeAllRanges());
    await browser.action("pointer").move({ origin: found[from] }).down().move({ origin: found[to], duration: 200 }).up().perform();
    await browser.pause(300);
    return browser.execute(() => window.getSelection()?.toString() ?? "");
}

describe("PRV-124", () => {
    before(async () => {
        await serverReady();
    });

    it("selects no text on a drag over the table's cells or the tree's rows", async () => {
        await openOutline("Game Data");
        const texts = await inNewestWebview(async () => {
            await railClick("Game Objects");
            await tableReady();

            const table = await textAfterDrag("table.data-table tbody tr[data-row-key] td:first-child", 0, 3);
            const tree = await textAfterDrag('nav.rail [role="treeitem"] .label', 0, 2);

            return { table, tree };
        });

        console.log("PRV-124: " + JSON.stringify(texts));
        expect(texts.table).toBe("");
        expect(texts.tree).toBe("");
    });
});

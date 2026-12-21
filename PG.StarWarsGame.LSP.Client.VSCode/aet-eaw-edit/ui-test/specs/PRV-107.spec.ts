// PRV-107: a game object's problem in its page's Problems tile at its line and its column, and the tile's link
// opening the file there. The fixture's unit holds one tag the schema does not know, four columns in. Before, the
// tile said Col 1 and the link put the cursor at the start of the line.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { openOutline, openRow, railClick, search, tableReady } from "./modBrowser.js";

/** The Problems tile's row for the unknown tag, once the tile has its problems. */
const UNKNOWN_TAG_ROW =
    '//section[@aria-label="Problems" and not(@aria-busy="true")]' +
    '//div[contains(@class,"problem-row")][.//span[contains(@class,"problem-msg") and contains(., "Prv_Col_Unknown_Tag")]]';

describe("PRV-107", () => {
    before(async () => {
        await serverReady();
    });

    it("places a problem at its line and its column, and opens the file there", async () => {
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await tableReady();
            await railClick("Game Objects");
            await tableReady();
            await search("Prv_Col_Corvette");
            await openRow("Prv_Col_Corvette");
            const row = await browser.$(UNKNOWN_TAG_ROW);
            await row.waitForExist({ timeout: 60_000, timeoutMsg: "The Problems tile lists no unknown tag" });
            expect(await (await row.$(".problem-place")).getText()).toBe("[Ln 4, Col 5]");
            await row.click();
        });
        await browser.waitUntil(
            async () =>
                (await browser.executeWorkbench(
                    (vscode) => vscode.window.activeTextEditor?.document.uri.path ?? "",
                )) as string,
            { timeout: 30_000, timeoutMsg: "The link opened no file" },
        );
        const opened = await browser.executeWorkbench((vscode) => {
            const editor = vscode.window.activeTextEditor!;
            return {
                file: editor.document.uri.path.split("/").pop(),
                at: [editor.selection.active.line, editor.selection.active.character],
            };
        });
        expect(opened).toEqual({ file: "PrvColUnits.xml", at: [3, 4] });
    });
});

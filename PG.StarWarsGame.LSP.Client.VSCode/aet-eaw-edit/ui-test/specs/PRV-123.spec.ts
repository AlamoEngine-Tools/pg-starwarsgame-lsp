// PRV-123: a drag over the model tree selects its rows, never their characters. A row took a text selection as a
// page of text does: a drag painted the names from the press to the pointer, and a shift-click the run of text
// between two rows.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { modelShown, openUnit } from "./unitPreview.js";

interface Read {
    /** What the page holds as selected text. */
    text: string;
    /** Each drawn row, selected or not. */
    selected: boolean[];
}

/** Run inside the preview. */
async function read(): Promise<Read> {
    return browser.execute(() => ({
        text: window.getSelection()?.toString() ?? "",
        selected: Array.from(document.querySelectorAll(".bone-tree .bone-row")).map((row) => row.classList.contains("selected")),
    }));
}

describe("PRV-123", () => {
    before(async () => {
        await serverReady();
    });

    it("selects the rows a drag passes over, and no text", async () => {
        await openUnit("AT_AT_Walker");
        const after = await inNewestWebview(async () => {
            await modelShown();
            const names = await browser.$$(".bone-tree .bone-row .tree-name");
            expect(names.length).toBeGreaterThan(4);
            await browser
                .action("pointer")
                .move({ origin: names[1] })
                .down()
                .move({ origin: names[2], duration: 150 })
                .move({ origin: names[3], duration: 150 })
                .up()
                .perform();
            await browser.pause(300);
            return read();
        });
        await closeAll();

        console.log("PRV-123: " + JSON.stringify({ text: after.text, selected: after.selected.slice(0, 6) }));
        expect(after.text).toBe("");
        expect(after.selected.slice(0, 5)).toEqual([false, true, true, true, false]);
    });
});

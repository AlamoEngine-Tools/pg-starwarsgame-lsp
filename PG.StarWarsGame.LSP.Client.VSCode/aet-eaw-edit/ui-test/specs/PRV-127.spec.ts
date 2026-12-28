// PRV-127: a model tree row's menu copies its name, and for a row that is one of several selected the names of
// them all, a line each. A value is copied by a menu entry, never by selecting the text a row shows.
import { browser, expect } from "@wdio/globals";
import { clipboardText, emptyClipboard, serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { modelShown, openUnit } from "./unitPreview.js";

const NAMES = ".bone-tree .bone-row .tree-name";

/** Each drawn row, selected or not. Run inside the preview. */
async function selected(): Promise<boolean[]> {
    return browser.execute(() =>
        Array.from(document.querySelectorAll(".bone-tree .bone-row")).map((row) => row.classList.contains("selected")),
    );
}

/** Opens the menu of the row at a place in the tree and says what it offers. Run inside the preview. */
async function menuOn(at: number): Promise<string[]> {
    const names = await browser.$$(NAMES);
    await names[at].click({ button: "right" });
    await (await browser.$('.row-menu [role="menuitem"]')).waitForExist({ timeout: 5_000 });
    return browser.execute(() =>
        Array.from(document.querySelectorAll('.row-menu [role="menuitem"]')).map((m) => (m.textContent ?? "").trim()),
    );
}

/** Picks an entry of the open menu. Run inside the preview. */
async function pick(label: string): Promise<void> {
    await (await browser.$(`//*[contains(@class,'row-menu')]//*[@role='menuitem'][normalize-space(text())='${label}']`)).click();
}

describe("PRV-127", () => {
    before(async () => {
        await serverReady();
    });

    it("copies a row's name, and the names of the selection for a row that is part of it", async () => {
        await emptyClipboard();
        await openUnit("AT_AT_Walker");
        const alone = await inNewestWebview(async () => {
            await modelShown();
            const shown: string[] = await browser.execute(
                (selector: string) => Array.from(document.querySelectorAll(selector)).map((n) => (n.textContent ?? "").trim()),
                NAMES,
            );
            expect(shown.length).toBeGreaterThan(4);
            const labels = await menuOn(1);
            await pick("Copy name");
            return { shown, labels };
        });
        const name = await clipboardText("name");

        await emptyClipboard();
        const several = await inNewestWebview(async () => {
            const names = await browser.$$(NAMES);
            await browser
                .action("pointer")
                .move({ origin: names[1] })
                .down()
                .move({ origin: names[2], duration: 150 })
                .move({ origin: names[3], duration: 150 })
                .up()
                .perform();
            await browser.pause(300);
            // A row outside the selection offers its own name alone, and Escape closes its menu and no more: the
            // selection is not let go with it.
            const outside = await menuOn(4);
            await browser.keys("Escape");
            await (await browser.$(".row-menu")).waitForExist({ timeout: 5_000, reverse: true });
            const kept = (await selected()).slice(0, 6);
            const labels = await menuOn(2);
            console.log("PRV-127 menus: " + JSON.stringify({ outside, kept, labels }));
            await pick("Copy names of the selection");
            return { outside, kept, labels };
        });
        const names = await clipboardText("selection");
        await closeAll();

        console.log("PRV-127: " + JSON.stringify({ alone: alone.labels, name, several, names }));
        expect(alone.labels).toEqual(["Copy name"]);
        expect(name).toBe(alone.shown[1]);
        expect(several.outside).toEqual(["Copy name"]);
        expect(several.kept).toEqual([false, true, true, true, false, false]);
        expect(several.labels).toEqual(["Copy name", "Copy names of the selection"]);
        // A line each: the clipboard of the machine ends a line its own way.
        expect(names.split(/\r?\n/)).toEqual(alone.shown.slice(1, 4));
    });
});

// PRV-126: a list row's menu copies the cell it was opened on and the row. A value is copied by a menu entry, in a
// format the entry defines, never by selecting the text a cell shows.
import { browser, expect } from "@wdio/globals";
import { clipboardText, emptyClipboard, serverReady } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { openOutline, railClick, tableReady } from "./modBrowser.js";

/** The first drawn row with an affiliation: its key and what its cells show, by column. Run inside the panel. */
async function rowWithAffiliation(): Promise<{ key: string; cells: Record<string, string> }> {
    const found = await browser.execute(() => {
        for (const row of Array.from(document.querySelectorAll("table.data-table tbody tr[data-row-key]"))) {
            const cells: Record<string, string> = {};
            for (const cell of Array.from(row.querySelectorAll("td[data-column]"))) {
                cells[cell.getAttribute("data-column") ?? ""] = (cell.textContent ?? "").trim();
            }
            if ((cells["factions"] ?? "") !== "") {
                return { key: row.getAttribute("data-row-key") ?? "", cells };
            }
        }
        return null;
    });
    expect(found).not.toBeNull();
    return found!;
}

/** Opens the menu of a row on one of its cells and says what it offers. Run inside the panel. */
async function menuOn(key: string, column: string): Promise<string[]> {
    const cell = await browser.$(`table.data-table tbody tr[data-row-key="${key}"] td[data-column="${column}"]`);
    await cell.click({ button: "right" });
    await (await browser.$('.row-menu [role="menuitem"]')).waitForExist({ timeout: 5_000 });
    return browser.execute(() =>
        Array.from(document.querySelectorAll('.row-menu [role="menuitem"]')).map((m) =>
            Array.from(m.childNodes)
                .filter((n) => n.nodeType === 3)
                .map((n) => n.textContent ?? "")
                .join("")
                .trim(),
        ),
    );
}

/** Picks an entry of the open menu. Run inside the panel. */
async function pick(label: string): Promise<void> {
    await (await browser.$(`//*[contains(@class,'row-menu')]//*[@role='menuitem'][normalize-space(text())='${label}']`)).click();
}

describe("PRV-126", () => {
    before(async () => {
        await serverReady();
    });

    it("copies the cell the menu was opened on, and the row with a tab between two cells", async () => {
        await emptyClipboard();
        await openOutline("Game Data");
        const opened = await inNewestWebview(async () => {
            await railClick("Game Objects");
            await tableReady();
            const row = await rowWithAffiliation();
            const labels = await menuOn(row.key, "factions");
            await pick("Copy Affiliation");
            return { row, labels };
        });
        const cell = await clipboardText("cell");

        await emptyClipboard();
        const onName = await inNewestWebview(async () => {
            const labels = await menuOn(opened.row.key, "name");
            await pick("Copy row");
            return labels;
        });
        const row = await clipboardText("row");

        console.log("PRV-126: " + JSON.stringify({ labels: opened.labels, onName, cell, row }));
        expect(opened.labels).toEqual(expect.arrayContaining(["Copy Affiliation", "Copy name", "Copy row"]));
        expect(cell).toBe(opened.row.cells["factions"]);
        // The name's own cell has one entry for the name, not two.
        expect(onName).toContain("Copy name");
        expect(onName.filter((label) => label.toLowerCase() === "copy name")).toHaveLength(1);
        expect(row.split("\t")).toEqual([
            opened.row.cells["name"],
            opened.row.cells["type"],
            opened.row.cells["kinds"],
            opened.row.cells["factions"],
            row.split("\t")[4],
        ]);
        expect(opened.row.cells["origin"]).toContain(row.split("\t")[4]);
    });
});

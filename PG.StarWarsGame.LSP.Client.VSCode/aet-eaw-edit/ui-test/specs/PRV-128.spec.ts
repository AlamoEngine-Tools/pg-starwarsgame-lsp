// PRV-128: a row's menu in the inspector's geometry tables copies the cell it was opened on, the row and the whole
// table - each number as the file has it, where the cells round to four decimals - and a table that arrives in
// pages is copied whole.
import { browser, expect } from "@wdio/globals";
import { clipboardText, emptyClipboard, serverReady, tabLabels } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { modelShown, openUnit, rows } from "./unitPreview.js";

/** Runs a read inside the panel that holds an element: with the inspector open beside the preview there are two. */
async function inPanelWith<T>(selector: string, read: () => Promise<T>): Promise<T> {
    const workbench = await browser.getWorkbench();
    for (const view of await workbench.getAllWebviews()) {
        await view.open();
        try {
            if (await (await browser.$(selector)).isExisting()) {
                return await read();
            }
        } finally {
            await view.close();
        }
    }
    throw new Error(`No panel holds ${selector}`);
}

/** Inside the inspector: the panel with the geometry box. */
const inInspector = <T>(read: () => Promise<T>): Promise<T> => inPanelWith(".inspect-geometry", read);

/** Inside the preview: the panel with the model tree. */
const inPreview = <T>(read: () => Promise<T>): Promise<T> => inPanelWith(".bone-tree", read);

/** The open table's foot as numbers: the rows in hand and the rows there are. Run inside the inspector. */
async function foot(): Promise<{ inHand: number; total: number } | null> {
    return browser.execute(() => {
        const text = (document.querySelector(".geometry-foot")?.textContent ?? "").replace(/[^0-9a-z ]/gi, "");
        const found = /^(\d+) of (\d+)$/.exec(text.trim());
        return found === null ? null : { inHand: Number(found[1]), total: Number(found[2]) };
    });
}

/** Opens the menu of the first row on one of its cells and says what it offers. Run inside the inspector. */
async function menuOn(column: number): Promise<string[]> {
    const cell = await browser.$(`.geometry-table tbody tr:first-child td:nth-child(${column + 1})`);
    await cell.click({ button: "right" });
    await (await browser.$('.row-menu [role="menuitem"]')).waitForExist({ timeout: 5_000 });
    return browser.execute(() =>
        Array.from(document.querySelectorAll('.row-menu [role="menuitem"]')).map((m) => (m.textContent ?? "").trim()),
    );
}

/** Picks an entry of the open menu. Run inside the inspector. */
async function pick(label: string): Promise<void> {
    await (await browser.$(`//*[contains(@class,'row-menu')]//*[@role='menuitem'][normalize-space(text())='${label}']`)).click();
}

/** A cell's components as numbers. */
const parts = (text: string): number[] => text.split(", ").map(Number);

describe("PRV-128", () => {
    before(async () => {
        await serverReady();
    });

    it("copies a cell, a row and a table that arrives in pages, each number as the file has it", async () => {
        // A Star Destroyer: its hull has more vertices than a page holds, which no part of a walker has.
        await openUnit("Star_Destroyer");
        const meshes = await inNewestWebview(async () => {
            await modelShown();
            return [...new Set((await rows()).filter((row) => row.kind === "mesh").map((row) => row.name))];
        });
        expect(meshes.length).toBeGreaterThan(0);

        // The first mesh whose vertices do not fit one page: the copy of its table has to fetch the rest.
        let open: { inHand: number; total: number } | null = null;
        let seen = "";
        const totals: Record<string, number> = {};
        for (const mesh of meshes.slice(0, 16)) {
            const pressed: boolean = await inPreview(() =>
                browser.execute((title: string) => {
                    const button = document.querySelector<HTMLButtonElement>(`button[title="${title}"]`);
                    button?.click();
                    return button !== null;
                }, `Inspect ${mesh}`),
            );
            if (!pressed) {
                continue;
            }
            await browser.waitUntil(async () => (await tabLabels()).includes("Model inspector"), {
                timeout: 30_000,
                timeoutMsg: "No inspector opened",
            });
            await browser.waitUntil(
                async () => {
                    open = await inInspector(async () => {
                        seen = await browser.execute(() =>
                            JSON.stringify({
                                title: document.querySelector(".inspect-page-title")?.textContent ?? null,
                                foot: document.querySelector(".geometry-foot")?.textContent ?? null,
                                notes: Array.from(document.querySelectorAll(".inspect-geometry .field-note")).map((n) => n.textContent),
                            }),
                        );
                        const named: boolean = await browser.execute(
                            (name: string) => (document.querySelector(".inspect-page-title")?.textContent ?? "").includes(name),
                            mesh,
                        );
                        return named ? foot() : null;
                    });
                    return open !== null;
                },
                { timeout: 30_000, interval: 500, timeoutMsg: `The inspector shows no vertices of ${mesh}` },
            ).catch((error: unknown) => {
                throw new Error(`${String(error)} - it shows ${seen}; so far ${JSON.stringify(totals)}`);
            });
            totals[mesh] = (open as unknown as { total: number }).total;
            if (open !== null && (open as { inHand: number; total: number }).total > 500) {
                break;
            }
        }
        console.log("PRV-128 vertices: " + JSON.stringify(totals));
        expect(open).not.toBeNull();
        const before = open as unknown as { inHand: number; total: number };
        expect(before.total).toBeGreaterThan(500);
        expect(before.inHand).toBeLessThan(before.total);

        await emptyClipboard();
        const onCell = await inInspector(async () => {
            const shown: string[] = await browser.execute(() =>
                Array.from(document.querySelectorAll(".geometry-table tbody tr:first-child td")).map((c) => (c.textContent ?? "").trim()),
            );
            const headings: string[] = await browser.execute(() =>
                Array.from(document.querySelectorAll(".geometry-table thead th")).map((c) => (c.textContent ?? "").trim()),
            );
            const labels = await menuOn(2);
            await pick("Copy Normal");
            return { shown, headings, labels };
        });
        const cell = await clipboardText("cell");

        await emptyClipboard();
        await inInspector(async () => {
            await menuOn(2);
            await pick("Copy row");
        });
        const row = await clipboardText("row");

        await emptyClipboard();
        await inInspector(async () => {
            await menuOn(1);
            await pick("Copy table");
        });
        const table = await clipboardText("table", 120_000);
        const after = await inInspector(foot);
        await closeAll();

        const lines = table.split(/\r?\n/);
        console.log(
            "PRV-128: " +
                JSON.stringify({ before, after, labels: onCell.labels, shown: onCell.shown[2], cell, row, lines: lines.length }),
        );
        expect(onCell.labels).toEqual(["Copy Normal", "Copy row", "Copy table"]);
        // The cell's own numbers, to the four decimals the cell shows.
        expect(parts(cell).map((n) => Number(n.toFixed(4)))).toEqual(parts(onCell.shown[2]));
        expect(row.split("\t")).toHaveLength(onCell.headings.length);
        expect(row.split("\t")[2]).toBe(cell);
        // The whole table: its headings, then every row there is, the pages not in hand fetched for the copy.
        expect(lines[0]).toBe(onCell.headings.join("\t"));
        expect(lines).toHaveLength(before.total + 1);
        expect(lines[1]).toBe(row);
        expect(after).toEqual({ inHand: before.total, total: before.total });
        // A number the file holds to more places than a cell shows is written whole.
        expect(table).toMatch(/\.\d{5,}/);
    });
});

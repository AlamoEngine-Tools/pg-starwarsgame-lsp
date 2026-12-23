// PRV-109: a game object chosen in the tree is brought into sight in the table, which draws only the rows in view:
// the table scrolls to its row and shows it selected. Walking the tree with the keys does the same, and the keys stay
// in the tree.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { openOutline, RAIL, railChildCount, railChildren, railClick, TABLE_SCROLL, tableReady } from "./modBrowser.js";

/** The table's selected row: its name as its first cell shows it, the tags in it left out. */
interface Sighted {
    name: string;
    /** Inside the table's scroller, below its header. */
    seen: boolean;
}

/** The table's selected row, if it is drawn, and whether it is in sight. */
function selectedInTable(): Promise<Sighted | null> {
    return browser.execute((scroller: string) => {
        const box = document.querySelector<HTMLElement>(scroller)!;
        const row = box.querySelector<HTMLElement>('tbody tr[aria-selected="true"]');
        if (!row) return null;
        const cell = Array.from(row.querySelectorAll("td")).find((td) => !td.classList.contains("row-actions-cell"));
        const name = Array.from(cell?.childNodes ?? [])
            .filter((n) => n.nodeType === 3 || !(n as Element).classList?.contains("tag"))
            .map((n) => n.textContent ?? "")
            .join("")
            .trim();
        const view = box.getBoundingClientRect();
        const head = box.querySelector("thead")?.getBoundingClientRect().height ?? 0;
        const at = row.getBoundingClientRect();
        return { name, seen: at.top >= view.top + head - 1 && at.bottom <= view.bottom + 1 };
    }, TABLE_SCROLL);
}

/** Whether a row of that name is drawn in the table and inside its scroller. */
function inTableView(name: string): Promise<boolean> {
    return browser.execute(
        (scroller: string, wanted: string) => {
            const box = document.querySelector<HTMLElement>(scroller)!;
            const view = box.getBoundingClientRect();
            return Array.from(box.querySelectorAll<HTMLElement>("tbody tr[data-row-key]")).some((row) => {
                const at = row.getBoundingClientRect();
                const text = (row.querySelector("td")?.textContent ?? "").trim();
                return text.startsWith(wanted) && at.bottom > view.top && at.top < view.bottom;
            });
        },
        TABLE_SCROLL,
        name,
    );
}

describe("PRV-109", () => {
    before(async () => {
        await serverReady();
    });

    it("scrolls the table to the row of an entry chosen in the tree, by a click and by the keys", async () => {
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await tableReady();
            await railClick("Game Objects");
            await tableReady();
            await browser.waitUntil(async () => (await railChildCount("Game Objects")) > 1_000, { timeout: 60_000 });
            // Two entries side by side far down the list, both choosable: the keys walk from one to the other.
            const entries = await railChildren("Game Objects");
            let at = entries.length - 40;
            while (entries[at].inert || entries[at + 1].inert) at--;
            const [target, next] = [entries[at], entries[at + 1]];

            // The table at its top: the entry's row is far below what it shows.
            await browser.execute((scroller: string) => {
                document.querySelector<HTMLElement>(scroller)!.scrollTop = 0;
            }, TABLE_SCROLL);
            await browser.pause(300);
            expect(await inTableView(target.label)).toBe(false);

            await railClick(target.label, 1);
            await browser.waitUntil(async () => (await selectedInTable())?.seen === true, {
                timeout: 10_000,
                timeoutMsg: `The row of ${target.label}, chosen in the tree, is not in sight in the table`,
            });
            expect(await selectedInTable()).toEqual({ name: target.label, seen: true });

            // Walked to with the keys: the table follows, and the keys stay in the tree.
            await browser.execute((scroller: string) => {
                document.querySelector<HTMLElement>(scroller)!.scrollTop = 0;
            }, TABLE_SCROLL);
            await browser.pause(300);
            await browser.execute(() =>
                document.querySelector<HTMLElement>('nav.rail [role="treeitem"].selected')!.focus(),
            );
            await browser.keys("ArrowDown");
            await browser.waitUntil(async () => (await selectedInTable())?.name === next.label, {
                timeout: 10_000,
                timeoutMsg: `The row of ${next.label}, walked to in the tree, is not drawn selected in the table`,
            });
            expect(await selectedInTable()).toEqual({ name: next.label, seen: true });
            expect(
                await browser.execute((rail: string) => document.querySelector(rail)!.contains(document.activeElement), RAIL),
            ).toBe(true);
        });
    });
});

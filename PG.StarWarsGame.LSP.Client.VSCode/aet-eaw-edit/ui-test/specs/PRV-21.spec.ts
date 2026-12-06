// PRV-21: the search plate, the column filters and the server's sort. The plate's search is the server's: it
// limits what the list holds. A column filter is the table's, over the rows it has loaded (#387). Dragging
// columns and the kept layout across a reload stay a hand check.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import {
    clearPill,
    dragPlate,
    foot,
    kindTags,
    openOutline,
    pillClear,
    pillRowsFill,
    PLATE,
    plateLayout,
    railClick,
    resetSearch,
    rows,
    search,
    searchPlate,
    setMaxRows,
    tableReady,
} from "./modBrowser.js";

/** The header filter button of a column. */
const headerFilter = (column: string): string =>
    `//th[.//span[contains(@class,'th-label') and normalize-space()='${column}']]//button[contains(@class,'th-filter')]`;

describe("PRV-21", () => {
    before(async () => {
        await serverReady();
        // A list with rows left to load: the default loads this one whole (#378).
        await setMaxRows(200);
    });

    after(async () => {
        await setMaxRows("default");
    });

    it("searches, filters and sorts the game objects", async () => {
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await tableReady();
            await railClick("Game Objects");
            await tableReady();

            await search("Nebulon");
            const found = (await rows()).map((r) => r.cells[0]);
            expect(found).toContain("Nebulon_B_Frigate");
            expect(found.every((n) => /nebulon/i.test(n))).toBe(true);

            await search("");
            const tags = await kindTags();
            expect(tags.every((t) => /\(\d+\)$/.test(t.label))).toBe(true);
            for (const t of tags.filter((t) => t.label.endsWith("(0)"))) {
                expect(t).toMatchObject({ disabled: true, title: "None in this list" });
            }

            await search("", ["Planet"]);
            // The picked kind is nearest the field, last in a list that opens upward, and a row's highlight
            // fills the list's width.
            const listed = await kindTags();
            expect(listed[listed.length - 1]).toMatchObject({ pressed: true });
            expect(listed[listed.length - 1].label).toMatch(/^Planet \(/);
            expect(listed.slice(0, -1).some((t) => t.pressed)).toBe(false);
            expect(await pillRowsFill("Behaves like")).toEqual({ rows: listed.length, full: true, apart: true });
            const planets = await rows();
            expect(planets.map((r) => r.cells[0])).toEqual(expect.arrayContaining(["Coruscant", "Corulag"]));
            expect(planets.every((r) => r.cells[2].split(", ").includes("Planet"))).toBe(true);
            // The search is not the column's filter, and leaves it as it is.
            expect(await (await browser.$(headerFilter("Behaves like"))).getAttribute("aria-pressed")).toBe("false");

            const type = await browser.$(headerFilter("Type"));
            expect(await type.isEnabled()).toBe(false);
            expect(await type.getAttribute("title")).toBe("No filter for the type");

            // The whole list, the rows not yet loaded included: the last name of all is first descending.
            await search("");
            const total = Number(/of ([\d,]+)/.exec((await foot()).text)![1].replace(/,/g, ""));
            const name = await browser.$("//th[.//span[contains(@class,'th-label') and normalize-space()='Name']]//span[contains(@class,'th-label')]");
            await name.click();
            await browser.pause(1_500);
            const ascending = (await rows()).map((r) => r.cells[0]);
            await name.click();
            await browser.pause(1_500);
            const descending = (await rows()).map((r) => r.cells[0]);
            expect(descending[0]).not.toBe(ascending[0]);
            expect(descending.slice(0, 3)).not.toEqual(expect.arrayContaining(ascending.slice(0, 3)));
            expect((await foot()).text).toBe(`Showing 200 of ${total.toLocaleString("en-US")}`);
            const lower = (s: string): string => s.toLowerCase();
            expect(lower(descending[0]) >= lower(ascending[ascending.length - 1])).toBe(true);
        });
    });

    it("clears one pill by its own button and leaves the rest of the search", async () => {
        await inNewestWebview(async () => {
            await search("a", ["Planet"]);
            const origin = (await rows())[0].byColumn.Origin;
            await search("a", ["Planet"], [origin]);
            const count = async (): Promise<number> => Number(/of ([\d,]+)/.exec((await foot()).text)![1].replace(/,/g, ""));
            const planets = await count();
            expect(await pillClear("Behaves like")).toEqual({
                title: "Clear the filter - Behaves like",
                live: true,
                behindMark: true,
            });

            await clearPill("Behaves like");
            expect(await pillClear("Behaves like")).toMatchObject({
                title: "Clear the filter - Behaves like - nothing is set",
                live: false,
            });
            expect((await kindTags()).some((t) => t.pressed)).toBe(false);
            expect(await count()).toBeGreaterThan(planets);

            // The pattern and the other pill stay.
            expect(await pillClear("Origin")).toMatchObject({ live: true });
            expect(await (await browser.$(`${PLATE} .search-plate-field`)).getValue()).toBe("a");
            await resetSearch();
        });
    });

    it("puts the pills in three fixed slots on a band of their own, and takes the width its left edge is dragged to", async () => {
        await inNewestWebview(async () => {
            await resetSearch();
            await searchPlate();
            const at = (await plateLayout())!;
            expect(at).toMatchObject({ width: 560, slots: [0, 1, 2], even: true });
            // Clear of the pill's focus ring, which stands 2px outside it.
            expect(at.apart).toBeGreaterThanOrEqual(16);
            expect(at.inset).toBeGreaterThanOrEqual(8);

            // A picked value changes no pill's place or size.
            await search("", ["Planet"]);
            expect(await plateLayout()).toEqual(at);
            await resetSearch();

            await dragPlate(-100);
            const wide = (await plateLayout())!;
            expect(wide).toMatchObject({ width: 660, slots: [0, 1, 2], even: true, magnifierLeft: at.magnifierLeft });

            // Closed and opened again, it has the width it was left at.
            const toggle = await browser.$(`${PLATE} .search-plate-toggle`);
            const icon = async (): Promise<number> => (await toggle.getLocation()).x;
            const open = await icon();
            await toggle.click();
            await browser.pause(400);
            expect(await icon()).toBe(open);
            await searchPlate();
            expect((await plateLayout())?.width).toBe(660);

            await dragPlate(400);
            expect((await plateLayout())?.width).toBe(440);
            await dragPlate(-600);
            // The table may be narrower than the widest plate; the plate never runs out of it.
            const room: number = await browser.execute(
                (plate: string) => document.querySelector(plate)!.parentElement!.clientWidth,
                PLATE,
            );
            const widest = (await plateLayout())!.width;
            expect(widest).toBeLessThanOrEqual(880);
            expect(widest).toBeGreaterThanOrEqual(Math.min(880, room - 40));
            await dragPlate(600);
            await dragPlate(-120);
            expect((await plateLayout())?.width).toBe(560);
        });
    });

    it("reads the pattern as text, with wildcards and as a regular expression", async () => {
        await inNewestWebview(async () => {
            const mode = async (title: string): Promise<void> => {
                await searchPlate();
                await (await browser.$(`${PLATE} .search-plate-box [role="radio"][title="${title}"]`)).click();
                await browser.pause(1_000);
            };
            const names = async (): Promise<string[]> => (await rows()).map((r) => r.cells[0]);

            // No search form is left under the table, and nothing to press to search.
            expect(await (await browser.$("button.search-head")).isExisting()).toBe(false);

            await search("Neb*_B_*");
            expect(await names()).toEqual([]);
            await mode("Wildcard: * matches any text, ? matches one character");
            expect(await names()).toContain("Nebulon_B_Frigate");

            await mode("Regular expression (case-insensitive)");
            await search("^nebulon_b_frigate$");
            expect(await names()).toEqual(["Nebulon_B_Frigate"]);

            await (await browser.$(`${PLATE} .search-plate-field`)).setValue("(");
            await browser.pause(1_000);
            expect(await (await browser.$(`${PLATE} .search-plate-error`)).isExisting()).toBe(true);
            expect(await names()).toEqual([]);

            // The reset keeps the mode, which narrows nothing by itself, and says which layer it clears.
            const reset = await browser.$(`${PLATE} .search-plate-reset`);
            expect(await reset.getAttribute("title")).toBe("Clear the search - (");
            await resetSearch();
            expect(await reset.getAttribute("title")).toBe("Clear the search - nothing is set");
            expect((await names()).length).toBe(200);
            await mode("Plain text search");
        });
    });

    it("narrows the loaded rows by a column filter, and leaves what the list holds as it is", async () => {
        await inNewestWebview(async () => {
            await resetSearch();
            const before = (await foot()).text;
            const total = /of ([\d,]+)/.exec(before)![1];
            expect(before).toBe(`Showing 200 of ${total}`);

            await (await browser.$(headerFilter("Name"))).click();
            const field = await browser.$(".column-filter input");
            await field.waitForExist({ timeout: 10_000 });
            await field.setValue("a");
            await (await browser.$("//div[contains(@class,'column-filter')]//button[normalize-space()='Filter']")).click();
            const shown = (await rows()).map((r) => r.cells[0]);
            expect(shown.length).toBeGreaterThan(0);
            expect(shown.length).toBeLessThan(200);
            expect(shown.every((n) => /a/i.test(n))).toBe(true);
            // The list still holds what it held: the search is not touched, and no row was loaded or dropped.
            expect((await foot()).text).toBe(`Showing ${shown.length} of 200 loaded, ${total} in total`);
            expect(await (await browser.$(`${PLATE} .search-plate-reset`)).isEnabled()).toBe(false);

            // Rows loaded later are filtered too.
            await browser.keys("Escape");
            await (await browser.$("button=Load more")).click();
            await browser.waitUntil(async () => /of 400 loaded/.test((await foot()).text), {
                timeout: 20_000,
                timeoutMsg: "Load more loaded nothing on top of the column filter",
            });
            expect((await rows()).every((r) => /a/i.test(r.cells[0]))).toBe(true);

            // The foot's own clear brings the loaded rows back.
            const clear = await browser.$('.data-table-foot .foot-tools button[title="Clear the column filters"]');
            await clear.click();
            expect((await foot()).text).toBe(`Showing 400 of ${total}`);
            expect((await rows()).length).toBe(400);
            expect(await (await browser.$('.data-table-foot .foot-tools button[title="Clear the column filters - no column filters are set"]')).isEnabled()).toBe(false);
        });
    });
});

// PRV-99: a game object's affiliation as a column and a filter of the Game Objects page (#286). A variant
// without an affiliation of its own shows its base's; one with its own shows that; an object without one
// shows none. The Affiliation pill narrows the list on the server; the column's filter the loaded rows.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import {
    clearPill,
    columns,
    openOutline,
    pickInPill,
    pillTags,
    pillValue,
    railClick,
    resetSearch,
    rows,
    search,
    tableReady,
    typePattern,
} from "./modBrowser.js";

/** The fixture's objects: a base, a variant of it with no affiliation, one with its own, and one with none. */
const OBJECTS = ["Prv_Aff_Base", "Prv_Aff_None", "Prv_Aff_Own", "Prv_Aff_Variant"];

/** The header filter button of a column. */
const headerFilter = (column: string): string =>
    `//th[.//span[contains(@class,'th-label') and normalize-space()='${column}']]//button[contains(@class,'th-filter')]`;

/** Each listed object's affiliation cell, by name. */
async function affiliations(): Promise<Record<string, string>> {
    return Object.fromEntries((await rows()).map((r) => [r.cells[0], r.byColumn.Affiliation]));
}

describe("PRV-99", () => {
    before(async () => {
        await serverReady();
    });

    it("shows each object's affiliation, a variant's from its base where it has none", async () => {
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await tableReady();
            await railClick("Game Objects");
            await tableReady();
            expect(await columns()).toEqual(["Name", "Type", "Behaves like", "Affiliation", "Origin"]);

            await search("Prv_Aff_");
            expect(await affiliations()).toEqual({
                Prv_Aff_Base: "Empire, Rebel",
                Prv_Aff_None: "",
                Prv_Aff_Own: "Pirates",
                Prv_Aff_Variant: "Empire, Rebel",
            });
            expect(await (await browser.$(headerFilter("Affiliation"))).isEnabled()).toBe(true);
        });
    });

    it("narrows the list to the objects of a faction picked in the Affiliation pill", async () => {
        await inNewestWebview(async () => {
            await search("Prv_Aff_");
            const tags = await pillTags("Affiliation");
            expect(tags.find((t) => t.label.startsWith("Pirates ("))).toMatchObject({ label: "Pirates (1)", disabled: false });
            expect(tags.find((t) => t.label.startsWith("Empire ("))).toMatchObject({ label: "Empire (2)", disabled: false });
            expect(tags.every((t) => /\(\d+\)$/.test(t.label))).toBe(true);

            await pickInPill("Affiliation", ["Empire ("]);
            expect(await pillValue("Affiliation")).toBe("Empire");
            expect((await rows()).map((r) => r.cells[0]).sort()).toEqual(["Prv_Aff_Base", "Prv_Aff_Variant"]);

            // The pattern changes and the pick stays.
            await typePattern("Prv_Aff_V");
            expect((await rows()).map((r) => r.cells[0])).toEqual(["Prv_Aff_Variant"]);

            await clearPill("Affiliation");
            expect(await pillValue("Affiliation")).toBe("All factions");
            await typePattern("Prv_Aff_");
            expect((await rows()).map((r) => r.cells[0]).sort()).toEqual(OBJECTS);
            await resetSearch();
        });
    });
});

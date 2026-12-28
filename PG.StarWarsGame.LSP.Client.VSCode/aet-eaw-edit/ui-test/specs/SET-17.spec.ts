// SET-17: the localisation editor on a text file - its columns, the row filter, the language columns, the
// Inherited toggle, and Validate writing nothing. The file is a compiled DAT, which the grid shows and does
// not edit: every control that would change it is disabled and says how its texts are edited (#339).
import fs from "node:fs";
import path from "node:path";
import { browser, expect } from "@wdio/globals";
import { foc, serverReady, tabLabels } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { BROWSER_TAB } from "./modBrowser.js";
import {
    columnChoices,
    columns,
    fileActions,
    filterRows,
    footer,
    inherited,
    openTextPage,
    rowTexts,
    toggleInherited,
} from "./locGrid.js";

const file = path.join(foc, "Data", "Text", "mastertextfile_english.dat");
const howToEdit = "Convert to CSV or XML to edit";

describe("SET-17", () => {
    before(async () => {
        await serverReady();
    });

    it("filters, shows the languages and validates without writing", async () => {
        const written = fs.statSync(file).mtimeMs;
        await openTextPage("mastertextfile_english.dat");
        // The grid is the browser's page, not a tab of its own.
        await browser.waitUntil(async () => (await tabLabels()).some((label) => BROWSER_TAB.test(label)), {
            timeout: 60_000,
        });
        expect((await tabLabels()).some((label) => label.startsWith("Loc:"))).toBe(false);
        await inNewestWebview(async () => {
            expect(await columns()).toEqual(["Key", "ENGLISH"]);

            await filterRows("TEXT_UNIT_TIE_FIGHTER");
            // The project's file is the game's own, so every row repeats its parent and is hidden: the pill
            // rests pressed, which is the filter, and letting it go shows them.
            expect(await inherited()).toEqual({
                title: "Hide identical parent translations",
                checked: true,
            });
            await toggleInherited();
            expect((await inherited()).checked).toBe(false);
            let shown: string[] = [];
            await browser.waitUntil(async () => (shown = await rowTexts()).length > 0, {
                timeout: 10_000,
                timeoutMsg: `No row shown - ${await footer()}`,
            });
            expect(shown.every((r) => r.toUpperCase().includes("TEXT_UNIT_TIE_FIGHTER"))).toBe(true);
            expect(shown.filter((r) => r.startsWith("TEXT_UNIT_TIE_FIGHTER | ")).length).toBe(1);

            // The languages this file set has: the workspace ships the English file alone.
            expect(await columnChoices()).toEqual(["ENGLISH"]);

            await browser.execute(() => document.querySelector<HTMLButtonElement>("button.validate-btn")?.click());
            await browser.pause(5_000);
        });
        expect(fs.statSync(file).mtimeMs).toBe(written);
    });

    it("shows the compiled DAT read-only: what would change it is disabled and says how to edit", async () => {
        await inNewestWebview(async () => {
            const cells: { disabled: boolean; title: string }[] = await browser.execute(() =>
                Array.from(document.querySelectorAll<HTMLInputElement>(".grid-frame table.data-table tbody tr[data-row-key] td input")).map((i) => ({
                    disabled: i.disabled,
                    title: i.title,
                })),
            );
            expect(cells.length).toBeGreaterThan(0);
            expect(cells.every((c) => c.disabled && c.title === howToEdit)).toBe(true);

            const saveButton: { disabled: boolean; title: string } = await browser.execute(() => {
                const button = document.querySelector<HTMLButtonElement>('button[title^="Save - "]');
                return { disabled: button?.disabled ?? false, title: button?.title ?? "" };
            });
            expect(saveButton).toEqual({ disabled: true, title: `Save - ${howToEdit}` });

            // The page toolbar's actions that change the file are disabled; what turns the project into
            // one that can be edited, and what builds the DAT, stay.
            expect(await fileActions()).toEqual({
                "Add language": false,
                "Fill language": false,
                Convert: true,
                "Export DAT": true,
            });
            // A translation grid lists nothing beside its table: no dock.
            expect(await browser.execute(() => document.querySelector(".dock-tile, .right-dock"))).toBeNull();
        });
    });
});

// SET-44: Fill in a language from the game keeps the text a cell already has. Of three German cells - one
// filled, one empty, one of blanks - the fill changes the last two, with the game's own German for the
// three unit names. A fourth key is the mod's Core dependency's: its German, which the text the file
// inherits lost while a dependency's layer was read in English alone, fills that cell too.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { confirmDialog, openTextPage, pressAction, rowTexts } from "./locGrid.js";

const FILE = "MasterTextFile.csv";

describe("SET-44", () => {
    before(async () => {
        await serverReady();
    });

    it("fills the empty and the blank cell and keeps the filled one", async () => {
        await openTextPage(FILE, undefined, "Fill Mod");
        await inNewestWebview(async () => {
            await browser.waitUntil(async () => (await rowTexts()).length === 4, {
                timeout: 60_000,
                timeoutMsg: `No four rows in ${FILE}: ${(await rowTexts()).join("; ")}`,
            });
            // A cell is read trimmed: the empty one and the one of blanks both read as nothing.
            expect(await rowTexts()).toEqual([
                "TEXT_UNIT_TIE_FIGHTER | TIE fighter | Mine",
                "TEXT_UNIT_ACCLAMATOR | Acclamator-class Cruiser | ",
                "TEXT_UNIT_CORELLIAN_CORVETTE | Corellian Corvette | ",
                "TEXT_FILL_FROM_CORE | From the core | ",
            ]);

            await pressAction("Fill language");
            const fromGame = await browser.$("//label[contains(@class,'choice')][.//span[normalize-space()='From the game']]//input");
            await fromGame.waitForExist({ timeout: 10_000, timeoutMsg: "The fill dialog offers no fill from the game" });
            await fromGame.click();
            const into: string = await browser.execute(
                () => document.querySelector<HTMLSelectElement>(".modal select")?.value ?? "",
            );
            expect(into).toBe("GERMAN");
            // The game's text arrives after the rows; the note counts once it is there.
            const note = (): Promise<string> =>
                browser.execute(() => document.querySelector(".modal .modal-note")?.textContent ?? "");
            await browser.waitUntil(async () => (await note()).startsWith("Fills "), {
                timeout: 60_000,
                timeoutMsg: `The fill counts nothing: ${await note()}`,
            });
            expect(await note()).toBe("Fills 3 empty cell(s). Existing GERMAN text is kept.");
            await confirmDialog("Fill");

            await browser.waitUntil(
                async () => (await rowTexts()).some((r) => r.endsWith("| Acclamator-Kreuzer")),
                { timeout: 10_000, timeoutMsg: `Nothing filled: ${(await rowTexts()).join("; ")}` },
            );
            expect(await rowTexts()).toEqual([
                "TEXT_UNIT_TIE_FIGHTER | TIE fighter | Mine",
                "TEXT_UNIT_ACCLAMATOR | Acclamator-class Cruiser | Acclamator-Kreuzer",
                "TEXT_UNIT_CORELLIAN_CORVETTE | Corellian Corvette | Corellianische Korvette",
                "TEXT_FILL_FROM_CORE | From the core | Aus dem Kern",
            ]);
        });
    });
});

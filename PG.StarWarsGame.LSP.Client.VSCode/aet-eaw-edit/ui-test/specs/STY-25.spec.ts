// STY-25 (#464): a story dialog script is read as the game reads it - one stream of words, in which a command
// takes the words after it wherever they stand, and a word that is no command drops the whole script.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { diagnosticsWhen, findingLines } from "./xmlEditor.js";

const scripts = "C:/temp/aet-test-STY-dialog/Data/Scripts/Story/";

describe("STY-25", () => {
    before(async () => {
        await serverReady();
    });

    it("names what the game skips, drops and reads differently", async () => {
        const all = await diagnosticsWhen(scripts + "Dialog_aet_findings.txt", (d) => d.length > 0);
        expect(findingLines(all)).toEqual([
            "1 aetswg-012-3000 'WAIT' comes before the first [CHAPTER n] header: The game adds it to no chapter and reads an invalid address.",
            "3 aetswg-003-0058 'SPEECH' is no number: WAIT reads it as 0.",
            "4 aetswg-002-0016 'CLEAR_TEXT' is no story dialog command: The game drops the whole script.",
            "6 aetswg-012-3012 The game skips this line as part of the comment on line 5.",
            "7 aetswg-003-0057 TEXTCOLOR reads '255' from line 8 as an argument.",
            "9 aetswg-003-0058 'x' reads as chapter 0.",
            "9 aetswg-006-0024 Chapter 0 is never played: The game plays its definition on line 2.",
            "11 aetswg-012-3000 '[CHAPTERS' is no keyword: The game reads a chapter header only as '[CHAPTER' and a number, and drops the whole script.",
            "12 aetswg-003-0057 WAIT has no argument before the end of the file: The game reads an argument that does not exist.",
        ]);
    });

    it("knows the game's commands, in any letter case", async () => {
        const clean = scripts + "Dialog_aet_clean.txt";
        await diagnosticsWhen(clean, () => true);
        // Longer than the script above took to get its findings.
        await browser.pause(5_000);
        expect(findingLines(await diagnosticsWhen(clean, () => true))).toEqual([]);
    });
});

// SET-40 (#386): what the Localisation Editor view offered, in the Mod Browser. A localisation file's context
// menu opens it as text, exports it to DAT and converts it - of a set of language files the one in the
// language it stands under - and a dependency's file offers only its text. The Text and Credits lists carry
// New localisation project and Set localisation project format. From the palette, Open as Text asks which file.
import fs from "node:fs";
import { browser, expect } from "@wdio/globals";
import { command, notification, pickQuickItem, quickPick, serverReady, tabLabels } from "../protocol.js";
import {
    openOutline,
    pickInPill,
    pillValue,
    pressPinRow,
    rail,
    railClick,
    railExpand,
    railMenu,
    railMenuOpen,
    railMenuPick,
    tableReady,
} from "./modBrowser.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";

const text = "C:\\temp\\aet-test-SET-actions\\Mod\\Data\\Text\\";
const SET = "mastertextfile.properties";
const CORE = "MasterTextFile_ENGLISH.properties";

/** Presses a button of the list's header by its tooltip. */
async function headerButton(title: string): Promise<void> {
    await (await browser.$(`header.crumbs button[title="${title}"]`)).click();
}

describe("SET-40", () => {
    before(async () => {
        await serverReady();
        await openOutline("Localisation");
        await inNewestWebview(async () => {
            await browser.waitUntil(async () => (await rail()).some((n) => n.label === "Text" && n.depth === 0), {
                timeout: 120_000,
                timeoutMsg: "The Localisation outline has no Text list",
            });
            await railClick("Text");
            await railExpand("ENGLISH", 1);
        });
    });

    it("lists the project's file before its dependency's beneath the language they share", async () => {
        await inNewestWebview(async () => {
            expect((await rail()).filter((n) => n.depth === 2).map((n) => n.label)).toEqual([SET, CORE]);
        });
    });

    // #381: a pin narrows the lists at the top. Beneath an entry it left rows out that its count still held.
    it("lists every file beneath a language, whatever Origin is pinned", async () => {
        await inNewestWebview(async () => {
            await pickInPill("Origin", ["Actions Mod"]);
            await pressPinRow("Origin");
            expect(await pillValue("Origin")).toBe("Actions Mod");
        });
        await closeAll();
        await openOutline("Localisation");
        await inNewestWebview(async () => {
            await tableReady();
            expect(await pillValue("Origin")).toBe("Actions Mod");
            await railExpand("ENGLISH", 1);
            await browser.pause(1000);
            expect((await rail()).filter((n) => n.depth === 2).map((n) => n.label)).toEqual([SET, CORE]);
            await pressPinRow("Origin");
            expect(await pillValue("Origin")).toBe("All origins");
        });
    });

    it("offers the file's actions on the project's file, and only its text on the dependency's", async () => {
        await inNewestWebview(async () => {
            const labels = async (file: string) => (await railMenu(file, 2)).map((item) => item.label);
            expect(await labels(SET)).toEqual([
                "Open",
                "Open as text",
                "Export to DAT",
                "Convert to another format...",
                "Copy name",
            ]);
            expect(await labels(CORE)).toEqual(["Open", "Open as text", "Copy name"]);
        });
    });

    // Export to DAT writes into the project, so the index changes: a menu opened next lost the file's actions.
    it("keeps the actions of an open menu while the index changes", async () => {
        const english = text + "MasterTextFile_ENGLISH.properties";
        const original = fs.readFileSync(english, "utf8");
        const shown = (): Promise<string[]> =>
            browser.execute(() =>
                Array.from(document.querySelectorAll('[role="menuitem"]')).map((m) => (m.firstChild?.textContent ?? "").trim()),
            );
        try {
            await inNewestWebview(async () => {
                await railMenuOpen(SET, 2);
                const before = await shown();
                expect(before).toContain("Export to DAT");
                fs.writeFileSync(english, original + "TEXT_SET40_ADDED=Added\n");
                // Watched over the seconds a change takes to reach the browser, not read once.
                for (let i = 0; i < 20; i++) {
                    await browser.pause(500);
                    expect(await shown()).toEqual(before);
                }
                await browser.keys("Escape");
            });
        } finally {
            fs.writeFileSync(english, original);
            await browser.pause(3_000);
        }
    });

    it("opens, exports and converts the file in the language it stands under", async () => {
        await inNewestWebview(async () => {
            await railMenuPick(SET, "Export to DAT", 2);
        });
        await notification((message) => /Exported \d+ DAT file/.test(message));
        expect(fs.readdirSync(text).some((f) => /\.dat$/i.test(f))).toBe(true);

        await inNewestWebview(async () => {
            await railMenuPick(SET, "Convert to another format...", 2);
        });
        expect((await quickPick()).title).toBe("Convert Localisation File");
        await browser.keys("Escape");

        // German after English: the set is one entry beneath each, and each stands for its own file.
        await inNewestWebview(async () => {
            await (await browser.$(`//nav[contains(@class,'rail')]//*[@aria-expanded='true'][.//span[text()='ENGLISH']]//span[contains(@class,'twisty')]`)).click();
            await railExpand("GERMAN", 1);
            await railMenuPick(SET, "Open as text", 2);
        });
        await browser.waitUntil(async () => (await tabLabels()).some((t) => t.startsWith("MasterTextFile_GERMAN.properties")), {
            timeout: 15_000,
            timeoutMsg: "The German file did not open as text",
        });
    });

    it("makes a project and sets its format from the list", async () => {
        await openOutline("Localisation");
        await inNewestWebview(async () => {
            await headerButton("New localisation project");
        });
        expect((await quickPick()).placeholder).toBe("Create a localisation project");
        await browser.keys("Escape");

        await inNewestWebview(async () => {
            await headerButton("Set localisation project format");
        });
        expect((await quickPick()).title).toBe("Set Localisation Project Format");
        await browser.keys("Escape");
    });

    it("asks which file when Open as Text is run from the palette", async () => {
        await command("aet-eaw-edit.lsp.openLocalisationAsText");
        const asked = await quickPick();
        expect(asked.placeholder).toBe("Open which localisation file as text?");
        expect(asked.rows.map((r) => r.label)).toContain("MasterTextFile_ENGLISH.properties");
        await pickQuickItem("MasterTextFile_ENGLISH.properties");
        await browser.waitUntil(async () => (await tabLabels()).some((t) => t.startsWith("MasterTextFile_ENGLISH.properties")), {
            timeout: 15_000,
            timeoutMsg: "The picked file did not open",
        });
    });
});

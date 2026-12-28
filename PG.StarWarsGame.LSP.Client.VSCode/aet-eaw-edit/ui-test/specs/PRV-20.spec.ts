// PRV-20: the Mod Browser view's outlines, as the server names them, open one panel; its lists open with as many rows as the
// setting aet-eaw-edit.editors.modBrowserMaxRows says, Load more adds as many, and Load all asks for the rest (#378).
import fs from "node:fs";
import path from "node:path";
import { browser, expect } from "@wdio/globals";
import { client } from "../paths.js";
import { serverReady, settingsFound, tabLabels, viewIconColours, viewIconGlyphs, viewItems } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import {
    columns,
    foot,
    footButtons,
    MAX_ROWS,
    openOutline,
    RAIL,
    rail,
    railChildren,
    railClick,
    railExpand,
    reveal,
    rows,
    search,
    selectRow,
    setMaxRows,
    tableReady,
} from "./modBrowser.js";

/** How many rows a list opens with unless the setting says otherwise. */
const DEFAULT_ROWS = 5_000;

const size = (list: { count: string }): number => Number(list.count.replace(/\D/g, ""));

/** The foot of a list with no column filter. */
const showing = (loaded: number, total: number): string =>
    `Showing ${loaded.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}`;

/** Waits until the foot reads that many rows. Run inside the panel. */
async function footReads(loaded: number, total: number): Promise<void> {
    await browser.waitUntil(async () => (await foot()).text === showing(loaded, total), {
        timeout: 60_000,
        timeoutMsg: `The foot did not read '${showing(loaded, total)}'`,
    });
}

/** The outline's longest list, but for one by its label. Run inside the panel. */
async function longestList(except?: string): Promise<{ label: string; count: string }> {
    const lists = (await rail()).filter(
        (n) => n.depth === 0 && !n.label.endsWith(" more") && !n.inert && n.label !== except,
    );
    return lists.reduce((a, b) => (size(b) > size(a) ? b : a));
}

const browserTabs = async (): Promise<string[]> => (await tabLabels()).filter((t) => t.startsWith("Mod Browser"));

/** How the rail draws the first row a predicate on its label picks: its height, colour and font weight. */
const drawn = (label: string, depth: number): Promise<{ height: number; colour: string; weight: string } | null> =>
    browser.execute(
        (wanted: string, at: number) => {
            const row = Array.from(document.querySelectorAll<HTMLElement>('nav.rail [role="treeitem"]')).find(
                (n) =>
                    n.querySelectorAll(".guide").length === at &&
                    (n.querySelector(".label")?.textContent ?? "").trim().endsWith(wanted),
            );
            if (!row) return null;
            const style = getComputedStyle(row);
            return { height: row.offsetHeight, colour: style.color, weight: style.fontWeight };
        },
        label,
        depth,
    );

describe("PRV-20", () => {
    before(async () => {
        await serverReady();
    });

    after(async () => {
        await setMaxRows("default");
    });

    it("lists the server's outlines and declares no feature flag", async () => {
        expect(await viewItems("Mod Browser")).toEqual(["Game Data", "Story", "Scripts", "Assets", "Localisation", "Schema"]);
        const manifest = JSON.parse(fs.readFileSync(path.join(client, "package.json"), "utf8"));
        const keys = manifest.contributes.configuration.flatMap((c: any) => Object.keys(c.properties ?? {}));
        expect(keys).not.toContain("aet-eaw-edit.features.tools.modBrowser");
    });

    // VS Code paints an icon named for a code symbol in that symbol's colour, so two of the six stood out.
    it("draws every outline's icon in one colour", async () => {
        const colours = await viewIconColours("Mod Browser");
        expect(colours).toHaveLength(6);
        expect([...new Set(colours)]).toHaveLength(1);
    });

    // The outlines' icons are glyphs of the extension's own font, which VS Code paints in the theme's icon colour.
    it("draws every outline's icon from the extension's own font", async () => {
        const glyphs = await viewIconGlyphs("Mod Browser");
        expect(glyphs.map((g) => g.icon)).toEqual(
            ["game-data", "story", "scripts", "assets", "localisation", "schema"].map((id) => `aet-eaw-edit-${id}`),
        );
        expect(glyphs.map((g) => g.content)).toEqual(["\uE000", "\uE001", "\uE002", "\uE003", "\uE004", "\uE005"].map((c) => `"${c}"`));
        expect([...new Set(glyphs.map((g) => g.family))]).toHaveLength(1);
        expect(glyphs[0].family).not.toMatch(/codicon/);
    });

    it("opens one panel on Game Data and pages the game objects", async () => {
        await setMaxRows(200);
        // First: the paging below loads every row, and leaves no more row to look at.
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await tableReady();
            await railClick("Game Objects");
            await tableReady();
            const list = await drawn("Game Objects", 0);
            // The more row ends the list's rows, out of view: the rail draws only the rows in view.
            await reveal(RAIL, "//nav[contains(@class,'rail')]//*[@role='treeitem'][contains(@class,'more')]");
            const more = await drawn(" more", 1);
            expect(list).toMatchObject({ height: 32, weight: "600" });
            // A list's more row is a row, not a second band (#497).
            expect(more).toMatchObject({ height: 24 });
            expect(more?.weight).not.toBe("600");
            expect(more?.colour).not.toBe(list?.colour);
        });

        await openOutline("Game Data");
        await browser.waitUntil(async () => (await browserTabs()).length === 1, { timeout: 30_000 });
        expect(await browserTabs()).toEqual(["Mod Browser - Empire at War - Vanilla"]);

        await inNewestWebview(async () => {
            await tableReady();
            await railClick("Game Objects");
            await tableReady();
            expect(await columns()).toEqual(["Name", "Type", "Behaves like", "Affiliation", "Origin"]);

            const lists = (await rail()).filter((n) => n.depth === 0 && !n.label.endsWith(" more"));
            expect(lists.length).toBeGreaterThan(5);
            expect(lists.every((n) => n.icon)).toBe(true);

            let shown = await foot();
            const total = Number(/of ([\d,]+)/.exec(shown.text)![1].replace(/,/g, ""));
            expect(shown.text).toBe(`Showing 200 of ${total.toLocaleString("en-US")}`);
            let count = 200;
            while (!shown.more.disabled) {
                await (await browser.$("button=Load more")).click();
                count = Math.min(count + 200, total);
                await browser.waitUntil(async () => (await rows()).length === count, {
                    timeout: 30_000,
                    timeoutMsg: `Load more did not reach ${count} rows`,
                });
                shown = await foot();
            }
            expect(shown.more.title).toBe("Everything is loaded");
            const names = (await rows()).map((r) => r.cells[0]);
            expect(names.length).toBe(total);
            expect(new Set(names.map((n) => n.toUpperCase())).size).toBe(names.length);

            // An empty list in Relations is disabled, and not drawn like the live one beside it (#497).
            await search("Nebulon_B_Frigate");
            await selectRow("Nebulon_B_Frigate");
            await railExpand("Nebulon_B_Frigate", 1);
            await railExpand("Relations", 2);
            const folded = await railChildren("Relations");
            expect(folded.find((n) => n.label === "Overrides")).toMatchObject({ inert: true });
            expect(folded.find((n) => n.label === "References")).toMatchObject({ inert: false });
            expect((await drawn("Overrides", 3))?.colour).not.toBe((await drawn("References", 3))?.colour);
        });
    });

    it("draws what an entry's Relations hold as live rows, and only what is empty as disabled", async () => {
        await setMaxRows("default");
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await tableReady();
            await railClick("Game Objects");
            await search("Attacker Entry Position");
            await selectRow("Attacker Entry Position");
            await railExpand("Attacker Entry Position", 1);
            await railExpand("Relations", 2);
            const ink = await browser.execute(() => getComputedStyle(document.querySelector("nav.rail")!).color);
            const held = await railChildren("Relations");
            expect(held.filter((n) => !n.inert).map((n) => n.label)).toEqual(expect.arrayContaining(["References", "Referenced objects"]));
            expect((await drawn("Relations", 2))?.colour).toBe(ink);
            for (const list of held) {
                const { colour } = (await drawn(list.label, 3))!;
                expect({ label: list.label, live: colour === ink }).toEqual({ label: list.label, live: !list.inert });
            }
            await search("");
        });
    });

    it("opens a list with the setting's rows and loads everything it holds at once", async () => {
        await setMaxRows("default");
        await openOutline("Assets");
        await inNewestWebview(async () => {
            await tableReady();
            // More rows than the setting's default.
            const longest = await longestList();
            const total = size(longest);
            expect(total).toBeGreaterThan(DEFAULT_ROWS);
            await railClick(longest.label);
            await footReads(DEFAULT_ROWS, total);
            expect((await foot()).all).toEqual({ disabled: false, title: "" });

            await (await browser.$("button=Load all")).click();
            await footReads(total, total);
            expect((await rows()).length).toBe(total);
            expect((await foot()).all).toEqual({ disabled: true, title: "Everything is loaded" });
            expect((await foot()).more).toEqual({ disabled: true, title: "Everything is loaded" });
        });
    });

    it("loads by the setting's most rows, in the open panel, and whole without Load more once it is emptied", async () => {
        await setMaxRows("default");
        await openOutline("Game Data");
        let total = 0;
        await inNewestWebview(async () => {
            await tableReady();
            total = size((await rail()).find((n) => n.depth === 0 && n.label === "Game Objects")!);
            await railClick("Game Objects");
            await footReads(Math.min(DEFAULT_ROWS, total), total);
            expect(await footButtons()).toEqual(["Load more", "Load all"]);
        });

        await setMaxRows(50);
        await inNewestWebview(async () => {
            await footReads(50, total);
            await (await browser.$("button=Load more")).click();
            await footReads(100, total);
        });

        await setMaxRows(null);
        await inNewestWebview(async () => {
            await footReads(total, total);
            expect((await rows()).length).toBe(total);
            expect(await footButtons()).toEqual([]);
            // Another list opens whole as well.
            const other = await longestList("Game Objects");
            expect(size(other)).toBeGreaterThan(200);
            await railClick(other.label);
            await footReads(size(other), size(other));
            await railClick("Game Objects");
            await footReads(total, total);
        });

        await setMaxRows("default");
        await inNewestWebview(async () => {
            await browser.waitUntil(async () => (await footButtons()).length > 0, {
                timeout: 30_000,
                timeoutMsg: "The default did not bring the buttons back",
            });
            await footReads(Math.min(DEFAULT_ROWS, total), total);
            expect(await footButtons()).toEqual(["Load more", "Load all"]);
        });
    });

    it("is emptied by clearing the setting's box on the settings page", async () => {
        await setMaxRows("default");
        expect(await settingsFound(`@id:${MAX_ROWS}`)).toBe(1);
        const box = await browser.$(".settings-editor .setting-item .setting-item-control input");
        await box.waitForExist({ timeout: 30_000 });
        expect(await box.getValue()).toBe("5000");
        await box.click();
        await browser.keys(["Control", "a"]);
        await browser.keys("Backspace");
        // By get: inspect leaves a stored null out.
        const stored = (): Promise<string> =>
            browser.executeWorkbench(
                (vscode, key: string) => String(vscode.workspace.getConfiguration().get(key)),
                MAX_ROWS,
            );
        await browser.waitUntil(async () => (await stored()) === "null", {
            timeout: 20_000,
            timeoutMsg: "The cleared box did not store the empty value",
        });
        await setMaxRows("default");
    });

    it("reuses the panel for another outline", async () => {
        for (const outline of ["Assets", "Scripts", "Schema"] as const) {
            await openOutline(outline);
            await browser.pause(1_000);
            expect(await browserTabs()).toEqual(["Mod Browser - Empire at War - Vanilla"]);
        }
    });

    // Each list is drawn with the icon of the type it lists; the ones no icon set held whole are glyphs
    // of the extension's own font (aet-).
    it("draws each list with the icon of the type it lists", async () => {
        const icons = async (outline: "Game Data" | "Assets"): Promise<Record<string, string>> => {
            await openOutline(outline);
            let found: Record<string, string> = {};
            await inNewestWebview(async () => {
                await browser.pause(2_000);
                found = await browser.executeAsync((done: (rows: Record<string, string>) => void) => {
                    const nav = document.querySelector<HTMLElement>("nav.rail")!;
                    const seen: Record<string, string> = {};
                    const read = (): void => {
                        for (const row of Array.from(nav.querySelectorAll<HTMLElement>('[role="treeitem"][aria-level="1"]'))) {
                            const svg = row.querySelector(".node-icon svg");
                            const icon = Array.from(svg?.classList ?? []).find((c) => c.startsWith("tabler-icon-"));
                            seen[(row.querySelector(".label")?.textContent ?? "").trim()] = icon?.slice("tabler-icon-".length) ?? "";
                        }
                    };
                    nav.scrollTop = 0;
                    const step = (): void => {
                        read();
                        if (nav.scrollTop + nav.clientHeight >= nav.scrollHeight - 1) {
                            done(seen);
                            return;
                        }
                        nav.scrollTop += nav.clientHeight - 40;
                        setTimeout(step, 150);
                    };
                    setTimeout(step, 150);
                });
            });
            return found;
        };
        expect(await icons("Game Data")).toMatchObject({
            "Game Objects": "aet-game-objects",
            Faction: "aet-faction",
            HeroClashType: "aet-hero-clash",
            SFXEvent: "speakerphone",
            TerrainDecalFX: "footsteps",
            WeatherPattern: "aet-weather",
        });
        expect(await icons("Assets")).toMatchObject({
            Models: "shape",
            "Particle Systems": "aet-particles",
            Animations: "run",
            Audio: "music",
        });
    });
});

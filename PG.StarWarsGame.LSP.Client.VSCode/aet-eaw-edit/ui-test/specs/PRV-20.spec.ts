// PRV-20: the Mod Browser view's outlines, as the server names them, open one panel; its table pages 200 rows at a time.
import fs from "node:fs";
import path from "node:path";
import { browser, expect } from "@wdio/globals";
import { client } from "../paths.js";
import { serverReady, tabLabels, viewItems } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { columns, foot, openOutline, rail, railChildren, railClick, railExpand, rows, search, selectRow, tableReady } from "./modBrowser.js";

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

    it("lists the server's outlines and declares no feature flag", async () => {
        expect(await viewItems("Mod Browser")).toEqual(["Game Data", "Assets", "Scripts", "Schema", "Localisation", "Story"]);
        const manifest = JSON.parse(fs.readFileSync(path.join(client, "package.json"), "utf8"));
        const keys = manifest.contributes.configuration.flatMap((c: any) => Object.keys(c.properties ?? {}));
        expect(keys).not.toContain("aet-eaw-edit.features.tools.modBrowser");
    });

    it("opens one panel on Game Data and pages the game objects", async () => {
        // First: the paging below loads every row, and leaves no more row to look at.
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await tableReady();
            await railClick("Game Objects");
            await tableReady();
            const list = await drawn("Game Objects", 0);
            const more = await drawn(" more", 1);
            expect(list).toMatchObject({ height: 32, weight: "600" });
            // A list's more row is a row, not a second band (#497).
            expect(more).toMatchObject({ height: 24 });
            expect(more?.weight).not.toBe("600");
            expect(more?.colour).not.toBe(list?.colour);
        });

        await openOutline("Game Data");
        await browser.waitUntil(async () => (await browserTabs()).length === 1, { timeout: 30_000 });
        expect(await browserTabs()).toEqual(["Mod Browser"]);

        await inNewestWebview(async () => {
            await tableReady();
            await railClick("Game Objects");
            await tableReady();
            expect(await columns()).toEqual(["Name", "Type", "Behaves like", "Origin"]);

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

    it("reuses the panel for another outline", async () => {
        for (const outline of ["Assets", "Scripts", "Schema"] as const) {
            await openOutline(outline);
            await browser.pause(1_000);
            expect(await browserTabs()).toEqual(["Mod Browser"]);
        }
    });
});

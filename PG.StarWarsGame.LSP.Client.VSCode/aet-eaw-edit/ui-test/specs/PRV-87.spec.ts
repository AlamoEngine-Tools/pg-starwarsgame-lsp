// PRV-87: the Localisation and Story outlines (#384) - the view lists the outlines the server names, a
// localisation file's list opens as the grid, and a campaign's list names its factions with their battles
// beneath. Runs on the vanilla FoC workspace, which ships text files and one story campaign.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { columns as gridColumns, footer as gridFooter } from "./locGrid.js";
import { columns, openOutline, rail, railClick, railExpand, rows, selectRow, tableReady } from "./modBrowser.js";

const CAMPAIGN = "Full_Story_Campaign_Underworld";

/** The rail's top-level list whose name matches, as the rail spells it. */
async function topList(name: RegExp): Promise<string> {
    let label: string | undefined;
    await browser.waitUntil(
        async () => {
            label = (await rail()).find((n) => n.depth === 0 && name.test(n.label))?.label;
            return label !== undefined;
        },
        { timeout: 60_000, timeoutMsg: `The rail lists nothing matching ${name}` },
    );
    return label as string;
}

describe("PRV-87", () => {
    before(async () => {
        await serverReady();
    });

    it("opens a localisation file's list as the grid", async () => {
        await openOutline("Localisation");
        await inNewestWebview(async () => {
            await railClick(await topList(/^mastertextfile_english\.dat$/i));

            // The grid, inside the browser's own tab: a key column and the file's one language.
            expect(await gridColumns()).toEqual(["Key", "ENGLISH"]);
            // The grid is the page's one table: the browser's own table of rows is not drawn beside it.
            expect(
                await browser.execute(() =>
                    Array.from(document.querySelectorAll("table.data-table")).map((t) => t.closest(".grid-frame") !== null),
                ),
            ).toEqual([true]);
            await browser.waitUntil(async () => (await gridFooter()) !== "", {
                timeout: 60_000,
                timeoutMsg: "The grid's footer counts nothing",
            });
        });
    });

    it("lists a campaign's factions, and a faction's battles beneath it", async () => {
        await openOutline("Story");
        await inNewestWebview(async () => {
            await tableReady();
            await railClick(await topList(new RegExp(`^${CAMPAIGN}$`, "i")));
            await tableReady();

            expect(await columns()).toEqual(["Name", "Origin"]);
            expect((await rows()).map((r) => r.cells[0])).toContain("Underworld");

            await selectRow("Underworld");
            await railExpand("Underworld", 1);
            await railClick("Battles", 2);
            await tableReady();
            expect(await columns()).toEqual(["Name", "Origin"]);
            expect((await rows()).length).toBeGreaterThan(0);
        });
    });
});

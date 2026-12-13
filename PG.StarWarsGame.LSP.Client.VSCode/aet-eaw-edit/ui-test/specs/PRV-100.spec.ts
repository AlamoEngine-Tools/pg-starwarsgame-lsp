// PRV-100: arranging a preview page (#347) - the Unit page's tiles hidden, moved, put on fewer columns and given a
// spacer, kept for every entry of the page, and reset to the default. A story's page is arranged the same way.
import { browser, expect } from "@wdio/globals";
import { command, serverReady } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { entryHead, openOutline, openRow, panels, railClick, search, selectRow, tableReady } from "./modBrowser.js";

/** The ten tiles of the Unit page's default, in the order the page holds them. */
const UNIT_PAGE = [
    "Header",
    "Problems",
    "Encyclopedia",
    "Relations",
    "References",
    "Models",
    "Active abilities",
    "Hardpoints",
    "SFX Events",
    "Passive abilities",
];

async function press(label: string): Promise<void> {
    await (await browser.$(`button[aria-label="${label}"]`)).click();
}

/** A button of the arrange panel by the words it shows. */
function panelButton(words: string) {
    return browser.$(`//aside[@aria-label='Arrange tiles']//button[contains(., '${words}')]`);
}

/** A row of Add tile by the tile it adds. */
function addRow(name: string) {
    return browser.$(
        `//aside[@aria-label='Arrange tiles']//button[contains(@class,'arrange-add-row')][.//span[@class='arrange-add-name' and text()='${name}']]`,
    );
}

async function tileRow(name: string): Promise<string> {
    return browser.execute(
        (n) => (document.querySelector(`section.preview section.panel[aria-label="${n}"]`) as HTMLElement | null)?.style.gridRow ?? "",
        name,
    );
}

async function waitFor(check: () => Promise<boolean>, what: string): Promise<void> {
    await browser.waitUntil(check, { timeout: 30_000, timeoutMsg: what });
}

async function open(name: string): Promise<void> {
    await railClick("Game Objects");
    await tableReady();
    await search(name);
    await selectRow(name);
    await openRow(name);
    expect((await entryHead()).title).toBe(name);
}

describe("PRV-100", () => {
    before(async () => {
        await serverReady();
    });

    it("arranges the Unit page for every unit, and resets it", async () => {
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await tableReady();
            await open("Nebulon_B_Frigate");
            expect(await panels()).toEqual(UNIT_PAGE);

            await press("Arrange tiles");
            await (await browser.$("aside.arrange-panel")).waitForExist({ timeout: 30_000 });
            expect(await (await browser.$(".crumbs .arranging-note")).getText()).toBe("Arranging - Unit page");
            expect(await (await panelButton("Reset to default")).isEnabled()).toBe(false);
            expect(await (await addRow("Passive abilities")).isEnabled()).toBe(false);

            // Hidden: out of the grid, offered by Add tile again, and the page now has a saved layout.
            await press("Hide tile - Passive abilities");
            await waitFor(async () => !(await panels()).includes("Passive abilities"), "Passive abilities stayed");
            await waitFor(async () => (await addRow("Passive abilities")).isEnabled(), "Add tile kept Passive abilities shown");
            expect(await (await panelButton("Reset to default")).isEnabled()).toBe(true);

            // Moved a cell down by its grip, into the cells the hidden tile freed under it.
            const grip = await browser.$('button[aria-label="Move - Active abilities"]');
            await browser.execute((el) => (el as unknown as HTMLElement).focus(), grip);
            await browser.keys("ArrowDown");
            await waitFor(async () => (await tileRow("Active abilities")) === "9 / span 2", "Active abilities did not move");

            // Fewer columns: every tile placed again on two.
            await press("Fewer columns");
            await waitFor(
                async () =>
                    browser.execute(() =>
                        (document.querySelector(".layout-grid.arranging") as HTMLElement | null)?.style.gridTemplateColumns.startsWith("repeat(2,") ?? false,
                    ),
                "The grid kept three columns",
            );

            await (await addRow("Spacer")).click();
            await waitFor(async () => (await panels()).includes("Spacer"), "No spacer was added");

            await (await panelButton("Done")).click();
            await waitFor(async () => !(await browser.$("aside.arrange-panel").isExisting()), "The arrange panel stayed");
            // A spacer only takes cells; the hidden tile stays hidden.
            expect(await panels()).toEqual(UNIT_PAGE.filter((p) => p !== "Passive abilities"));

            // The layout is the page's: another unit has it too.
            await open("Alliance_Assault_Frigate");
            await waitFor(async () => (await panels()).length === UNIT_PAGE.length - 1, "Another unit's page differs");
            expect(await panels()).not.toContain("Passive abilities");

            await press("Arrange tiles");
            await (await panelButton("Reset to default")).click();
            // The default again: its ten tiles, the spacer gone with the saved layout.
            await waitFor(
                async () => JSON.stringify(await panels()) === JSON.stringify(UNIT_PAGE),
                "Reset did not bring the default back",
            );
            await waitFor(async () => !(await (await panelButton("Reset to default")).isEnabled()), "Reset stayed enabled");
        });
    });

    it("arranges a story's page like any other", async () => {
        await command("aet-eaw-edit.lsp.openStoryGraph", { campaignName: "Full_Story_Campaign_Empire", factionName: "Empire" });
        await inNewestWebview(async () => {
            await waitFor(async () => (await panels()).includes("Battles"), "The story's page did not open");
            expect(await panels()).toEqual(["Header", "Plot Files", "Battles"]);

            await press("Arrange tiles");
            await (await browser.$("aside.arrange-panel")).waitForExist({ timeout: 30_000 });
            expect(await (await browser.$(".crumbs .arranging-note")).getText()).toBe("Arranging - Story page");
            await press("Hide tile - Plot Files");
            await waitFor(async () => !(await panels()).includes("Plot Files"), "Plot Files stayed");

            await (await panelButton("Reset to default")).click();
            await waitFor(
                async () => JSON.stringify(await panels()) === JSON.stringify(["Header", "Plot Files", "Battles"]),
                "Reset did not bring the story's default back",
            );
        });
    });
});

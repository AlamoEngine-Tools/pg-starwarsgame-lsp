// PRV-87: the Localisation and Story outlines (#386, #497) - Text and Credits list their languages, each with
// its files, a language of one file opens that file as the grid, and the Story outline is the Campaign list by campaign set, in the shape the Campaign Editor view had: a set
// says what it holds, a campaign under it is named by the faction it is played as and lists its stories in its
// own place, each as its faction with who plays it, and a story lists its plot files, battles and script in its.
// On top of that shape: a campaign's map with its planets, a plot file's events with what each waits for and
// names, and the same story reached through its faction. Game Data lists none of a story's events. A story
// opens as a preview page like every entry, and an action on that page opens its graph proper (#385). A
// kind's list shows the same columns at the top as beneath an entry: a trade route with its two ends. The
// commands that opened the localisation editor and the story graph land on the file's page and the story's
// page in the Mod Browser (#386).
// Runs on the vanilla FoC workspace, which ships text files and one story campaign.
import { browser, expect } from "@wdio/globals";
import { command, pickQuickItem, quickPick, serverReady, tabLabels } from "../protocol.js";
import { closeAll, graphLoaded, inNewestWebview } from "./storyGraph.js";
import { columns as gridColumns, footer as gridFooter } from "./locGrid.js";
import {
    actions,
    columns,
    openOutline,
    panels,
    rail,
    railClick,
    railDoubleClick,
    railExpand,
    railMenuPick,
    rows,
    search,
    selectRow,
    tableReady,
    tabs,
} from "./modBrowser.js";

const CAMPAIGN = "Full_Story_Campaign_Underworld";
const SET = "Underworld_Story_Campaign";
const FACTION = "Underworld";

/**
 * What the rail node of a name at a depth holds, by name, once it holds all of what is waited for. By
 * depth too: the campaign, played as the Underworld, and that faction beneath it carry one name.
 */
async function holds(label: string, depth: number, ...awaited: string[]): Promise<string[]> {
    let labels: string[] = [];
    await browser.waitUntil(
        async () => {
            const nodes = await rail();
            const at = nodes.findIndex((n) => n.label === label && n.depth === depth);
            const end = nodes.findIndex((n, i) => i > at && n.depth <= depth);
            labels =
                at < 0
                    ? []
                    : nodes
                          .slice(at + 1, end < 0 ? undefined : end)
                          .filter((n) => n.depth === depth + 1)
                          .map((n) => n.label);
            return awaited.every((a) => labels.includes(a));
        },
        { timeout: 60_000, timeoutMsg: `'${label}' at ${depth} does not hold ${awaited.join(", ")}: ${labels.join(", ")}` },
    );
    return labels;
}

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

    it("lists the texts' and the credits' languages, and opens a language's file as the grid", async () => {
        await openOutline("Localisation");
        await inNewestWebview(async () => {
            await topList(/^Text$/);
            expect((await rail()).filter((n) => n.depth === 0).map((n) => n.label)).toEqual(["Text", "Credits"]);
            await railClick("Text");
            await tableReady();
            // A row a language, once, with its files; no row per key.
            expect(await columns()).toEqual(["Name", "Files", "Origin"]);
            const english = (await rows()).filter((r) => r.cells[0] === "ENGLISH");
            expect(english).toHaveLength(1);
            expect(english[0].cells[1]).toMatch(/^mastertextfile_english\.dat$/i);

            // The file stands beneath its language. The language has no other, so it opens that file.
            await railExpand("ENGLISH", 1);
            expect((await holds("ENGLISH", 1)).map((l) => l.toLowerCase())).toEqual(["mastertextfile_english.dat"]);
            await railDoubleClick("ENGLISH", 1);

            // The grid, inside the browser's own tab: a key column and the file's one language.
            expect(await gridColumns()).toEqual(["Key", "ENGLISH"]);
            expect((await tabs()).find((t) => t.on)?.name.toLowerCase()).toBe("mastertextfile_english.dat");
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

    it("lists a campaign's stories in its place, each as its faction, with the story's content in its", async () => {
        await openOutline("Story");
        await inNewestWebview(async () => {
            await tableReady();
            // The Story outline is the Campaign list of Game Data, each campaign under its set.
            expect((await rail()).filter((n) => n.depth === 0).map((n) => n.label)).toEqual(["Campaign"]);
            expect(await columns()).toEqual(["Name", "Played as", "Set", "Origin"]);
            expect((await rows()).find((r) => r.cells[0] === CAMPAIGN)?.cells.slice(1, 3)).toEqual([FACTION, SET]);
            // A set says what it holds, as the campaign view did: one campaign with a side per faction.
            expect((await rail()).find((n) => n.label === SET && n.depth === 1)?.count).toBe("1 faction");

            await railExpand(SET, 1);
            // Under its set the campaign is named by the faction it is played as.
            await railExpand(FACTION, 2);
            // Its stories are listed in its own place, first, each as its faction: no node between. Its plot
            // manifest is no Lua script of its.
            const held = await holds(FACTION, 2, FACTION, "Campaign Map");
            expect(held.slice(0, 2)).toEqual([FACTION, "Campaign Map"]);
            // Its dossier first; what every entry has - what refers to it, what it replaces - folded last.
            expect(held[held.length - 1]).toBe("Relations");
            expect(held).not.toContain("Factions");
            expect(held).not.toContain("Lua Script");
            // The story says who plays its faction in this campaign, and hints at the manifest it is written in.
            expect((await rail()).find((n) => n.label === FACTION && n.depth === 3)?.title).toMatch(
                /^Underworld - Player, AI - ScriptableHuman\n.+\.xml$/i,
            );

            await railExpand(FACTION, 3);
            // What the story holds is listed in its place too - its plot files, its battles, its script - and
            // what its events name stays folded in lists.
            const content = await holds(FACTION, 3, "Flags", "Notifications", "AI Triggers");
            expect(content.slice(-3)).toEqual(["Flags", "Notifications", "AI Triggers"]);
            expect(content.length).toBeGreaterThan(3);
            expect(content[0]).toMatch(/\.xml$/i);
            for (const gone of ["Story", "Plot Files", "Battles", "Lua Script"]) {
                expect(content).not.toContain(gone);
            }
        });
    });

    it("holds a campaign's planets in its map, each with the campaign's routes and forces there", async () => {
        await openOutline("Story");
        await inNewestWebview(async () => {
            await tableReady();
            await railExpand("Campaign Map", 3);
            expect(await holds("Campaign Map", 3, "Planets", "Trade Routes")).toEqual(["Planets", "Trade Routes"]);
            await railClick("Planets", 4);
            await tableReady();
            expect((await rows()).length).toBe(32);

            await selectRow("Hoth");
            expect(await holds("Hoth", 5, "Trade Routes", "Starting Forces")).toEqual(
                expect.arrayContaining(["Trade Routes", "Starting Forces"]),
            );
            await railClick("Trade Routes", 6);
            await tableReady();
            // A route by its two ends, as the Trade Routes list of Game Data shows it.
            expect(await columns()).toEqual(["Name", "Ends", "Origin"]);
            expect((await rows()).map((r) => r.cells.slice(0, 2))).toEqual([["Mustafar_Hoth", "Mustafar - Hoth"]]);
            await railClick("Starting Forces", 6);
            await tableReady();
            // A unit as every game object is listed, with its count and faction among the planet's forces.
            expect(await columns()).toEqual(["Name", "Count", "Faction", "Type", "Behaves like", "Affiliation", "Origin"]);
            expect((await rows()).find((r) => r.cells[0] === "Rebel_Infantry_Squad")?.cells.slice(1, 3)).toEqual(["2", "Rebel"]);
        });
    });

    it("holds a story's plot files, a plot file's events, and what an event waits for and names", async () => {
        await openOutline("Story");
        await inNewestWebview(async () => {
            await tableReady();
            // The story is still unfolded beneath its campaign, as the walk above left it: its first row is
            // its first plot file.
            const plot = (await holds(FACTION, 3, "Flags"))[0];
            expect(plot).toMatch(/\.xml$/i);

            await railExpand(plot, 4);
            expect(await holds(plot, 4, "Events")).toEqual(["Events"]);
            await railClick("Events", 5);
            await tableReady();
            // An event by what it listens for and what it does.
            expect(await columns()).toEqual(["Name", "Type", "Reward", "Origin"]);
            const first = (await rows())[0].cells;
            expect(first[1]).toMatch(/^STORY_/);

            await selectRow(first[0]);
            // Every one a reference: each row starts a dossier of its own.
            expect(await holds(first[0], 6, "Waits for", "Waited for by", "Relations")).toEqual([
                "Waits for",
                "Waited for by",
                "Flags",
                "Notifications",
                "AI Triggers",
                "Relations",
            ]);
            // The objects it names are folded with what every entry has.
            await railExpand("Relations", 7);
            expect(await holds("Relations", 7, "Referenced objects")).toContain("Referenced objects");

            // Going to a file from the tree: the editor opens it over the browser.
            await railMenuPick(plot, "Go to definition", 4);
        });

        // Back in the browser the tree is as it was drilled down. Opening a file changes the index, and what
        // the rail shows is asked for again in its place - it used to be dropped, which folded the tree.
        await openOutline("Story");
        await inNewestWebview(async () => {
            await browser.pause(3_000);
            const content = await holds(FACTION, 3, "Flags");
            expect(content[0]).toMatch(/\.xml$/i);
            expect(await holds(content[0], 4, "Events")).toEqual(["Events"]);
        });
    });

    it("opens a story as a preview page, whose action opens the graph proper", async () => {
        await openOutline("Story");
        await inNewestWebview(async () => {
            await tableReady();
            // The story is still unfolded beneath its campaign. Opened, it is a preview page in the tab every
            // entry opens in - not kept, and nothing of the graph in it.
            await railDoubleClick(FACTION, 3);
            await browser.waitUntil(async () => (await tabs()).some((t) => t.on && t.name === `${FACTION} - ${CAMPAIGN}`), {
                timeout: 30_000,
                timeoutMsg: "No tab came forward for the story",
            });
            expect((await tabs()).find((t) => t.on)?.unpinned).toBe(true);
            const tiles = await actions();
            expect(await panels()).toEqual(expect.arrayContaining(["Header", "Plot Files", "Battles"]));
            expect(await browser.execute(() => document.querySelector(".minimap") !== null)).toBe(false);

            // The graph is an action of the entry, beside going to its plot manifest.
            expect(tiles.find((t) => t.label === "Go to definition")?.disabled).toBe(false);
            expect(tiles.find((t) => t.label === "Open story graph")?.disabled).toBe(false);
        });

        // Going to the definition from the page opens the plot manifest the story is written in.
        const manifest = await inNewestWebview(async () => {
            const hint = (await rail()).find((n) => n.label === FACTION && n.depth === 3)?.title ?? "";
            await (await browser.$('nav.preview-actions .dock-tile[title="Go to definition"]')).click();
            return hint.split("\n")[1];
        });
        expect(manifest).toMatch(/\.xml$/i);
        await browser.waitUntil(
            async () => {
                const open = await browser.executeWorkbench((vscode) => vscode.window.activeTextEditor?.document.fileName ?? "");
                return (open as string).toLowerCase().endsWith(`\\${manifest.toLowerCase()}`);
            },
            { timeout: 30_000, timeoutMsg: `The page did not open ${manifest}` },
        );

        await openOutline("Story");
        await inNewestWebview(async () => {
            expect((await tabs()).find((t) => t.on)?.name).toBe(`${FACTION} - ${CAMPAIGN}`);
            await (await browser.$('nav.preview-actions .dock-tile[title="Open story graph"]')).click();
        });

        // The graph proper: a panel of its own, as the campaign view opened it.
        await inNewestWebview(async () => {
            await graphLoaded();
        });
        // Every panel is closed again: the walk below starts from a browser of its own.
        await closeAll();
    });

    it("leads from a faction through its campaign to the same story, listed in the campaign's place", async () => {
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await tableReady();
            // A story's events, flags and the rest are entries of their story: no list here holds them.
            expect((await rail()).filter((n) => n.depth === 0 && /^Story/i.test(n.label))).toEqual([]);
            await railClick(await topList(/^Faction$/));
            await tableReady();
            await selectRow(FACTION);
            await railExpand(FACTION, 1);
            // At the root of its dossier a faction lists its campaigns; no campaign is picked yet, so no story.
            expect(await holds(FACTION, 1, "Campaigns")).not.toContain("Story");

            await railExpand("Campaigns", 2);
            await railExpand(SET, 3);
            await railExpand(FACTION, 4);
            // The faction on the path filters the campaign's stories: that faction's alone, in the campaign's
            // place as beneath its set, and no page of its own for it.
            const held = await holds(FACTION, 4, FACTION, "Campaign Map");
            expect(held.filter((label) => label === FACTION)).toHaveLength(1);
            expect(held).not.toContain("Story");
            // And the story lists what it holds in its place here as well.
            await railExpand(FACTION, 5);
            const content = await holds(FACTION, 5, "Flags");
            expect(content[0]).toMatch(/\.xml$/i);
            expect(content).not.toContain("Plot Files");
        });
    });

    it("lists a trade route at the top with the columns it has beneath a planet", async () => {
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await tableReady();
            await railClick(await topList(/^TradeRoute$/));
            await tableReady();
            expect(await columns()).toEqual(["Name", "Ends", "Origin"]);
            await search("Mustafar_Hoth");
            await browser.waitUntil(async () => (await rows()).some((r) => r.cells[0] === "Mustafar_Hoth"), {
                timeout: 60_000,
                timeoutMsg: "The Trade Routes list does not hold Mustafar_Hoth",
            });
            expect((await rows()).find((r) => r.cells[0] === "Mustafar_Hoth")?.cells[1]).toBe("Mustafar - Hoth");
        });
    });

    it("lands on a file's page and a story's page from the commands that opened their editors", async () => {
        await closeAll();
        // Open Localisation Editor, picked from the palette: the file's page of the Localisation outline.
        await command("aet-eaw-edit.lsp.openLocalisationEditor");
        const file = (await quickPick()).rows.find((r) => /^mastertextfile_english\.dat$/i.test(r.label));
        expect(file).toBeDefined();
        await pickQuickItem(file!.label);
        await inNewestWebview(async () => {
            expect(await gridColumns()).toEqual(["Key", "ENGLISH"]);
            // It stands beneath its language, unfolded and selected.
            expect((await rail()).find((n) => n.selected)).toMatchObject({ depth: 2 });
        });
        expect((await tabLabels()).filter((t) => t.startsWith("Loc: "))).toEqual([]);

        // Open Story Graph: the story's preview page beneath its campaign, whose action opens the graph.
        await command("aet-eaw-edit.lsp.openStoryGraph", { campaignName: CAMPAIGN, factionName: FACTION });
        await inNewestWebview(async () => {
            await browser.waitUntil(async () => (await tabs()).some((t) => t.on && t.name === `${FACTION} - ${CAMPAIGN}`), {
                timeout: 60_000,
                timeoutMsg: "The Mod Browser did not open the story",
            });
            expect((await rail()).find((n) => n.label === FACTION && n.depth === 3)).toBeDefined();
            await (await browser.$('nav.preview-actions .dock-tile[title="Open story graph"]')).click();
        });
        await inNewestWebview(async () => {
            await graphLoaded();
        });
        // One tab is the project's Mod Browser, the other the graph: nothing opened a tab of its own besides.
        expect((await tabLabels()).filter((t) => t.startsWith("Mod Browser"))).toHaveLength(1);
        await closeAll();
    });
});

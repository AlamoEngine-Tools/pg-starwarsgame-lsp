// PRV-101 (#293): an animation in the Mod Browser. Its rail lists its model and who plays it: the objects
// that play it as their own model's clip, and the objects that borrow it through their animation override.
// Its page shows the same as tiles, each borrowing object with the models of its own the clip moves. A clip
// the game never opens - its name holds no animation type of the game's - says so under Problems.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import {
    openOutline,
    openRow,
    panels,
    railChildren,
    railClick,
    railExpand,
    search,
    selectRow,
    tableReady,
    tileFace,
} from "./modBrowser.js";

const clip = "Ri_infantry_idle_00.ala";
const neverOpened = "Ri_infantry_fly_00.ala";

/** The entries a list tile shows, each as its name and what is said beside it. */
async function entries(panel: string): Promise<{ name: string; detail: string }[]> {
    return browser.execute(
        (name) =>
            Array.from(
                document.querySelectorAll(`section.preview section.panel[aria-label="${name}"] .entry-row`),
            ).map((row) => ({
                name: (row.querySelector(".entry-name")?.textContent ?? "").trim(),
                detail: (row.querySelector(".entry-detail")?.textContent ?? "").trim(),
            })),
        panel,
    );
}

/** The messages the Problems tile lists. */
async function problems(): Promise<string[]> {
    return browser.execute(() =>
        Array.from(
            document.querySelectorAll('section.preview section.panel[aria-label="Problems"] .problem-msg'),
        ).map((m) => (m.textContent ?? "").trim()),
    );
}

/** Opens the Assets outline's animation list on one clip. */
async function find(name: string): Promise<void> {
    await tableReady();
    await railClick("Animations");
    await tableReady();
    await search(name.replace(/\.ala$/i, ""));
    await selectRow(name);
}

describe("PRV-101", () => {
    before(async () => {
        await serverReady();
    });

    it("lists an animation's model and who plays it in the rail", async () => {
        await openOutline("Assets");
        await inNewestWebview(async () => {
            await find(clip);
            await railExpand(clip, 1);
            expect((await railChildren(clip)).map((n) => n.label)).toEqual([
                "Model",
                "Played by",
                "Played through the override",
            ]);
        });
    });

    it("shows on its page who plays it, own and borrowed", async () => {
        await openOutline("Assets");
        await inNewestWebview(async () => {
            await find(clip);
            await openRow(clip);
            await browser.waitUntil(async () => (await panels()).includes("Played by"), {
                timeout: 60_000,
                timeoutMsg: "The animation's page never drew its Played by tile",
            });
            expect((await panels()).filter((p) => p !== "Problems")).toEqual([
                "Header",
                "Model",
                "Played by",
                "Played through the override",
            ]);
            expect((await tileFace("Problems"))?.face).toBe("No problems");

            const own = (await entries("Played by")).map((e) => e.name);
            // The trooper writes its own model as its override: the clips are still its own. Its variant inherits.
            expect(own).toEqual(expect.arrayContaining(["Rebel_Trooper", "Rebel_Trooper_NonVictroy"]));
            expect(own).not.toContain("Rebel_Pilot");

            const borrowed = await entries("Played through the override");
            // The models it wears on other maps take the clips through the override, and only those are named.
            const trooper = borrowed.filter((e) => e.name === "Rebel_Trooper");
            expect(trooper).toHaveLength(1);
            expect(trooper[0].detail.toLowerCase().split(", ")).toContain("ri_infantry_snow.alo");
            expect(trooper[0].detail.toLowerCase().split(", ")).not.toContain("ri_infantry.alo");
            expect(borrowed.find((e) => e.name === "Rebel_Pilot")?.detail.toLowerCase()).toBe("ri_pilot.alo");
            expect(borrowed.map((e) => e.name)).toContain("Generic_Field_Commander_Rebel");
        });
    });

    it("says under Problems when the game never opens a clip", async () => {
        await openOutline("Assets");
        await inNewestWebview(async () => {
            await find(neverOpened);
            await openRow(neverOpened);
            let found: string[] = [];
            await browser.waitUntil(async () => (found = await problems()).length > 0, {
                timeout: 60_000,
                timeoutMsg: "The clip the game never opens lists no problem",
            });
            expect(found.map((m) => m.toLowerCase())).toEqual([
                `the game opens no animation of this name - ${neverOpened.toLowerCase()}`,
            ]);
            expect((await tileFace("Played by"))?.face).toBe("None");
        });
    });
});

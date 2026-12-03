// PRV-93: a texture opens as its picture (#498). A DDS, a TGA and a PNG, each generated at its own size, open into a
// page whose Picture tile draws the texture and whose Texture tile reads its dimensions from the decoded file; a file
// no decoder reads opens with the reason in the picture's place.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import {
    openOutline,
    openRow,
    panels,
    railClick,
    search,
    tableReady,
} from "./modBrowser.js";

/** The Picture tile's canvas: what it draws, and the reason when it draws nothing. */
async function picture(): Promise<{ state: string; reason: string }> {
    await browser.waitUntil(
        async () =>
            browser.execute(() => {
                const state = document
                    .querySelector(
                        "section.panel[aria-label='Picture'] .texture-canvas",
                    )
                    ?.getAttribute("data-state");
                return state === "picture" || state === "failed";
            }),
        {
            timeout: 60_000,
            timeoutMsg: "The Picture tile never drew its texture or its reason",
        },
    );
    return browser.execute(() => {
        const tile = document.querySelector(
            "section.panel[aria-label='Picture']",
        )!;
        return {
            state:
                tile
                    .querySelector(".texture-canvas")
                    ?.getAttribute("data-state") ?? "",
            reason: (
                tile.querySelector(".texture-reason")?.textContent ?? ""
            ).trim(),
        };
    });
}

/** The Texture tile's facts, by their labels. */
async function textureFacts(): Promise<Record<string, string>> {
    return browser.execute(() => {
        const facts: Record<string, string> = {};
        const tile = document.querySelector(
            "section.panel[aria-label='Texture']",
        );
        tile?.querySelectorAll("dt").forEach((dt) => {
            facts[(dt.textContent ?? "").trim()] = (
                dt.nextElementSibling?.textContent ?? ""
            ).trim();
        });
        return facts;
    });
}

describe("PRV-93", () => {
    before(async () => {
        await serverReady();
    });

    after(async () => {
        await closeAll();
    });

    it("opens a DDS, a TGA and a PNG as their picture, with their size", async () => {
        await openOutline("Assets");
        await inNewestWebview(async () => {
            for (const [name, size] of [
                ["Prv93_Dds.dds", "64 x 64"],
                ["Prv93_Tga.tga", "32 x 32"],
                ["Prv93_Png.png", "16 x 16"],
            ]) {
                // An opened entry takes the list's place, so each texture is found from the list again.
                await tableReady();
                await railClick("Textures");
                await tableReady();
                await search(name.replace(/\..*$/, ""));
                await openRow(name);
                await browser.waitUntil(
                    async () => (await panels()).includes("Picture"),
                    {
                        timeout: 60_000,
                        timeoutMsg: `${name} opened no Picture tile`,
                    },
                );
                expect(await picture()).toEqual({
                    state: "picture",
                    reason: "",
                });
                await browser.waitUntil(
                    async () => (await textureFacts())["Dimensions"] === size,
                    {
                        timeout: 30_000,
                        timeoutMsg: `${name} does not say its size is ${size}`,
                    },
                );
            }
        });
    });

    it("says why a texture no decoder reads has no picture", async () => {
        await openOutline("Assets");
        await inNewestWebview(async () => {
            await tableReady();
            await railClick("Textures");
            await tableReady();
            await search("Prv93_Broken");
            await openRow("Prv93_Broken.dds");
            await browser.waitUntil(
                async () => (await panels()).includes("Picture"),
                {
                    timeout: 60_000,
                    timeoutMsg: "The broken texture opened no Picture tile",
                },
            );
            const shown = await picture();
            expect(shown.state).toBe("failed");
            expect(shown.reason).not.toBe("");
        });
    });
});

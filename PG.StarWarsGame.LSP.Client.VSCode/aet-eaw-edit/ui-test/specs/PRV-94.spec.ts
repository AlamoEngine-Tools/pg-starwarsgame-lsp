// PRV-94: a project's own mega texture (#498). The project ships its own command bar mega texture, generated, packing
// one button no file holds: the list of textures lists that button and its page draws it. A mega texture is a
// metafile, which overrides and never merges, so the project's REPLACES the game's: the game's buttons - the A-wing's
// among them - are not there, and the list does not name them.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import {
    openOutline,
    openRow,
    panels,
    railClick,
    resetSearch,
    rowOf,
    search,
    tableReady,
} from "./modBrowser.js";

const OwnButton = "i_button_prv94_wing.tga";

/** The Picture tile's state, and its reason when it draws nothing. */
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
        document
            .querySelector("section.panel[aria-label='Texture']")
            ?.querySelectorAll("dt")
            .forEach((dt) => {
                facts[(dt.textContent ?? "").trim()] = (
                    dt.nextElementSibling?.textContent ?? ""
                ).trim();
            });
        return facts;
    });
}

/** The list of textures, with no search left behind by a case before to empty it. */
async function openTextures(): Promise<void> {
    await railClick("Textures");
    await resetSearch();
    await tableReady();
}

describe("PRV-94", () => {
    before(async () => {
        await serverReady();
    });

    after(async () => {
        await closeAll();
    });

    it("lists the button the project's own mega texture packs, and draws it", async () => {
        await openOutline("Assets");
        await inNewestWebview(async () => {
            await tableReady();
            await openTextures();
            await search("i_button_prv94");
            await openRow(OwnButton);
            await browser.waitUntil(
                async () => (await panels()).includes("Picture"),
                {
                    timeout: 60_000,
                    timeoutMsg: `${OwnButton} opened no Picture tile`,
                },
            );
            expect(await picture()).toEqual({ state: "picture", reason: "" });
            await browser.waitUntil(
                async () => (await textureFacts())["Dimensions"] === "32 x 32",
                {
                    timeout: 30_000,
                    timeoutMsg: `${OwnButton} does not say its size is 32 x 32: ${JSON.stringify(await textureFacts())}`,
                },
            );
        });
    });

    it("lists none of the game's buttons, which the project's mega texture replaces", async () => {
        await openOutline("Assets");
        await inNewestWebview(async () => {
            await tableReady();
            await openTextures();
            await search("i_button_prv94");
            await (
                await browser.$(rowOf(OwnButton))
            ).waitForExist({
                timeout: 30_000,
                timeoutMsg: `The list does not name ${OwnButton}`,
            });

            // The list has answered the next search once the project's own button is gone from it.
            await search("i_button_a_wing");
            await (
                await browser.$(rowOf(OwnButton))
            ).waitForExist({
                timeout: 30_000,
                reverse: true,
                timeoutMsg:
                    "The list never answered the search for the A-wing's button",
            });
            expect(
                await (
                    await browser.$(rowOf("i_button_a_wing.tga"))
                ).isExisting(),
            ).toBe(false);
        });
    });
});

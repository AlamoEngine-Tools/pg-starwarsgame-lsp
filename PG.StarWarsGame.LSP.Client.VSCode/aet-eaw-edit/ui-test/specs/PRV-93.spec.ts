// PRV-93: a texture opens as its picture (#498). A DDS, a TGA and a PNG, each generated at its own size, open into a
// page whose Picture tile draws the texture and whose Texture tile reads its dimensions from the decoded file; a file
// no decoder reads opens with the reason in the picture's place, and with the size and the format its header gives
// when the header is whole. A texture's first action, on its page and in its
// context menu, opens the texture viewer, which draws the mip level picked in its dock and hides the channels
// switched off - read back as the colour of the pixel in the stage's middle - and which takes the next texture
// View Texture names, from its first level, with the channels kept.
import { browser, expect } from "@wdio/globals";
import { command, serverReady, tabLabels } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import {
    actions,
    contextMenu,
    openOutline,
    openRow,
    panels,
    railClick,
    resetSearch,
    rowOf,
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

/** The colour of each level of the generated mip chain, level 0 first - make_textures.py's MIP_COLOURS. */
const MIP_COLOURS = [
    [200, 40, 40],
    [40, 180, 60],
    [40, 80, 200],
    [220, 200, 40],
    [180, 60, 200],
    [40, 200, 200],
    [240, 240, 240],
];

/** The viewer's mip rows: each row's level and size, and whether it is the one drawn. */
async function mipRows(): Promise<
    { label: string; size: string; shown: boolean }[]
> {
    const rows = await browser.execute(() =>
        Array.from(
            document.querySelectorAll(".texture-viewer .mip-list .mip-row"),
        ).map((row) => ({
            label: (row.querySelector(".mip-name")?.textContent ?? "").trim(),
            size: (row.querySelector(".detail")?.textContent ?? "").trim(),
            shown: row.getAttribute("aria-pressed") === "true",
        })),
    );
    // In one key order, whatever order the page's answer came back in.
    return rows.map((r) => ({ label: r.label, size: r.size, shown: r.shown }));
}

/** The red, green and blue of the pixel in the middle of the viewer's canvas. */
async function middlePixel(): Promise<number[]> {
    return browser.execute(() => {
        const canvas = document.querySelector(
            ".texture-viewer .texture-canvas canvas",
        ) as HTMLCanvasElement | null;
        if (canvas === null || canvas.width === 0) return [];
        const copy = document.createElement("canvas");
        copy.width = canvas.width;
        copy.height = canvas.height;
        const context = copy.getContext("2d")!;
        context.drawImage(canvas, 0, 0);
        const pixel = context.getImageData(
            Math.floor(canvas.width / 2),
            Math.floor(canvas.height / 2),
            1,
            1,
        ).data;
        return [pixel[0], pixel[1], pixel[2]];
    });
}

/** Waits until the middle pixel is the colour expected. */
async function middleBecomes(colour: number[], what: string): Promise<void> {
    let seen: number[] = [];
    await browser.waitUntil(
        async () => {
            seen = await middlePixel();
            return JSON.stringify(seen) === JSON.stringify(colour);
        },
        {
            timeout: 30_000,
            timeoutMsg: `${what}: the middle pixel is ${JSON.stringify(seen)}, not ${JSON.stringify(colour)}`,
        },
    );
}

/**
 * Runs `read` inside the texture viewer's frame. Not the newest webview: once the viewer has been
 * retargeted, the Mod Browser may be the one listed last.
 */
async function inViewer<T>(read: () => Promise<T>): Promise<T> {
    const workbench = await browser.getWorkbench();
    let found:
        | Awaited<ReturnType<typeof workbench.getAllWebviews>>[number]
        | undefined;
    await browser.waitUntil(
        async () => {
            for (const view of await workbench.getAllWebviews()) {
                await view.open();
                const viewer = await browser.execute(
                    () => document.querySelector(".texture-viewer") !== null,
                );
                await view.close();
                if (viewer) {
                    found = view;
                    return true;
                }
            }
            return false;
        },
        { timeout: 60_000, timeoutMsg: "No webview holds the texture viewer" },
    );
    await found!.open();
    try {
        return await read();
    } finally {
        await found!.close();
    }
}

/** The list of textures, with no search left behind by a case before to empty it. */
async function openTextures(): Promise<void> {
    await railClick("Textures");
    await resetSearch();
    await tableReady();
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
                await openTextures();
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

    // A unit's button is no file: the game's mega texture packs it, and the list of textures lists it all the
    // same. The A-wing's, as reported: its name from the baseline's listing, its pixels from the baseline's icon
    // pack, so no game file is part of the fixture. A project's own mega texture is PRV-94's.
    it("opens a button only the game's mega texture packs as its picture", async () => {
        await openOutline("Assets");
        await inNewestWebview(async () => {
            for (const [name, size] of [["i_button_a_wing.tga", "50 x 50"]]) {
                await tableReady();
                await openTextures();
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
                        timeoutMsg: `${name} does not say its size is ${size}: ${JSON.stringify(await textureFacts())}`,
                    },
                );
            }
        });
    });

    it("says why a texture no decoder reads has no picture", async () => {
        await openOutline("Assets");
        await inNewestWebview(async () => {
            await tableReady();
            await openTextures();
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

    it("gives the size and the format of a texture cut off after its header", async () => {
        await openOutline("Assets");
        await inNewestWebview(async () => {
            await tableReady();
            await openTextures();
            await search("Prv93_Cut");
            await openRow("Prv93_Cut.dds");
            await browser.waitUntil(
                async () => (await panels()).includes("Picture"),
                {
                    timeout: 60_000,
                    timeoutMsg: "The cut-off texture opened no Picture tile",
                },
            );
            expect(await picture()).toEqual({
                state: "failed",
                reason: "Damaged or unsupported DDS file",
            });
            expect(await textureFacts()).toEqual({
                Dimensions: "64 x 64",
                Format: "DDS - DXT5",
                "Mip levels": "7",
                "Alpha channel": "Yes",
            });
        });
    });

    it("opens the texture viewer as a texture's first action, drawing the mip and the channels picked", async () => {
        await openOutline("Assets");
        await inNewestWebview(async () => {
            await tableReady();
            await openTextures();
            await search("Prv93_Mips");
            await (
                await browser.$(rowOf("Prv93_Mips.dds"))
            ).waitForExist({
                timeout: 30_000,
                timeoutMsg: "The search found no Prv93_Mips.dds",
            });
            // The menu offers what the server answered for the entry, which arrives a moment after it opens.
            let menu: string[] = [];
            await browser
                .waitUntil(
                    async () => {
                        try {
                            menu = (await contextMenu("Prv93_Mips.dds")).map(
                                (m) => m.label,
                            );
                        } catch (e) {
                            menu = [String(e).slice(0, 200)];
                        }
                        return menu[0] === "View texture";
                    },
                    { timeout: 60_000, interval: 1_000 },
                )
                .catch(() => {
                    throw new Error(
                        `The menu does not start with View texture: ${JSON.stringify(menu)}`,
                    );
                });
            await openRow("Prv93_Mips.dds");
            await browser.waitUntil(async () => (await actions()).length > 1, {
                timeout: 60_000,
                timeoutMsg: "The texture's page drew no actions",
            });
            expect((await actions())[0]).toMatchObject({
                label: "View texture",
                disabled: false,
            });
            await (await browser.$("nav.preview-actions .dock-tile")).click();
        });
        // Titled with the entry's name as the browser lists it, which is the asset index's spelling.
        let labels: string[] = [];
        await browser
            .waitUntil(
                async () =>
                    (labels = await tabLabels()).some((t) =>
                        t
                            .toLowerCase()
                            .startsWith("texture viewer - prv93_mips.dds"),
                    ),
                { timeout: 60_000 },
            )
            .catch(() => {
                throw new Error(
                    `No texture viewer tab opened: ${JSON.stringify(labels)}`,
                );
            });
        await inViewer(async () => {
            await browser.waitUntil(
                async () => (await mipRows()).length === 7,
                {
                    timeout: 60_000,
                    timeoutMsg: "The viewer lists no seven mip levels",
                },
            );
            expect(await mipRows()).toEqual(
                [
                    "64 x 64",
                    "32 x 32",
                    "16 x 16",
                    "8 x 8",
                    "4 x 4",
                    "2 x 2",
                    "1 x 1",
                ].map((size, level) => ({
                    label: `Mip ${level}`,
                    size,
                    shown: level === 0,
                })),
            );
            await middleBecomes(MIP_COLOURS[0], "Mip 0");

            const rows = await browser.$$(".texture-viewer .mip-list .mip-row");
            await rows[2].click();
            await middleBecomes(MIP_COLOURS[2], "Mip 2");
            expect((await mipRows()).map((r) => r.shown)).toEqual([
                false,
                false,
                true,
                false,
                false,
                false,
                false,
            ]);

            await (
                await browser.$(
                    '.texture-viewer button[aria-label="Green channel"]',
                )
            ).click();
            await (
                await browser.$(
                    '.texture-viewer button[aria-label="Blue channel"]',
                )
            ).click();
            await middleBecomes(
                [MIP_COLOURS[2][0], 0, 0],
                "Green and blue off",
            );
        });

        // The open viewer takes the next texture: from its first level again, with the channels kept.
        await command("aet-eaw-edit.lsp.viewTexture", "Prv93_Dds.dds");
        await browser.waitUntil(
            async () =>
                (await tabLabels()).some(
                    (t) => t.toLowerCase() === "texture viewer - prv93_dds.dds",
                ),
            {
                timeout: 60_000,
                timeoutMsg: "The viewer did not take the next texture",
            },
        );
        await inViewer(async () => {
            let listed = "";
            await browser
                .waitUntil(
                    async () =>
                        (listed = JSON.stringify(await mipRows())) ===
                        JSON.stringify([
                            { label: "Mip 0", size: "64 x 64", shown: true },
                        ]),
                    { timeout: 60_000 },
                )
                .catch(async () => {
                    const text = await browser.execute(() =>
                        document.body.innerText
                            .slice(0, 400)
                            .replace(/\s+/g, " "),
                    );
                    throw new Error(
                        `The viewer does not list the next texture's one level: ${listed} - ${text}`,
                    );
                });
            expect(
                await browser.execute(() =>
                    Array.from(
                        document.querySelectorAll(
                            ".texture-viewer .tag[aria-pressed]",
                        ),
                    ).map((b) => b.getAttribute("aria-pressed")),
                ),
            ).toEqual(["true", "false", "false", "true"]);
        });
    });
});

// PRV-25: the Assets outline - a model's relations and page, an animation previewed on its model, a particle
// system's references, and Reveal in File Explorer on a loose texture and on an icon the mega texture packs.
// Names are matched without case; PRV-16 holds their spelling. The workspace holds every texture of the game
// loose and ships its own mega texture, so the icons are the textures with no file.
import { browser, expect } from "@wdio/globals";
import { serverReady, tabLabels } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import {
    actions,
    contextMenu,
    entryHead,
    openOutline,
    openRow,
    panels,
    railChildren,
    railClick,
    railExpand,
    railMenuPick,
    rowActions,
    rows,
    search,
    selectRow,
    tableReady,
} from "./modBrowser.js";

const lower = (names: string[]): string[] => names.map((n) => n.toLowerCase());

describe("PRV-25", () => {
    before(async () => {
        await serverReady();
    });

    it("shows the shuttle's relations and page", async () => {
        await openOutline("Assets");
        await inNewestWebview(async () => {
            await tableReady();
            await railClick("Models");
            await tableReady();
            await search("Ev_lambdashuttle");
            await selectRow("Ev_lambdashuttle.alo");
            await railExpand("Ev_lambdashuttle.alo", 1);
            expect(
                (await railChildren("Ev_lambdashuttle.alo")).map(
                    (n) => n.label,
                ),
            ).toEqual([
                "Animations",
                "Particle Systems",
                "Textures",
                "Relations",
            ]);
            await railExpand("Animations", 2);
            expect(
                lower((await railChildren("Animations")).map((n) => n.label)),
            ).toEqual([
                "ev_lambdashuttle_idle_00.ala",
                "ev_lambdashuttle_land_00.ala",
                "ev_lambdashuttle_takeoff_00.ala",
            ]);

            await openRow("Ev_lambdashuttle.alo");
            await browser.waitUntil(
                async () => (await panels()).includes("Model tree"),
                { timeout: 60_000 },
            );
            const shown = (await panels()).filter((p) => p !== "Problems");
            expect(shown).toEqual([
                "Header",
                "Model tree",
                "Textures",
                "Particle Systems",
                "Animations",
                "References",
            ]);
            expect(Object.keys((await entryHead()).rows)).toEqual(
                expect.arrayContaining([
                    "Bones",
                    "Textures",
                    "Particle Systems",
                    "Animations",
                ]),
            );

            await railMenuPick(
                "Ev_lambdashuttle_land_00.ala",
                "Preview on its model",
            );
        });
        // The preview is titled with the clip it opened on, and draws the clip's model.
        await browser.waitUntil(
            async () =>
                (await tabLabels()).some((t) =>
                    /^ev_lambdashuttle_land_00\.ala/i.test(t),
                ),
            {
                timeout: 60_000,
                timeoutMsg:
                    "Preview on its model opened no preview of the land clip",
            },
        );
        await inNewestWebview(async () => {
            await browser.waitUntil(
                async () =>
                    browser.execute(() =>
                        Array.from(
                            document.querySelectorAll(".bone-tree .tree-name"),
                        ).some(
                            (n) => n.textContent === "EV_LambdaShuttle_ALT0",
                        ),
                    ),
                {
                    timeout: 60_000,
                    timeoutMsg: "The clip's preview does not draw the shuttle",
                },
            );
        });
        // The next test reads the Mod Browser as the newest panel.
        await closeAll();
    });

    it("lists the model carrying a particle system among its references", async () => {
        await openOutline("Assets");
        await inNewestWebview(async () => {
            await tableReady();
            await railClick("Particle Systems");
            await tableReady();
            await search("P_sandspeederheat");
            await selectRow("P_sandspeederheat.alo");
            await railExpand("P_sandspeederheat.alo", 1);
            await railExpand("Relations", 2);
            await railExpand("References", 3);
            expect(
                lower((await railChildren("References")).map((n) => n.label)),
            ).toContain("nv_sandspeeder.alo");

            await openRow("P_sandspeederheat.alo");
            const tiles = await actions();
            expect(
                tiles.find((t) => t.label === "Preview model")?.disabled,
            ).toBe(false);
            expect(
                tiles.find((t) => t.label === "Go to definition"),
            ).toMatchObject({ disabled: true, title: "Not a text file" });
        });
    });

    it("reveals a loose texture and not an icon the mega texture packs", async () => {
        await openOutline("Assets");
        await inNewestWebview(async () => {
            await tableReady();
            await railClick("Textures");
            await tableReady();
            await search("i_button_a_wing");
            const packed = (await rows())
                .map((r) => r.cells[0])
                .find((n) => n.toLowerCase() === "i_button_a_wing.tga")!;
            expect(packed).toBeDefined();
            // The row's actions are the server's answer for the entry, which arrives a moment after the
            // row, and a table draws them on its selected row: read the menu only once they are there,
            // or a menu read too early lacks Reveal for the wrong reason. The menu lists only what can
            // be done; the row's own action says why it cannot.
            await selectRow(packed);
            await browser.waitUntil(
                async () =>
                    (await rowActions(packed)).some((a) =>
                        a.title.startsWith("Reveal in File Explorer"),
                    ),
                {
                    timeout: 60_000,
                    timeoutMsg: "The packed icon's row drew no Reveal action",
                },
            );
            expect(
                (await contextMenu(packed)).map((m) => m.label),
            ).not.toContain("Reveal in File Explorer");
            expect(
                (await rowActions(packed)).find((a) =>
                    a.title.startsWith("Reveal in File Explorer"),
                ),
            ).toEqual({
                disabled: true,
                title: "Reveal in File Explorer - Packed in the mega texture",
            });

            await search("Ev_lambdashuttle_bc");
            const loose = (await rows())
                .map((r) => r.cells[0])
                .find((n) => n.toLowerCase() === "ev_lambdashuttle_bc.dds")!;
            let reveal: boolean | undefined;
            await browser
                .waitUntil(
                    async () =>
                        (reveal = (await contextMenu(loose)).find(
                            (m) => m.label === "Reveal in File Explorer",
                        )?.disabled) !== undefined,
                    { timeout: 60_000, interval: 1_000 },
                )
                .catch(() => {
                    throw new Error(
                        "The loose texture's menu never offered Reveal in File Explorer",
                    );
                });
            expect(reveal).toBe(false);
        });
    });
});

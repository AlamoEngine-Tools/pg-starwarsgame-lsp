// The captures of the extension's own panels: the model preview, the encyclopedia card, the Mod Browser and
// the localisation grid.
import { browser } from "@wdio/globals";
import { command } from "../protocol.js";
import {
    BROWSER_TAB,
    columns,
    entryHead,
    openRow,
    panels,
    railClick,
    rows,
    search,
    tableReady,
} from "../specs/modBrowser.js";
import {
    columns as gridColumns,
    filterRows,
    GRID_ROWS,
    inherited,
    openTextPage,
    toggleInherited,
} from "../specs/locGrid.js";
import {
    type Capture,
    Checks,
    inPanel,
    modelLoaded,
    pageText,
    park,
    pickPill,
    press,
    record,
    shot,
} from "./harness.js";

const MOD = "Steve's Ewok Mod";

// --- Model preview ------------------------------------------------------------

/** The dock sections of the open preview, by their names. Run in the preview. */
async function sections(): Promise<string[]> {
    return browser.execute(() =>
        Array.from(document.querySelectorAll(".dock-section"))
            .map((s) =>
                (
                    s.querySelector(".dock-section-name, .dock-section-title")
                        ?.textContent ?? ""
                ).trim(),
            )
            .filter((n) => n !== ""),
    );
}

/**
 * Turns the wheel over the preview's canvas, as a reader zooms: positive notches go out, negative ones in.
 * Run in the preview.
 */
async function wheel(notches: number): Promise<void> {
    const canvas = await browser.$("canvas");
    for (let i = 0; i < Math.abs(notches); i++) {
        await browser
            .action("wheel")
            .scroll({
                origin: canvas,
                x: 0,
                y: 0,
                deltaX: 0,
                deltaY: 100 * Math.sign(notches),
            })
            .perform();
        await browser.pause(60);
    }
    await browser.pause(800);
}

const TROOPER = "Ei_trooper.alo";

const modelLens: Capture = {
    async run() {
        await command("aet-eaw-edit.lsp.previewModel", TROOPER);
        const checks = new Checks();
        await inPanel(async () => {
            await modelLoaded();
            await press('button.rotary-pos[title^="Model"]');
            const lod: string[] = await browser.execute(() =>
                Array.from(
                    document.querySelectorAll<HTMLOptionElement>(
                        ".subject-state .pill-select.detail option",
                    ),
                ).map((o) => o.value),
            );
            if (lod.length > 0)
                await pickPill(
                    ".subject-state .pill-select.detail",
                    lod[lod.length - 1],
                );
            await press('.skeleton-field button[title="Name every bone"]');
            // The preview opens framed on the model's whole bounds, its head under the tools on top.
            await wheel(6);
            const names = await sections();
            checks.that(
                names.some((n) => /^Model tree/i.test(n)),
                "the model tree is open",
                names,
            );
            checks.that(lod.length > 1, "the LOD control is on the stage", lod);
            const skeleton: { on: boolean; bones: number } =
                await browser.execute(() => ({
                    on:
                        document
                            .querySelector(
                                '.skeleton-field button[title="Name every bone"]',
                            )
                            ?.classList.contains("active") ?? false,
                    bones: document.querySelectorAll('[title^="Inspect B_"]')
                        .length,
                }));
            checks.that(
                skeleton.on && skeleton.bones > 0,
                "the skeleton is drawn over the model",
                skeleton,
            );
            await park();
        });
        await shot("model-preview/model-lens", checks, { tabs: [TROOPER] });
    },
};

const animationLens: Capture = {
    async run() {
        await command("aet-eaw-edit.lsp.previewModel", "EV_AT-AT.ALO");
        const checks = new Checks();
        await inPanel(async () => {
            await modelLoaded();
            // The preview keeps the skeleton setting across models; the Animation lens is shown without
            // the bone names another capture may have left on.
            await press('button.rotary-pos[title^="Model"]');
            await press('.skeleton-field button[title="No skeleton"]');
            await press('button.rotary-pos[title^="Animation"]');
            await (
                await browser.$(".anim-family")
            ).waitForExist({ timeout: 30_000 });
            // The preview opens framed on the legs: far enough out for the whole walker.
            await wheel(11);
            await press('button.play-card-button[aria-label="Move"]');
            await browser.pause(1_400);
            await press('.player-section button[title="Pause"]');
            await browser.pause(800);
            const seen: {
                families: number;
                actions: number;
                transport: boolean;
                paused: boolean;
            } = await browser.execute(() => ({
                families: document.querySelectorAll(".anim-family").length,
                actions: document.querySelectorAll(".play-card-button").length,
                transport:
                    document.querySelector(".player-section .player-scrub") !==
                    null,
                paused:
                    document.querySelector(
                        '.player-section button[title="Play"]',
                    ) !== null,
            }));
            checks.that(
                seen.families > 1 && seen.actions > 1,
                "the clip library lists families and actions",
                seen,
            );
            checks.that(seen.transport, "the transport is visible", seen);
            checks.that(
                seen.paused,
                "the walk clip is paused mid-stride",
                seen,
            );
        });
        await shot("model-preview/animation-lens", checks, {
            tabs: ["EV_AT-AT.ALO"],
        });
    },
};

const particles: Capture = {
    async run() {
        await command("aet-eaw-edit.lsp.previewModel", "P_explosion_big00.alo");
        const checks = new Checks();
        await inPanel(async () => {
            await browser.waitUntil(
                async () =>
                    browser.execute(
                        () =>
                            document.querySelector(".load-cover") === null &&
                            (window as any).aetDebugViewport !== undefined,
                    ),
                {
                    timeout: 180_000,
                    timeoutMsg: "The particle file never opened",
                },
            );
            await browser.pause(2_000);
            await wheel(-42);
            await press('button[title="Restart"]');
            await browser.pause(250);
            await press('button[title="Pause"]');
            await browser.pause(800);
            const names = await sections();
            for (const wanted of ["Emitters", "Playback"]) {
                checks.that(
                    names.some((n) =>
                        n.toLowerCase().startsWith(wanted.toLowerCase()),
                    ),
                    `the dock shows ${wanted}`,
                    names,
                );
            }
            checks.that(
                await browser.execute(
                    () =>
                        document.querySelector('button[title="Play"]') !== null,
                ),
                "the effect is paused",
            );
            await park();
        });
        await shot("model-preview/particles", checks, {
            tabs: ["P_explosion_big00.alo"],
        });
    },
};

// --- Encyclopedia ---------------------------------------------------------------

/** The card of Ewok_Hunter_Even_Huger under a faction's frame, at 1920x1080. */
async function encyclopedia(
    id: string,
    faction: "Rebel" | "Empire",
): Promise<void> {
    // From the palette rather than the code lens: the card gets the editor's whole width, as an XML file
    // beside it would squeeze it out of the frame at the card's zoom.
    await command(
        "aet-eaw-edit.lsp.showEncyclopedia",
        "Ewok_Hunter_Even_Huger",
    );
    const checks = new Checks();
    await inPanel(async () => {
        await (
            await browser.$('img[alt^="i_button_Ewok"]')
        ).waitForExist({ timeout: 60_000, timeoutMsg: "No card icon" });
        await press(`button[title^="${faction} - "]`);
        await browser.pause(1_500);
        const screen: string = await browser.execute(
            () =>
                Array.from(document.querySelectorAll("input")).find((i) =>
                    /^\d+x\d+$/.test(i.value),
                )?.value ?? "",
        );
        checks.that(
            screen === "1920x1080",
            "the target screen is 1920x1080",
            screen,
        );
        const active: string = await browser.execute(
            () =>
                document
                    .querySelector('button.active[title*="_frame.tga"]')
                    ?.textContent?.trim() ?? "",
        );
        checks.that(
            active === faction,
            `the faction frame is ${faction}`,
            active,
        );
        const text = await pageText();
        checks.that(
            /Ewok, Even Huger/.test(text),
            "the card shows Ewok, Even Huger",
        );
        checks.that(/Class: /.test(text), "the card shows the class line");
        checks.that(
            /Now 433% Ewok\./.test(text),
            "the card shows Now 433% Ewok.",
        );
        checks.that(
            /capture reinforcement/.test(text),
            "the card shows the game's capture-ability line",
        );
        // The card is the smallest box holding both its icon and its body.
        const card: { left: number; right: number; width: number } =
            await browser.execute(() => {
                let box: Element | null = document.querySelector(
                    'img[alt^="i_button_Ewok"]',
                );
                while (
                    box &&
                    !/capture reinforcement/.test(
                        (box as HTMLElement).innerText ?? "",
                    )
                )
                    box = box.parentElement;
                const r = box?.getBoundingClientRect();
                return {
                    left: r?.left ?? -1,
                    right: r?.right ?? Infinity,
                    width: window.innerWidth,
                };
            });
        checks.that(
            card.left >= 0 && card.right <= card.width,
            "the whole card is in the frame",
            card,
        );
        await park();
    });
    await shot(id, checks, { tabs: ["Encyclopedia: Ewok, Even Huger"] });
}

// --- Mod Browser ------------------------------------------------------------------

/** Opens the Mod Browser on an outline from the command, as the palette does. */
async function modBrowser(outline: "gameData" | "schema"): Promise<void> {
    await command("aet-eaw-edit.lsp.openModBrowser", { outline });
    await inPanel(async () => tableReady());
}

/** Folds an unfolded list of the rail. Run in the browser. */
async function foldList(label: string): Promise<void> {
    await browser.execute((label: string) => {
        const row = Array.from(
            document.querySelectorAll(
                'nav.rail [role="treeitem"][aria-expanded="true"]',
            ),
        ).find(
            (n) =>
                (n.querySelector(".label")?.textContent ?? "").trim() === label,
        );
        (row?.querySelector(".twisty") as HTMLElement | null)?.click();
    }, label);
    await browser.pause(300);
}

const schemaEnum: Capture = {
    async run() {
        await modBrowser("schema");
        const checks = new Checks();
        await inPanel(async () => {
            await railClick("Enums");
            await tableReady();
            await search("ArmorType");
            await openRow("ArmorType");
            await browser.waitUntil(
                async () => (await panels()).includes("Values"),
                { timeout: 30_000, timeoutMsg: "ArmorType's page never drew" },
            );
            // The outline opens with its 134 types unfolded, which push the enums out of sight.
            await foldList("Types");
            const value = await browser.$(
                "//section[@aria-label='Values']//*[normalize-space(text())='Armor_Infantry']",
            );
            await value.waitForExist({
                timeout: 30_000,
                timeoutMsg: "ArmorType lists no Armor_Infantry",
            });
            await value.scrollIntoView({ block: "center" });
            await browser.pause(800);
            const text: string = await browser.execute(
                () =>
                    (
                        document.querySelector(
                            'section.panel[aria-label="References"]',
                        ) as HTMLElement | null
                    )?.innerText ?? "",
            );
            checks.that(
                /\bArmor_Type\s+GameObjectType\b/.test(text),
                "the references name Armor_Type of GameObjectType, the tag that takes the enum",
                text,
            );
            checks.that(
                await value.isDisplayed({ withinViewport: true }),
                "Armor_Infantry is in sight among the values",
            );
            await park();
        });
        await shot("mod-browser/schema", checks, { tabs: [BROWSER_TAB] });
    },
};

/** The Game Objects list filtered to Ewok. Run in the browser. */
async function ewokList(): Promise<void> {
    await railClick("Game Objects");
    await tableReady();
    await search("Ewok");
    await browser.pause(1_500);
}

const objectList: Capture = {
    async run() {
        await modBrowser("gameData");
        const checks = new Checks();
        await inPanel(async () => {
            await ewokList();
            const all = await rows();
            const names = all.map((r) => r.cells[0]);
            checks.that(
                new Set(names).size === names.length,
                "each object shows once",
                names,
            );
            const hunter = all.find((r) => r.cells[0] === "Ewok_Hunter");
            checks.that(
                hunter?.byColumn["Origin"] === MOD,
                "Ewok_Hunter's origin is the mod",
                hunter,
            );
            const game = all.filter((r) =>
                /^Ewok_Hunter_[BC]$|^Ewok_Spawn_House$/.test(r.cells[0]),
            );
            checks.that(
                game.length === 3 &&
                    game.every((r) => r.byColumn["Origin"] === "Game"),
                "the game's Ewok objects show Game",
                game,
            );
            checks.that(
                (await columns()).includes("Origin"),
                "the origin column is in the frame",
            );
            const origin: { right: number; width: number } =
                await browser.execute(() => {
                    const th = Array.from(
                        document.querySelectorAll("table.data-table th"),
                    ).find((t) => /Origin/.test(t.textContent ?? ""));
                    return {
                        right: th?.getBoundingClientRect().right ?? Infinity,
                        width: window.innerWidth,
                    };
                });
            checks.that(
                origin.right <= origin.width,
                "the origin column is inside the panel",
                origin,
            );
            await park();
        });
        await shot("mod-browser/list", checks, { tabs: [BROWSER_TAB] });
    },
};

const objectEntry: Capture = {
    async run() {
        await modBrowser("gameData");
        const checks = new Checks();
        await inPanel(async () => {
            await ewokList();
            await openRow("Ewok_Hunter");
            await (
                await browser.$("nav.preview-actions")
            ).waitForExist({ timeout: 60_000 });
            await browser.pause(2_500);
            const head = await entryHead();
            checks.that(
                head.tags.includes(MOD),
                "the header names the mod as origin",
                head,
            );
            checks.that(
                head.rows["Overrides"] === "Game",
                "the header names the game's definition it overrides",
                head.rows,
            );
            const shown = await panels();
            for (const wanted of ["Problems", "Encyclopedia", "References"]) {
                checks.that(
                    shown.some((p) =>
                        p.toLowerCase().startsWith(wanted.toLowerCase()),
                    ),
                    `the ${wanted.toLowerCase()} tile is in the frame`,
                    shown,
                );
            }
            await park();
        });
        await shot("mod-browser/entry", checks, { tabs: [BROWSER_TAB] });
    },
};

// --- Localisation ---------------------------------------------------------------------

const grid: Capture = {
    async run() {
        await openTextPage("MasterTextFile.csv");
        const checks = new Checks();
        await inPanel(async () => {
            const cols = await gridColumns();
            await filterRows("EWOK");
            // Every text shown: the button that hides the ones identical to the parent's is released, or
            // disabled where the file has none.
            if ((await inherited()).checked) await toggleInherited();
            await browser.pause(1_000);
            checks.that(
                cols.includes("ENGLISH") && cols.includes("GERMAN"),
                "the grid shows ENGLISH and GERMAN",
                cols,
            );
            const filter: string = await browser.execute(
                () =>
                    document.querySelector<HTMLInputElement>(
                        ".grid-column .search-plate-field",
                    )?.value ?? "",
            );
            checks.that(filter === "EWOK", "the filter holds EWOK", filter);
            const hiding = await inherited();
            checks.that(
                !hiding.checked ||
                    /^No identical parent translations/.test(hiding.title),
                "no text identical to the parent's is hidden",
                hiding,
            );
            await park();
        });
        // The file was opened from the Mod Browser view; the frame shows the Explorer, as the Baseline asks
        // of a brief that names no view.
        await browser.executeWorkbench((vscode) =>
            vscode.commands.executeCommand("workbench.view.explorer"),
        );
        await browser.pause(800);
        await shot("localisation/grid", checks, { tabs: [BROWSER_TAB] });
    },
};

/** Types a value into a row's cell under a language, by the row's key, and commits it. Run in the grid. */
async function typeCell(
    key: string,
    language: string,
    value: string,
): Promise<void> {
    const at = (await gridColumns()).indexOf(language);
    const found: boolean = await browser.execute(
        (rows: string, key: string, at: number) => {
            document
                .querySelectorAll("[data-aet-cell]")
                .forEach((e) => e.removeAttribute("data-aet-cell"));
            for (const row of Array.from(document.querySelectorAll(rows))) {
                const cells = Array.from(
                    row.querySelectorAll("td:not(.head-end)"),
                );
                const name = (
                    cells[0]?.querySelector("input")?.value ??
                    cells[0]?.textContent ??
                    ""
                ).trim();
                const input = cells[at]?.querySelector("input");
                if (name === key && input) {
                    input.setAttribute("data-aet-cell", "");
                    return true;
                }
            }
            return false;
        },
        GRID_ROWS,
        key,
        at,
    );
    if (!found) throw new Error(`No ${language} cell on ${key}`);
    const input = await browser.$("[data-aet-cell]");
    await input.click();
    await browser.keys(["Control", "a"]);
    for (const ch of value) {
        await browser.keys(ch);
        await browser.pause(35);
    }
    await browser.keys("Enter");
    await browser.pause(300);
}

const fill: Capture = {
    async run() {
        // The session opened the mod with the GERMAN column taken out of MasterTextFile.csv.
        await openTextPage("MasterTextFile.csv");
        await browser.executeWorkbench((vscode) =>
            vscode.commands.executeCommand("workbench.view.explorer"),
        );
        await inPanel(async () => {
            await filterRows("EWOK_EVEN_HUGER");
            await browser.pause(800);
        });
        let save = "";
        await record(
            "localisation/fill",
            7,
            async () => {
                await inPanel(async () => {
                    await press(
                        '.page-toolbar-start button[title^="Add language - "]',
                    );
                    await browser.pause(700);
                    const german = await browser.$(
                        "//label[contains(@class,'choice')][normalize-space(.)='GERMAN']",
                    );
                    await german.waitForExist({
                        timeout: 3_000,
                        timeoutMsg: "Add language offers no GERMAN",
                    });
                    await german.click();
                    await browser.pause(400);
                    await press(
                        "//div[contains(@class,'modal')]//button[normalize-space()='Add']",
                    );
                    await browser.pause(700);
                    await typeCell(
                        "TEXT_UNIT_EWOK_EVEN_HUGER",
                        "GERMAN",
                        "Ewok, noch riesiger",
                    );
                    await typeCell(
                        "TEXT_TOOLTIP_EWOK_EVEN_HUGER",
                        "GERMAN",
                        "Jetzt 433% Ewok.",
                    );
                    await browser.pause(300);
                    save = await browser.execute(() => {
                        const b = document.querySelector(
                            'button[title^="Save - "]',
                        );
                        return `${b?.getAttribute("title") ?? ""} ${(b?.textContent ?? "").trim()}`;
                    });
                });
            },
            async (checks) => {
                const staged = Math.max(
                    0,
                    ...[...save.matchAll(/\d+/g)].map((m) => Number(m[0])),
                );
                checks.that(
                    staged >= 2,
                    "the Save button counts 2 or more staged edits",
                    save,
                );
            },
            { tabs: [BROWSER_TAB] },
        );
    },
};

const credits: Capture = {
    async run() {
        await openTextPage("Credits_Ewoks.csv");
        // The side bar closed: the browser and the crawl share the window's width.
        await browser.executeWorkbench((vscode) =>
            vscode.commands.executeCommand("workbench.action.closeSidebar"),
        );
        await browser.pause(1_500);
        let groups: string[][] = [];
        await record(
            "localisation/credits",
            8,
            async () => {
                await command("aet-eaw-edit.lsp.previewCreditsCrawl");
                await browser.pause(5_500);
                groups = await browser.executeWorkbench((vscode) =>
                    vscode.window.tabGroups.all.map((g: any) =>
                        g.tabs.map((t: any) => t.label as string),
                    ),
                );
            },
            async (checks) => {
                checks.that(
                    groups.length === 2 &&
                        groups[0].some((l) => BROWSER_TAB.test(l)) &&
                        groups[1].some((l) =>
                            /^Preview: Credits_Ewoks/.test(l),
                        ),
                    "the preview opens beside the grid, not over it",
                    groups,
                );
            },
            {
                tabs: [BROWSER_TAB, "Preview: Credits_Ewoks.csv"],
                sideBar: null,
            },
        );
    },
};

export const panelCaptures: Record<string, Capture> = {
    "model-preview/model-lens": modelLens,
    "model-preview/animation-lens": animationLens,
    "model-preview/particles": particles,
    "encyclopedia/rebel": {
        run: () => encyclopedia("encyclopedia/rebel", "Rebel"),
    },
    "encyclopedia/empire": {
        run: () => encyclopedia("encyclopedia/empire", "Empire"),
    },
    "mod-browser/schema": schemaEnum,
    "mod-browser/list": objectList,
    "mod-browser/entry": objectEntry,
    "localisation/grid": grid,
    "localisation/fill": fill,
    "localisation/credits": credits,
};

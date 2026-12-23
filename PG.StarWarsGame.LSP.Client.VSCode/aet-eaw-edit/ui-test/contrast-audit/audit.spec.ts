// The audit's panels and their states. Each state is opened once and then walked under every theme;
// what a walk measures and what it cannot see is said in walk.js. AET_AUDIT picks one panel: "text",
// "credits", "browser", "story", "encyclopedia", "preview", "inspector", "texture", "sound" or
// "whatsnew". See wdio.conf.ts for how to run it.
import fs from "node:fs";
import path from "node:path";
import { browser } from "@wdio/globals";
import { client } from "../paths.js";
import { clearNotifications, command, serverReady, setSettings } from "../protocol.js";
import { openTextPage } from "../specs/locGrid.js";
import { openRow, search, tableReady } from "../specs/modBrowser.js";
import { openSceneSettings, press } from "../specs/preview.js";
import { closeAll, graphLoaded, inNewestWebview, openStoryGraph } from "../specs/storyGraph.js";

const label = process.env.AET_AUDIT_LABEL ?? "current";
const out = path.join(client, "ui-test", "contrast-audit", "out", label);
// AET_AUDIT_SHOTS=1 also saves a picture of the window per state and theme, for the look a number
// cannot give: what overlaps, what is cut off, what is simply off.
const shots = process.env.AET_AUDIT_SHOTS === "1";
const project = process.env.AET_AUDIT_PROJECT ?? "eaw";
// The credits grid is walked on the foc project and nothing else is; see wdio.conf.ts.
const only = project === "foc" ? "credits" : (process.env.AET_AUDIT ?? "all");

const shared = path.join(client, "src", "webview", "shared");
const captured = fs.readFileSync(path.join(shared, "capturedThemes.ts"), "utf8");
const tokens = fs.readFileSync(path.join(shared, "tokens.ts"), "utf8");

// The 3D scene's backdrops, as the preview's code draws them: what a control on the stage has behind it.
const backdropSource = fs.readFileSync(path.join(client, "src", "webview", "preview", "backdrop.ts"), "utf8");
const environmentSource = fs.readFileSync(path.join(client, "src", "webview", "preview", "environmentRig.ts"), "utf8");
const hexOf = (value: number[]) => "#" + value.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const fromNumber = (source: string, pattern: RegExp): string => {
    const found = pattern.exec(source)?.[1];
    if (!found) throw new Error(`No backdrop colour for ${pattern}`);
    return `#${found.toLowerCase()}`;
};
const fromTriple = (name: string): string => {
    const found = new RegExp(`const ${name}[^=]*=\\s*\\[([\\d., ]+)\\]`).exec(backdropSource)?.[1];
    if (!found) throw new Error(`No backdrop colour ${name}`);
    return hexOf(found.split(",").map((part) => Number(part) * 255));
};
const BACKDROPS = {
    flat: [fromNumber(backdropSource, /VIEWPORT_BACKGROUND = 0x([0-9a-fA-F]{6})/)],
    stars: [fromNumber(environmentSource, /kind === "starfield" \? 0x([0-9a-fA-F]{6})/)],
    sky: [fromTriple("ZENITH"), fromTriple("HORIZON")],
};

/** The themes to walk: the captured ones, or those AET_AUDIT_THEMES names. */
const THEMES = (
    process.env.AET_AUDIT_THEMES?.split(",").map((name) => name.trim()) ??
    [...captured.matchAll(/\{ id: "([^"]+)", kind:/g)].map((m) => m[1])
).filter((name) => name !== "");

const WALK = fs.readFileSync(path.join(import.meta.dirname, "walk.js"), "utf8");
const OPTIONS = {
    roles: [...new Set([...tokens.matchAll(/name:\s*"(--colour-[a-z0-9-]+)"/g)].map((m) => m[1]))],
    sceneGrounds: [] as string[],
    // The areas that keep fixed colours by design (#488 C-2): measured, and marked as such.
    fixed: [] as string[],
    // What a lens dims on purpose: in the story simulation an event that is not active steps back, and
    // in the model tree a row the filter kept only to reach a match below it does.
    lensDimmed: [
        ...["Waiting", "Inactive", "Disabled", "Armed"].map((state) => `.lens-active-only [data-testid="node"].lc-${state}`),
        ".bone-row.scaffold",
    ],
    markers: null as string[] | null,
};

// Every role as a marker colour of its own, on every element: see `rolesOf` in walk.js. Green and blue
// do not follow the role's number in a line, so a colour a stylesheet mixes from two roles lands on no
// third role's marker.
const MARKER_COLOURS = OPTIONS.roles.map((_, i) => `rgb(${10 + i}, ${(i * i * 7 + 13) % 256}, ${(i * i * i + 101) % 256})`);
const MARKERS = `* { ${OPTIONS.roles.map((role, i) => `${role}: ${MARKER_COLOURS[i]} !important;`).join(" ")} }`;

// What each panel shows. The vanilla workspace has all of them.
const campaign = process.env.AET_AUDIT_CAMPAIGN ?? "Full_Story_Campaign_Empire";
const faction = process.env.AET_AUDIT_FACTION ?? "Empire";
const unit = process.env.AET_AUDIT_UNIT ?? "Nebulon_B_Frigate";
const object = process.env.AET_AUDIT_OBJECT ?? "Star_Destroyer";
const textFile = process.env.AET_AUDIT_TEXT ?? "MasterTextFile.csv";
const credits = process.env.AET_AUDIT_CREDITS ?? "creditstext_english.dat";
const texture = process.env.AET_AUDIT_TEXTURE ?? "Ai_rancor.dds";
const sound = process.env.AET_AUDIT_SOUND ?? "I000_ehd3804_eng.wav";

interface Walked {
    theme: { id: string; name: string; kind: string };
    elements: number;
    groups: { where: string; kind: string; inkRoles: string[]; groundRoles: string[]; flags: string[]; count: number }[];
    canvases?: CanvasPicture[];
}

interface CanvasPicture {
    where: string;
    drawn: boolean;
    digest: string;
}

/**
 * What each 2D canvas of the panel shows, as a digest of its pixels. A canvas takes no colour from
 * the style sheet: it keeps what was drawn until something draws again, so one that shows the same
 * picture under a dark and a light theme did not follow the switch. The 3D scene's canvas keeps its
 * own colours and gives no 2D context to read. Run inside the panel.
 */
const canvasPictures = (): CanvasPicture[] =>
    [...document.querySelectorAll("canvas")].flatMap((canvas, index) => {
        const context = canvas.width > 0 && canvas.height > 0 ? canvas.getContext("2d") : null;
        if (!context) return [];
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        let digest = 2166136261;
        let drawn = false;
        for (let i = 0; i < pixels.length; i++) {
            digest = Math.imul(digest ^ pixels[i], 16777619);
            if (i % 4 === 3 && pixels[i] !== 0) drawn = true;
        }
        const named = canvas.className || canvas.parentElement?.className || "canvas";
        return [{ where: `${named} #${index + 1}`, drawn, digest: (digest >>> 0).toString(16) }];
    });

/** Which role each place of the newest panel draws its text or icon in, and which role is under it. */
async function roles(): Promise<unknown[]> {
    return inNewestWebview(async () => {
        // Through the style sheet objects, which a panel's content security policy leaves alone.
        await browser.execute((css: string) => {
            const sheet = new CSSStyleSheet();
            sheet.replaceSync(css);
            (window as any).__aetAuditMarkers = sheet;
            document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
        }, MARKERS);
        await browser.pause(900);
        const walked = (await browser.execute(`return (${WALK})(arguments[0])`, {
            ...OPTIONS,
            markers: MARKER_COLOURS,
        })) as Walked;
        await browser.execute(() => {
            const sheet = (window as any).__aetAuditMarkers;
            document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
        });
        await browser.pause(600);
        return walked.groups.map((group) => ({
            where: group.where,
            kind: group.kind,
            ink: group.inkRoles[0] ?? null,
            ground: group.groundRoles[0] ?? null,
            flags: group.flags,
            count: group.count,
        }));
    });
}

/**
 * Walks the newest panel as it stands under every theme and writes `<state>.json`. `sceneGrounds` are
 * the colours of the backdrop the 3D scene shows in a state of the model preview; no other panel has
 * a scene, and a place over a picture there is left unjudged.
 */
async function audit(state: string, sceneGrounds: string[] = []): Promise<void> {
    const options = { ...OPTIONS, sceneGrounds };
    const named = await roles();
    const themes: Record<string, Walked> = {};
    for (const theme of THEMES) {
        await setSettings({ "workbench.colorTheme": theme });
        await clearNotifications();
        themes[theme] = await inNewestWebview(async () => {
            // The webview takes the theme's colours a moment after the workbench does.
            await browser.waitUntil(
                async () =>
                    (
                        await browser.execute(() => [
                            document.body.dataset.vscodeThemeId,
                            document.body.dataset.vscodeThemeName,
                        ])
                    ).includes(theme),
                { timeout: 20_000, interval: 250, timeoutMsg: `The panel never took the theme ${theme}` },
            );
            // A colour that changes with a transition is read once it has arrived.
            await browser.pause(600);
            const walked = (await browser.execute(`return (${WALK})(arguments[0])`, options)) as Walked;
            walked.canvases = await browser.execute(canvasPictures);
            return walked;
        });
        console.log(`${state} / ${theme}: ${themes[theme].elements} texts and icons`);
        if (shots) {
            fs.mkdirSync(path.join(out, "shots"), { recursive: true });
            await browser.saveScreenshot(path.join(out, "shots", `${state}--${theme.replace(/[^\w]+/g, "_")}.png`));
        }
    }
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, `${state}.json`), JSON.stringify({ state, roles: named, themes }, null, 1));
}

/** Presses the dial's position whose tooltip starts with `title`. Run inside the panel. */
async function dial(title: string): Promise<void> {
    const position = await browser.$(`button.rotary-pos[title^="${title}"]`);
    await position.waitForClickable({ timeout: 120_000 });
    await position.click();
    await browser.pause(1500);
}

/** Picks the scene's backdrop in the open Scene settings flyout. Run inside the preview. */
async function backdrop(label: string): Promise<void> {
    await press(`//*[contains(@class,'stage-flyout')]//button[normalize-space()='${label}']`);
    await browser.pause(1500);
}

describe("Contrast audit", () => {
    before(async () => {
        if (THEMES.length === 0) throw new Error("No theme to walk");
        // A walk of a long grid takes longer than the driver waits for a script by default.
        await browser.setTimeout({ script: 180_000 });
        await serverReady();
        await closeAll();
    });

    afterEach(async () => {
        await closeAll();
        // A panel opened in the moment the last one closes loses its first message.
        await browser.pause(2000);
    });

    if (only === "all" || only === "text") {
        it("walks the localisation grid as the Mod Browser's page", async () => {
            // The Localisation outline lists the files; a file opens its grid.
            await openTextPage(textFile);
            await inNewestWebview(async () => {
                await (await browser.$(".grid-frame table.data-table tbody tr")).waitForExist({ timeout: 120_000 });
                await browser.pause(3000);
            });
            await audit("text-page");
        });
    }

    if (only === "credits") {
        it("walks the credits grid as the Mod Browser's page", async () => {
            await openTextPage(credits);
            await inNewestWebview(async () => {
                await (await browser.$(".grid-frame table.data-table tbody tr")).waitForExist({ timeout: 120_000 });
                await browser.pause(3000);
            });
            await audit("credits-page");
        });
    }

    if (only === "all" || only === "browser") {
        it("walks the Mod Browser's game data list and an entry's page", async () => {
            await command("aet-eaw-edit.lsp.openModBrowser");
            await inNewestWebview(async () => {
                await tableReady();
                await browser.pause(2000);
            });
            await audit("browser-list");

            await inNewestWebview(async () => {
                await search(unit);
                await openRow(unit);
                await (await browser.$(".layout-grid .panel")).waitForExist({ timeout: 120_000 });
                await browser.pause(4000);
            });
            await audit("browser-entry");
        });
    }

    if (only === "all" || only === "story") {
        it("walks the story graph in View, Edit and Simulation", async () => {
            await openStoryGraph(campaign, faction);
            await inNewestWebview(async () => {
                await graphLoaded();
                await browser.pause(2000);
            });
            await audit("story-view");

            await inNewestWebview(() => dial("Edit"));
            await audit("story-edit");

            await inNewestWebview(async () => {
                await dial("Simulation");
                await (await browser.$(".sim-transport")).waitForExist({ timeout: 60_000 });
                await browser.pause(1500);
            });
            await audit("story-simulation");
        });
    }

    if (only === "all" || only === "encyclopedia") {
        it("walks the encyclopedia preview", async () => {
            await command("aet-eaw-edit.lsp.showEncyclopedia", object);
            await inNewestWebview(async () => {
                await (await browser.$(".right-dock")).waitForExist({ timeout: 120_000 });
                await browser.pause(4000);
            });
            await audit("encyclopedia-card");
        });
    }

    if (only === "all" || only === "preview") {
        it("walks the unit preview in Model, Animation and Gameplay", async () => {
            await command("aet-eaw-edit.lsp.previewAssembledUnit", unit);
            await inNewestWebview(async () => {
                await dial("Model");
                // The model and its textures arrive after the dock does.
                await browser.pause(8000);
            });
            await audit("preview-model", BACKDROPS.flat);

            await inNewestWebview(() => dial("Animation"));
            await audit("preview-animation", BACKDROPS.flat);

            await inNewestWebview(() => dial("Gameplay"));
            await audit("preview-gameplay", BACKDROPS.flat);

            await inNewestWebview(async () => {
                await openSceneSettings();
                await browser.pause(1000);
            });
            await audit("preview-scene-settings", BACKDROPS.flat);

            // The same stage over the two other backdrops; the flat one is put back for the next run.
            await inNewestWebview(() => backdrop("Stars"));
            await audit("preview-backdrop-stars", BACKDROPS.stars);
            await inNewestWebview(() => backdrop("Sky"));
            await audit("preview-backdrop-sky", BACKDROPS.sky);
            await inNewestWebview(() => backdrop("Flat"));
        });
    }

    if (only === "all" || only === "inspector") {
        it("walks the model inspector", async () => {
            await command("aet-eaw-edit.lsp.previewAssembledUnit", unit);
            await inNewestWebview(async () => {
                await dial("Model");
                await browser.pause(8000);
                await press(".bone-tree .bone-row");
                await press('button[title^="Inspect "]');
            });
            // The inspector opens beside the preview and is the newest panel.
            await browser.pause(4000);
            await inNewestWebview(async () => {
                const preview = await browser.execute(() => document.querySelector("button.rotary-pos") !== null);
                if (preview) throw new Error("The newest panel is the preview, not the inspector");
            });
            await audit("model-inspector");
        });
    }

    if (only === "all" || only === "texture") {
        it("walks the texture viewer", async () => {
            await command("aet-eaw-edit.lsp.viewTexture", texture);
            await inNewestWebview(async () => {
                await (await browser.$(".texture-viewer")).waitForExist({ timeout: 120_000 });
                await browser.pause(3000);
            });
            await audit("texture-viewer");
        });
    }

    if (only === "all" || only === "sound") {
        it("walks the sound player", async () => {
            await command("aet-eaw-edit.lsp.playSound", sound);
            await inNewestWebview(async () => {
                await (await browser.$(".sound-player")).waitForExist({ timeout: 120_000 });
                await browser.pause(3000);
            });
            await audit("sound-player");
        });
    }

    if (only === "all" || only === "whatsnew") {
        it("walks the What's New page", async () => {
            await command("aet-eaw-edit.whatsNew.open");
            await inNewestWebview(() => browser.pause(3000));
            await audit("whats-new");
        });
    }
});

// PRV-102 (#164): the animation set a preview plays. The Rebel pilot's model has no animations of its own
// and plays the infantry's through its animation override: the Animations title names that set, and its list
// offers the override, the model's own and every other model that has animations. Another one picked plays
// on the pilot and is marked as not the game's; the override puts the game's back. A model opened on its own
// has no override to offer.
import { browser, expect } from "@wdio/globals";
import { command, serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";

type Debug = Window & {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    aetDebugViewport?: any;
};

const PILL = ".dock-section-title button.anim-set-pill";
const FLYOUT = ".details-flyout.anim-set-flyout";

/** Clicks an element once it exists. Run inside the preview. */
async function press(selector: string): Promise<void> {
    const element = await browser.$(selector);
    await element.waitForExist({ timeout: 30_000 });
    await browser.execute((e) => (e as unknown as HTMLElement).click(), element);
    await browser.pause(400);
}

/** The clips the viewport holds, lower-cased. Run inside the preview. */
function clips(): Promise<string[]> {
    return browser.execute(() => {
        const v = (window as Debug).aetDebugViewport;
        return ((v?.animation.animationNames ?? []) as string[]).map((name) => name.toLowerCase());
    });
}

/** Waits until every clip the viewport holds starts with `prefix`, and there is one. */
async function clipsOf(prefix: string): Promise<void> {
    let held: string[] = [];
    await browser
        .waitUntil(async () => (held = await clips()).length > 0 && held.every((name) => name.startsWith(prefix)), {
            timeout: 120_000,
        })
        .catch(() => {
            throw new Error(`The viewport does not hold only ${prefix} clips: ${JSON.stringify(held.slice(0, 6))}`);
        });
}

interface Pill {
    text: string;
    chosen: boolean;
    title: string;
}

/** The pill in the Animations title. Run inside the preview. */
function pill(): Promise<Pill | null> {
    return browser.execute((selector: string) => {
        const button = document.querySelector<HTMLElement>(selector);
        return button
            ? {
                  text: (button.querySelector(".pill-value")?.textContent ?? "").trim(),
                  chosen: button.classList.contains("chosen"),
                  title: button.title,
              }
            : null;
    }, PILL);
}

interface Row {
    set: string;
    name: string;
    count: string;
    active: boolean;
    disabled: boolean;
    title: string;
}

/** The open list: its title and its rows. Run inside the preview. */
function list(): Promise<{ title: string; rows: Row[] } | null> {
    return browser.execute((selector: string) => {
        const flyout = document.querySelector<HTMLElement>(selector);
        if (!flyout) return null;
        const text = (root: Element, part: string): string => (root.querySelector(part)?.textContent ?? "").trim();
        return {
            title: text(flyout, ".details-title"),
            rows: Array.from(flyout.querySelectorAll<HTMLButtonElement>("button.anim-set-row")).map((row) => ({
                set: row.dataset.set ?? "",
                name: text(row, ".anim-set-name"),
                count: text(row, ".anim-set-count"),
                active: row.classList.contains("active"),
                disabled: row.disabled,
                title: row.title,
            })),
        };
    }, FLYOUT);
}

/** Opens the list and waits for the other models' rows. Run inside the preview. */
async function openList(): Promise<{ title: string; rows: Row[] }> {
    if ((await list()) === null) {
        await press(PILL);
    }
    let open: { title: string; rows: Row[] } | null = null;
    await browser.waitUntil(async () => ((open = await list())?.rows ?? []).some((row) => row.set === "other"), {
        timeout: 30_000,
        timeoutMsg: "The list of animation sets did not open with the other models",
    });
    return open!;
}

/** Waits for the subject and its clips, then turns to the Animation lens. Run inside the preview. */
async function animationLens(what: string): Promise<void> {
    await browser.waitUntil(
        async () =>
            browser.execute(() => {
                const v = (window as Debug).aetDebugViewport;
                return v !== undefined && v.parts.size > 0 && v.animation.animationNames.length > 0;
            }),
        { timeout: 120_000, timeoutMsg: `${what} or its clips did not load` },
    );
    await press('button.rotary-pos[title^="Animation"]');
}

describe("PRV-102", () => {
    before(async () => {
        await serverReady();
        await closeAll();
    });

    it("names the animation override as the set the pilot plays, beside the model's own", async () => {
        await command("aet-eaw-edit.lsp.previewAssembledUnit", "Rebel_Pilot");
        await inNewestWebview(async () => {
            await animationLens("The Rebel pilot");
            await clipsOf("ri_infantry_");

            expect(await pill()).toEqual({ text: "RI_INFANTRY", chosen: false, title: "Animation set - RI_INFANTRY" });

            const open = await openList();
            expect(open.title).toBe("RI_INFANTRY");
            const [override, own] = open.rows;
            expect(override).toMatchObject({ set: "override", name: "RI_INFANTRY", active: true, disabled: false });
            expect(override.title).toContain("Land_Model_Anim_Override_Name");
            expect(Number(override.count)).toBe((await clips()).length);
            expect(own).toMatchObject({ set: "own", name: "RI_PILOT", count: "0", active: false, disabled: false });

            // Beside the list of clips, never over it.
            const boxes = await browser.execute((selector: string) => {
                const flyout = document.querySelector(selector)!.getBoundingClientRect();
                const dock = document.querySelector(".right-dock")!;
                return { right: flyout.right, dock: dock.getBoundingClientRect().left };
            }, FLYOUT);
            expect(boxes.right).toBeLessThanOrEqual(boxes.dock);
        });
    });

    it("plays the animations of another model picked from the list, and says they are not the game's", async () => {
        await inNewestWebview(async () => {
            await openList();
            const field = await browser.$(`${FLYOUT} input.anim-set-search`);
            await field.setValue("ei_troop");
            await browser.waitUntil(
                async () => {
                    const others = ((await list())?.rows ?? []).filter((row) => row.set === "other");
                    return others.length > 0 && others.every((row) => row.name.includes("EI_TROOP"));
                },
                { timeout: 10_000, timeoutMsg: "The search did not narrow the list to EI_TROOP" },
            );

            await press(`${FLYOUT} button.anim-set-row[data-set="other"][data-model="EI_TROOPER"]`);
            await clipsOf("ei_trooper_");

            expect(await list()).toBeNull();
            const picked = await pill();
            expect(picked).toMatchObject({ text: "EI_TROOPER", chosen: true });
            expect(picked?.title).toContain("RI_INFANTRY");

            // The picked set plays on the pilot.
            await press('.play-card .play-card-button[aria-label="Idle"]');
            await browser.waitUntil(
                async () =>
                    browser.execute(() => (window as Debug).aetDebugViewport.animation.animationProgress().running as boolean),
                { timeout: 30_000, timeoutMsg: "A clip of the picked set did not start" },
            );
        });
    });

    it("goes back to the game's set from the list", async () => {
        await inNewestWebview(async () => {
            const open = await openList();
            expect(open.title).toBe("EI_TROOPER");
            expect(open.rows.filter((row) => row.active).map((row) => row.name)).toEqual(["EI_TROOPER"]);

            await press(`${FLYOUT} button.anim-set-row[data-set="override"]`);
            await clipsOf("ri_infantry_");
            expect(await pill()).toMatchObject({ text: "RI_INFANTRY", chosen: false });

            // The clip that was playing belongs to the set left behind: nothing of this set plays, and
            // the library says so by the rest pose.
            await browser.pause(1_000);
            const playing = await browser.execute(() => ({
                active: Array.from(document.querySelectorAll(".play-card.active .play-card-name")).map((name) =>
                    (name.textContent ?? "").trim(),
                ),
                running: (window as Debug).aetDebugViewport.animation.animationProgress().running as boolean,
                readout: (document.querySelector(".player-section .section-count")?.textContent ?? "").trim(),
            }));
            expect(playing).toEqual({ active: ["Rest pose"], running: false, readout: "no animation" });
        });
    });

    it("offers a model opened on its own no override, and says why", async () => {
        await closeAll();
        await command("aet-eaw-edit.lsp.previewModel", "RI_INFANTRY.ALO");
        await inNewestWebview(async () => {
            await animationLens("RI_INFANTRY.ALO");
            expect(await pill()).toMatchObject({ text: "RI_INFANTRY", chosen: false });

            const [override, own] = (await openList()).rows;
            expect(override).toMatchObject({ set: "override", disabled: true, active: false });
            expect(override.title).toBe("Animation override - No object on stage");
            expect(own).toMatchObject({ set: "own", name: "RI_INFANTRY", active: true });
        });
    });
});

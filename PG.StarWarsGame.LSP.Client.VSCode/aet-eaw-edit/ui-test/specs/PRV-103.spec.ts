// PRV-103 (#164): an animation set picked in a preview opened on an animation file. The preview opens with
// that one clip on its model. A set picked from the Animations title's list replaces it, another model's and
// the model's own alike, and the clips it holds are that set's.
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
    return browser.execute(() =>
        (((window as Debug).aetDebugViewport?.animation.animationNames ?? []) as string[]).map((name) => name.toLowerCase()),
    );
}

/** Waits for more than one clip, every one of them `prefix`'s. Run inside the preview. */
async function setOf(prefix: string): Promise<void> {
    let held: string[] = [];
    await browser
        .waitUntil(async () => (held = await clips()).length > 1 && held.every((name) => name.startsWith(prefix)), {
            timeout: 60_000,
        })
        .catch(() => {
            throw new Error(`The viewport does not hold the ${prefix} set: ${JSON.stringify(held.slice(0, 6))}`);
        });
}

describe("PRV-103", () => {
    before(async () => {
        await serverReady();
        await closeAll();
    });

    it("opens an animation with its one clip", async () => {
        await command("aet-eaw-edit.lsp.previewModel", "RI_INFANTRY_IDLE_00.ALA");
        await inNewestWebview(async () => {
            await browser.waitUntil(async () => (await clips()).length > 0, {
                timeout: 120_000,
                timeoutMsg: "The animation did not load on its model",
            });
            expect(await clips()).toHaveLength(1);
            expect((await clips())[0]).toContain("ri_infantry_idle_00");
        });
    });

    it("holds the clips of another model's set once it is picked", async () => {
        await inNewestWebview(async () => {
            await press('button.rotary-pos[title^="Animation"]');
            await press(PILL);
            const row = `${FLYOUT} button.anim-set-row[data-set="other"][data-model="EI_TROOPER"]`;
            await (await browser.$(`${FLYOUT} input.anim-set-search`)).setValue("ei_trooper");
            await press(row);
            await setOf("ei_trooper_");
        });
    });

    it("holds every clip of the model's own set once that is picked", async () => {
        await inNewestWebview(async () => {
            await press(PILL);
            await press(`${FLYOUT} button.anim-set-row[data-set="own"]`);
            await setOf("ri_infantry_");
        });
    });
});

// PRV-105 (#443): the blast ability's stages, on the shipped Peacebringer. Switched on, the ability shows the
// model's "buildup" parts for its Charge_Up_Seconds, 5 here, then the "charged" ones in their place. They stay
// until the ability is switched off, which stands for the shots the ship does not fire in the preview.
import { browser, expect } from "@wdio/globals";
import { command, serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";

type Stage = "none" | "buildup" | "charged" | "both";

/** Which of the blast's parts are drawn, effects included. Run inside the preview. */
function stage(): Promise<Stage> {
    return browser.execute(() => {
        const rows = (
            window as unknown as {
                aetDebugViewport: { rows: { treeItems(): { name: string; visible: boolean }[] } };
            }
        ).aetDebugViewport.rows.treeItems();
        const shown = (word: string): boolean =>
            rows.some((row) => row.visible && row.name.toLowerCase().includes(word));
        const buildup = shown("buildup");
        const charged = shown("charged");
        return buildup && charged ? "both" : buildup ? "buildup" : charged ? "charged" : "none";
    });
}

/** Presses the blast's key on the command bar. Run inside the preview. */
async function pressBlast(): Promise<void> {
    // The unit's first ability, so the bar's first key.
    const key = await browser.$(".ability-bar button.ability-key");
    await key.waitForExist({ timeout: 60_000 });
    await browser.execute((e) => (e as unknown as HTMLElement).click(), key);
}

describe("PRV-105", () => {
    before(async () => {
        await serverReady();
        await closeAll();
        await command("aet-eaw-edit.lsp.previewAssembledUnit", "The_Peacebringer");
        await inNewestWebview(async () => {
            const position = await browser.$('button.rotary-pos[title^="Gameplay"]');
            await position.waitForExist({ timeout: 120_000 });
            await browser.execute((e) => (e as unknown as HTMLElement).click(), position);
            await browser.waitUntil(
                () => browser.execute(() => document.querySelector(".load-cover") === null),
                { timeout: 180_000, timeoutMsg: "The Peacebringer did not finish loading" },
            );
        });
    });

    it("shows the build-up, then the charged weapon, and hides both once it is off", async () => {
        await inNewestWebview(async () => {
            expect(await stage()).toBe("none");

            await pressBlast();
            await browser.pause(1500);
            expect(await stage()).toBe("buildup");

            await browser.waitUntil(async () => (await stage()) !== "buildup", {
                timeout: 20_000,
                timeoutMsg: "The build-up never ended",
            });
            expect(await stage()).toBe("charged");

            await pressBlast();
            await browser.pause(300);
            expect(await stage()).toBe("none");
        });
    });
});

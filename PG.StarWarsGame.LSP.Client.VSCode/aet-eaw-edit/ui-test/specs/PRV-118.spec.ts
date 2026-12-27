// PRV-118: 'Reset the scene' puts the subject back as it loaded, and an explosion is an event of the scene
// as it was. The reset replayed every effect in the scene, the explosions of the destroyed hardpoints among
// them: all of them went off again as the unit came back whole.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { pause } from "./particles.js";
import { press } from "./preview.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { modelShown, openUnit } from "./unitPreview.js";

/** The effects an event played once that are still in the scene. Run inside the preview. */
async function playedOnce(): Promise<number> {
    return browser.execute(() => {
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        return [...v.particles.particleSystems.values()].filter((entry: any) => entry.origin !== "model").length;
    });
}

describe("PRV-118", () => {
    before(async () => {
        await serverReady();
    });

    it("takes the hardpoints' explosions out of the scene at a reset", async () => {
        await openUnit("Interdictor_Cruiser");
        await inNewestWebview(async () => {
            await modelShown();
            await press('button.rotary-pos[title^="Gameplay"]');
            await press('button[title="Destroy all hardpoints"]');
            await browser.waitUntil(async () => (await playedOnce()) > 0, {
                timeout: 30_000,
                interval: 50,
                timeoutMsg: "No hardpoint's explosion was played",
            });

            await press('button[title^="Reset the scene"]');
            expect(await playedOnce()).toBe(0);
            await pause(1_000);
            expect(await playedOnce()).toBe(0);
        });
        await closeAll();
    });
});

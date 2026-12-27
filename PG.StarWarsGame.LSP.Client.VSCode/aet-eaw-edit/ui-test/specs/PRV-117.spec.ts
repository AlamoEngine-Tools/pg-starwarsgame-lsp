// PRV-117: an ability that ends takes its effect away slowly, the way it appeared. The interdictor's gravity
// well vanished in the frame Interdict ended; it stops spawning and stays drawn until the particles already
// out have finished.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { press } from "./preview.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { abilityKeys, modelShown, openUnit, pressAbility } from "./unitPreview.js";

interface Well {
    live: number;
    drawn: boolean;
    heldBy: string[];
}

/** The gravity well's effect as its last frame left it. Run inside the preview. */
async function well(): Promise<Well> {
    return browser.execute(() => {
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        for (const entry of v.particles.particleSystems.values()) {
            if (!/^pgw_/i.test(entry.proxyName ?? "")) continue;
            let live = 0;
            for (let i = 0; i < entry.system.emitters.length; i++) live += entry.instance.emitterParticles(i).length;
            return { live, drawn: entry.instance.root.visible as boolean, heldBy: entry.instance.heldBy as string[] };
        }
        return { live: -1, drawn: false, heldBy: [] };
    });
}

async function wellWhen(test: (well: Well) => boolean, message: string): Promise<Well> {
    let found: Well = { live: -1, drawn: false, heldBy: [] };
    await browser.waitUntil(async () => test((found = await well())), { timeout: 60_000, interval: 100, timeoutMsg: message });
    return found;
}

describe("PRV-117", () => {
    before(async () => {
        await serverReady();
    });

    it("lets the gravity well trail away when Interdict ends, and takes it off once it is spent", async () => {
        await openUnit("Interdictor_Cruiser");
        await inNewestWebview(async () => {
            await modelShown();
            await press('button.rotary-pos[title^="Gameplay"]');
            const key = (await abilityKeys()).find((k) => k.title.includes("(INTERDICT)"))!;
            expect(await well()).toEqual({ live: 0, drawn: false, heldBy: [] });

            await pressAbility(key.label);
            await wellWhen((w) => w.drawn && w.live > 20, "The gravity well never ran");

            await pressAbility(key.label);
            const ended = await well();
            console.log("PRV-117 as Interdict ended: " + JSON.stringify(ended));
            expect(ended.drawn).toBe(true);
            expect(ended.live).toBeGreaterThan(0);
            expect(ended.heldBy).toEqual(["fading"]);

            const spent = await wellWhen((w) => !w.drawn, "The gravity well never left the screen");
            expect(spent).toEqual({ live: 0, drawn: false, heldBy: [] });
        });
        await closeAll();
    });
});

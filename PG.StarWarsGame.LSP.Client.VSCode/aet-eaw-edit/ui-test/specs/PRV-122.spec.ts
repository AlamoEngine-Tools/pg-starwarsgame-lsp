// PRV-122: an effect that a change of the damage level hides trails away. The game stops such an effect
// emitting and lets the particles in flight finish, as for every hide of the model's own; the preview took it
// off the screen in the frame the level changed.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { modelShown, openUnit } from "./unitPreview.js";

interface Effect {
    name: string;
    live: number;
    drawn: boolean;
    heldBy: string[];
}

/** The effects whose proxy is tagged for this damage level. Run inside the preview. */
async function effectsOfLevel(alt: number): Promise<Effect[]> {
    return browser.execute((alt: number) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        const found: { name: string; live: number; drawn: boolean; heldBy: string[] }[] = [];
        for (const entry of v.particles.particleSystems.values()) {
            const name: string = entry.proxyName ?? "";
            if (!name.toUpperCase().endsWith(`_ALT${alt}`)) continue;
            let live = 0;
            for (let i = 0; i < entry.system.emitters.length; i++) live += entry.instance.emitterParticles(i).length;
            found.push({ name, live, drawn: entry.instance.root.visible, heldBy: entry.instance.heldBy });
        }
        return found;
    }, alt);
}

/** Shows the model at a damage level, at the detail level it stands at. Run inside the preview. */
async function setDamageLevel(alt: number): Promise<void> {
    await browser.execute((alt: number) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        v.levels.setLevels(alt, v.levels.lod);
    }, alt);
}

describe("PRV-122", () => {
    before(async () => {
        await serverReady();
    });

    it("lets the effects of a damage level trail away when the level changes", async () => {
        await openUnit("AT_AT_Walker");
        await inNewestWebview(async () => {
            await modelShown();
            await setDamageLevel(1);
            await browser.waitUntil(async () => (await effectsOfLevel(1)).some((e) => e.drawn && e.live > 3), {
                timeout: 30_000,
                interval: 100,
                timeoutMsg: "No effect of damage level 1 ran at that level",
            });
            const running = (await effectsOfLevel(1)).filter((e) => e.drawn && e.live > 3).map((e) => e.name);

            await setDamageLevel(2);
            const after = (await effectsOfLevel(1)).filter((e) => running.includes(e.name));
            console.log("PRV-122 as the level changed: " + JSON.stringify(after));
            expect(after.some((e) => e.live > 0)).toBe(true);
            for (const effect of after.filter((e) => e.live > 0)) {
                expect(effect.drawn).toBe(true);
                expect(effect.heldBy).toEqual(["fading"]);
            }

            await browser.waitUntil(async () => (await effectsOfLevel(1)).every((e) => !e.drawn), {
                timeout: 60_000,
                interval: 250,
                timeoutMsg: "An effect of damage level 1 stayed on screen at level 2",
            });
            for (const effect of await effectsOfLevel(1)) {
                expect(effect.live).toBe(0);
            }
        });
        await closeAll();
    });
});

// PRV-132: an ability's key shows what the game shows on the unit when the ability is used. A troop
// deployment plays its five clips on the carrier, one after another, the troop drop once for each drop the
// game makes until the spawned company is out, and lets its key go at the end. An
// ability whose own record names an effect starts that effect where the game puts it: a self-destruct on
// the bone it lists. An ability whose effect goes on its target has nothing to show on the unit, and its
// key is disabled with that reason. A model's deploy clips were every ability's before, and an effect or a
// bone alone made a key live that started nothing.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { pause } from "./particles.js";
import { press } from "./preview.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { abilityKeys, modelShown, openUnit, pressAbility } from "./unitPreview.js";

/** The key of one ability type, by the type its tooltip names. Run inside the preview, in Gameplay. */
async function keyOf(type: string) {
    const key = (await abilityKeys()).find((k) => k.title.includes(`(${type})`));
    if (key === undefined) throw new Error(`No key for ${type}`);
    return key;
}

/** The clip on the playhead and how far it has run, or null for none. Run inside the preview. */
async function clipPlaying(): Promise<{ name: string; time: number } | null> {
    return browser.execute(() => {
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        const action = v.animation.active.action ?? null;
        return action === null ? null : { name: action.getClip().name as string, time: action.time as number };
    });
}

/** The effects the Gameplay lens started by name: each one's id and the bone it rides. Run inside the preview. */
async function startedEffects(): Promise<{ id: string; bone: string | null; part: string | null }[]> {
    return browser.execute(() => {
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        return [...v.particles.particleSystems.values()]
            .filter((entry: any) => String(entry.id).startsWith("ability:"))
            .map((entry: any) => ({
                id: entry.id as string,
                bone: (entry.attachBone ?? null) as string | null,
                part: (entry.attachToPartId ?? null) as string | null,
            }));
    });
}

describe("PRV-132", () => {
    before(async () => {
        await serverReady();
    });

    it("plays a troop deployment's clips in the game's order, the troop drop three times, and lets the key go", async () => {
        await openUnit("AT_AT_Walker");
        const read = await inNewestWebview(async () => {
            await modelShown();
            await press('button.rotary-pos[title^="Gameplay"]');
            await pause(1_000);
            const key = await keyOf("DEPLOY_TROOPERS");
            await pressAbility(key.label);

            // The clips as they come onto the playhead until the key lets go: a clip is named when it
            // comes on, and again when it starts over.
            const played: string[] = [];
            let last = 0;
            await browser.waitUntil(
                async () => {
                    const clip = await clipPlaying();
                    if (clip !== null) {
                        if (played[played.length - 1] !== clip.name || clip.time < last - 0.05) {
                            played.push(clip.name);
                        }
                        last = clip.time;
                    }
                    return played.length >= 5 && !(await keyOf("DEPLOY_TROOPERS")).pressed;
                },
                { timeout: 120_000, interval: 100, timeoutMsg: `The deployment did not run to its end: ${played.join(", ")}` },
            );
            return { key, played };
        }, 240_000);
        await closeAll();

        console.log("PRV-132 deployment: " + JSON.stringify(read));
        expect(read.key.disabled).toBe(false);
        // The squad the walker drops has nine troopers and the model three rope bones: three drops.
        expect(read.key.title).toContain("7 animations in a row");
        expect(read.played.map((clip) => clip.toLowerCase())).toEqual([
            "ev_at-at_deploy_00",
            "ev_at-at_rope_drop_00",
            "ev_at-at_troopdrop_00",
            "ev_at-at_troopdrop_00",
            "ev_at-at_troopdrop_00",
            "ev_at-at_rope_lift_00",
            "ev_at-at_undeploy_00",
        ]);
    });

    it("starts a self-destruct's effect on the bone the ability lists, and takes it away again", async () => {
        await openUnit("MZ8_Pulse_Cannon_Tank");
        const read = await inNewestWebview(async () => {
            await modelShown();
            await press('button.rotary-pos[title^="Gameplay"]');
            await pause(1_000);
            const key = await keyOf("SELF_DESTRUCT");
            const before = await startedEffects();

            await pressAbility(key.label);
            let on: { id: string; bone: string | null; part: string | null }[] = [];
            await browser.waitUntil(async () => (on = await startedEffects()).length > 0, {
                timeout: 30_000,
                timeoutMsg: "The self-destruct started no effect",
            });
            const clip = await clipPlaying();

            await pressAbility(key.label);
            await browser.waitUntil(async () => (await startedEffects()).length === 0, {
                timeout: 10_000,
                timeoutMsg: "The self-destruct's effect stayed after the ability went off",
            });
            return { key, before, on, clip };
        });
        await closeAll();

        console.log("PRV-132 self-destruct: " + JSON.stringify(read));
        expect(read.key.disabled).toBe(false);
        expect(read.before).toEqual([]);
        expect(read.on).toEqual([{ id: "ability:SELF_DESTRUCT", bone: "b_overheat_00", part: "hull" }]);
        // The tank's deploy clip is its deployment's, not this ability's.
        expect(read.clip === null || !/deploy/i.test(read.clip.name)).toBe(true);
    });

    it("disables the key of an ability whose effect goes on its target, and says so", async () => {
        await openUnit("Home_One");
        const key = await inNewestWebview(async () => {
            await modelShown();
            await press('button.rotary-pos[title^="Gameplay"]');
            await pause(1_000);
            return keyOf("CONCENTRATE_FIRE");
        });
        await closeAll();

        console.log("PRV-132 concentrate fire: " + JSON.stringify(key));
        expect(key.disabled).toBe(true);
        expect(key.title).toContain("CONCENTRATE_FIRE - the effect is on the target");
    });
});

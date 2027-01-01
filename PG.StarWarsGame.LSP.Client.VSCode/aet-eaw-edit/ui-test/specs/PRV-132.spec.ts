// PRV-132: an ability's key shows what the game shows on the unit when the ability is used. A troop
// deployment plays its five clips on the carrier, one after another, the troop drop once for each drop the
// game makes until the spawned company is out, and lets its key go at the end. An
// ability whose own record names an effect starts that effect where the game puts it: a self-destruct on
// the bone it lists. A self-destruct counts down: the model's light turns red until the countdown ends, its
// own clip runs so that it ends then, and at the end the blast its ability names goes off where the unit is
// and the unit dies, the red light gone with it. An ability whose effect goes on its target has
// nothing to show on the unit, and its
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

type Playing = { name: string; time: number; length: number } | null;

/** The clip on the playhead and how far it has run, or null for none. Run inside the preview. */
async function clipPlaying(): Promise<Playing> {
    return browser.execute(() => {
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        const action = v.animation.active.action ?? null;
        return action === null
            ? null
            : {
                  name: action.getClip().name as string,
                  time: action.time as number,
                  length: action.getClip().duration as number,
              };
    });
}

/** The light the unit's model is drawn with, as red, green and blue factors. Run inside the preview. */
async function lightScale(): Promise<number[]> {
    return browser.execute(() => {
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        const look = v.animation.lookOf("subject");
        return [look.r, look.g, look.b].map((part: number) => Math.round(part * 100) / 100);
    });
}

/** Whether each part of the unit is drawn: a destroyed unit's parts are taken away. Run inside the preview. */
async function partsDrawn(): Promise<boolean[]> {
    return browser.execute(() => {
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        return [...v.turret.context.parts.values()].map((part: any) => part.root.visible as boolean);
    });
}

/**
 * The blasts in the scene, each by the kind its id names: "abilityblast" for the one an ability sets off,
 * "deathblast" for the unit's own. Run inside the preview.
 */
async function blasts(): Promise<string[]> {
    return browser.execute(() => {
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        return [...v.particles.particleSystems.values()]
            .map((entry: any) => String(entry.id).split(":")[0])
            .filter((kind: string) => kind === "abilityblast" || kind === "deathblast");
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

    it("counts a self-destruct down: its effect on the listed bone, the light turning red, the blast and the death at the end", async () => {
        await openUnit("MZ8_Pulse_Cannon_Tank");
        const read = await inNewestWebview(async () => {
            await modelShown();
            await press('button.rotary-pos[title^="Gameplay"]');
            await pause(1_000);
            const key = await keyOf("SELF_DESTRUCT");
            const before = await startedEffects();
            const plain = { light: await lightScale(), parts: await partsDrawn() };

            await pressAbility(key.label);
            let on: { id: string; bone: string | null; part: string | null }[] = [];
            await browser.waitUntil(async () => (on = await startedEffects()).length > 0, {
                timeout: 30_000,
                timeoutMsg: "The self-destruct started no effect",
            });
            const clip = await clipPlaying();

            // The tank counts two seconds down. Under way, its light is between its own and full red.
            await pause(700);
            const mid = await lightScale();

            // At the countdown's end the unit dies and the key lets go.
            await browser.waitUntil(async () => !(await keyOf("SELF_DESTRUCT")).pressed, {
                timeout: 15_000,
                timeoutMsg: "The self-destruct's key stayed pressed after its countdown",
            });
            // The light as it is right after the end, then the blasts that went off, for as long as they
            // take to come onto the stage.
            const light = await lightScale();
            const went = new Set<string>();
            for (let tries = 0; tries < 25 && went.size < 2; tries++) {
                for (const kind of await blasts()) {
                    went.add(kind);
                }
                await pause(200);
            }
            const after = {
                light,
                blasts: [...went].sort(),
                parts: await partsDrawn(),
                effects: await startedEffects(),
            };
            return { key, before, plain, on, clip, mid, after };
        });
        await closeAll();

        console.log("PRV-132 self-destruct: " + JSON.stringify(read));
        expect(read.key.disabled).toBe(false);
        expect(read.before).toEqual([]);
        expect(read.plain.light).toEqual([1, 1, 1]);
        expect(read.on).toEqual([{ id: "ability:SELF_DESTRUCT", bone: "b_overheat_00", part: "hull" }]);
        // The tank's deploy clip is its deployment's, not this ability's.
        expect(read.clip === null || !/deploy/i.test(read.clip.name)).toBe(true);
        // On its way from (1, 1, 1) to (3, 0, 0): more red, less green and blue.
        expect(read.mid[0]).toBeGreaterThan(1.2);
        expect(read.mid[1]).toBeLessThan(0.9);
        expect(read.mid[2]).toBeLessThan(0.9);
        // Destroyed: the unit's own parts are taken off the stage, and what the key held with them.
        expect(read.plain.parts.length).toBeGreaterThan(0);
        expect(read.plain.parts).not.toContain(false);
        expect(read.after.parts).not.toContain(true);
        expect(read.after.effects).toEqual([]);
        // The red is the living unit's: it is gone at the death, and does not fade over the wreck.
        expect(read.after.light).toEqual([1, 1, 1]);
        // Two blasts: the one the ability's spawned object goes off with, and the unit's own death explosion.
        expect(read.after.blasts).toEqual(["abilityblast", "deathblast"]);
    });

    it("runs a self-destruct's own clip so that it ends with the countdown", async () => {
        await openUnit("TIE_Crawler");
        const read = await inNewestWebview(async () => {
            await modelShown();
            await press('button.rotary-pos[title^="Gameplay"]');
            await pause(1_000);
            const key = await keyOf("SELF_DESTRUCT");
            if (key.disabled) {
                return { key, clip: null as Playing };
            }

            await pressAbility(key.label);
            const seen: { clip: Playing } = { clip: null };
            await browser.waitUntil(
                async () => {
                    seen.clip = await clipPlaying();
                    return seen.clip !== null && /self_destruct/i.test(seen.clip.name);
                },
                { timeout: 10_000, timeoutMsg: "The self-destruct's clip did not come onto the playhead" },
            );
            return { key, clip: seen.clip };
        });
        await closeAll();

        console.log("PRV-132 self-destruct clip: " + JSON.stringify(read));
        // The crawler's ability names no effect: the countdown is what it shows.
        expect(read.key.disabled).toBe(false);
        expect(read.clip).not.toBeNull();
        // Two seconds of countdown: the clip starts two seconds before its end, or at its start if shorter.
        expect(read.clip!.time).toBeGreaterThanOrEqual(Math.max(0, read.clip!.length - 2) - 0.05);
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

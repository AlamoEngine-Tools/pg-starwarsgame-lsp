// PRV-104 (#445, #447): two clips at once, on the shipped AT-ST, whose type writes Attack_Animation_Is_Overlay.
// An attack picked while the idle runs plays over it: the guns recoil, the idle stays the clip in the player,
// and once the attack is done the idle has the guns back. A walk left for the idle fades out under it.
import { browser, expect } from "@wdio/globals";
import { command, serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";

type Debug = Window & {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    aetDebugViewport?: any;
    aetSamples?: { clip: string | null; gun: number[]; fading: boolean }[];
};

/** Records the clip running and where the gun's bone sits, on every frame from now on. Run inside the preview. */
function record(): Promise<void> {
    return browser.execute(() => {
        const page = window as Debug;
        const samples: NonNullable<Debug["aetSamples"]> = [];
        page.aetSamples = samples;
        const look = (): void => {
            if (page.aetSamples !== samples) {
                return;
            }
            const active = page.aetDebugViewport.animation.active;
            const gun = [...active.nodeByName].find(([name]: [string]) => name.startsWith("B_Gun01"))?.[1];
            samples.push({
                clip: active.action?.getClip().name ?? null,
                gun: gun.position.toArray(),
                fading: (active.fading ?? null) !== null,
            });
            requestAnimationFrame(look);
        };
        look();
    });
}

function samples(): Promise<NonNullable<Debug["aetSamples"]>> {
    return browser.execute(() => (window as Debug).aetSamples ?? []);
}

/** How far the gun's bone got from where it was on the first frame recorded. */
function recoil(seen: { gun: number[] }[]): number {
    const from = seen[0].gun;
    return Math.max(...seen.map(({ gun }) => Math.hypot(...gun.map((v, i) => v - from[i]))));
}

/** Presses the play button of the action card with this name. Run inside the preview. */
async function play(name: string): Promise<void> {
    const button = await browser.$(`button.play-card-button[aria-label="${name}"]`);
    await button.waitForExist({ timeout: 60_000 });
    await browser.execute((e) => (e as unknown as HTMLElement).click(), button);
}

describe("PRV-104", () => {
    before(async () => {
        await serverReady();
        await closeAll();
        await command("aet-eaw-edit.lsp.previewAssembledUnit", "AT_ST_Walker");
    });

    it("plays an attack over the idle and drops it once it is done", async () => {
        await inNewestWebview(async () => {
            const lens = await browser.$('button.rotary-pos[title^="Animation"]');
            await lens.waitForExist({ timeout: 120_000 });
            await browser.execute((e) => (e as unknown as HTMLElement).click(), lens);
            await browser.waitUntil(
                () => browser.execute(() => ((window as Debug).aetDebugViewport?.animation.animationNames ?? []).length > 1),
                { timeout: 120_000, timeoutMsg: "The AT-ST's clips did not load" },
            );

            await play("Idle");
            await browser.pause(1000);
            await record();
            await browser.pause(300);
            await play("Attack");
            await browser.pause(1500);

            const seen = await samples();
            expect([...new Set(seen.map(({ clip }) => clip?.toLowerCase().includes("_idle_")))]).toEqual([true]);
            expect(recoil(seen)).toBeGreaterThan(0.01);
            expect(recoil([seen[0], seen[seen.length - 1]])).toBeLessThan(0.001);
        });
    });

    it("fades the walk out under the idle", async () => {
        await inNewestWebview(async () => {
            await play("Move");
            await browser.pause(800);
            await record();
            await play("Idle");
            await browser.pause(1500);

            const seen = await samples();
            expect(seen.some(({ fading }) => fading)).toBe(true);
            expect(seen[seen.length - 1].fading).toBe(false);
            expect(seen[seen.length - 1].clip?.toLowerCase()).toContain("_idle_");
        });
    });
});

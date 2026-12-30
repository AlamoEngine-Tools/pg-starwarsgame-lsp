// PRV-120: what is blended is drawn in the game's order. A particle system is drawn whole: its emitters in
// their own order, and no emitter of a nearer system before one of a farther system. The preview ordered
// every emitter of the scene by its place inside its own system and by nothing else, so on a ship with many
// fires the smoke of a near fire was drawn before the flames of a far one. And an emitter of the alpha, depth
// sprite alpha, opaque or bump mode draws its particles the farthest first; they were drawn as they were held.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { emitterProbes } from "./particles.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { modelShown, openUnit } from "./unitPreview.js";

/** One emitter as the last frame drew it. */
interface Drawn {
    system: string;
    /** Its place in its system's own order. */
    rank: number;
    /** The squared distance from the camera to the centre of the box round its system's particles. */
    distance: number;
}

/**
 * The emitters that hold particles, in the order the renderer drew them in one frame. Each emitter's mesh is
 * told when it is drawn, which is the renderer's own word on the order. Run inside the preview.
 */
async function drawnEmitters(): Promise<Drawn[]> {
    await browser.execute(() => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        const log: [number, unknown][] = [];
        (window as unknown as { aetDrawn: [number, unknown][] }).aetDrawn = log;
        for (const entry of v.particles.particleSystems.values()) {
            for (let i = 0; i < entry.system.emitters.length; i++) {
                const mesh = entry.instance.emitterMesh(i);
                if (mesh !== null) {
                    mesh.onBeforeRender = (): void => {
                        log.push([v.renderer.info.render.frame, mesh]);
                    };
                }
            }
        }
    });
    await browser.pause(400);
    return browser.execute(() => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        const log = (window as unknown as { aetDrawn: [number, unknown][] }).aetDrawn;
        const eye = v.camera.getWorldPosition(v.camera.position.clone());
        const byMesh = new Map<unknown, { system: string; rank: number; distance: number }>();
        for (const [id, entry] of v.particles.particleSystems) {
            const min = [Infinity, Infinity, Infinity];
            const max = [-Infinity, -Infinity, -Infinity];
            const holding: number[] = [];
            for (let i = 0; i < entry.system.emitters.length; i++) {
                const live = entry.instance.emitterParticles(i) as { position: { x: number; y: number; z: number } }[];
                if (live.length > 0) holding.push(i);
                for (const { position } of live) {
                    [position.x, position.y, position.z].forEach((at, axis) => {
                        min[axis] = Math.min(min[axis], at);
                        max[axis] = Math.max(max[axis], at);
                    });
                }
            }
            if (holding.length === 0) continue;
            const scale = entry.scaleFactor ?? 1;
            const root = entry.instance.root;
            root.updateWorldMatrix(true, false);
            const centre = eye
                .clone()
                .set(((min[0] + max[0]) / 2) * scale, ((min[1] + max[1]) / 2) * scale, ((min[2] + max[2]) / 2) * scale)
                .applyMatrix4(root.matrixWorld);
            const order: number[] = entry.instance.drawOrder();
            for (let i = 0; i < entry.system.emitters.length; i++) {
                delete entry.instance.emitterMesh(i)?.onBeforeRender;
            }
            for (const i of holding) {
                byMesh.set(entry.instance.emitterMesh(i), {
                    system: id,
                    rank: order.indexOf(i),
                    distance: centre.distanceToSquared(eye),
                });
            }
        }
        // The last frame drawn: nothing has moved since.
        const last = log.length === 0 ? -1 : log[log.length - 1][0];
        return log
            .filter(([frame]) => frame === last)
            .map(([, mesh]) => byMesh.get(mesh))
            .filter((one) => one !== undefined) as never;
    });
}

/** Shows every effect of the unit, as a tick on each of their rows does. Run inside the preview. */
async function showEveryEffect(): Promise<void> {
    await browser.execute(() => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        v.rows.setItemsVisible(
            [...v.particles.particleSystems.keys()].map((id) => v.rows.rowForSystem(id)),
            true,
        );
    });
}

describe("PRV-120", () => {
    before(async () => {
        await serverReady();
    });

    beforeEach(async () => {
        await openUnit("Interdictor_Cruiser");
    });

    afterEach(async () => {
        await closeAll();
    });

    it("draws each particle system whole, the farthest first", async () => {
        const drawn = await inNewestWebview(async () => {
            await modelShown();
            await showEveryEffect();
            let found: Drawn[] = [];
            // Ten systems, two of them with more than one emitter that holds particles by now.
            await browser.waitUntil(
                async () => {
                    found = await drawnEmitters();
                    const systems = new Map<string, number>();
                    for (const { system } of found) systems.set(system, (systems.get(system) ?? 0) + 1);
                    return systems.size >= 10 && [...systems.values()].filter((count) => count > 1).length >= 2;
                },
                { timeout: 60_000, interval: 250, timeoutMsg: "Too few particle systems were drawn, or too few with several emitters" },
            );
            return found;
        });

        // A run is the emitters of one system drawn one after another.
        const runs: Drawn[][] = [];
        for (const one of drawn) {
            const last = runs[runs.length - 1];
            if (last !== undefined && last[0].system === one.system) last.push(one);
            else runs.push([one]);
        }
        console.log(`PRV-120: ${drawn.length} emitters of ${new Set(drawn.map((d) => d.system)).size} systems in ${runs.length} runs`);
        expect(runs.some((run) => run.length > 1)).toBe(true);
        expect(runs.length).toBe(new Set(drawn.map((d) => d.system)).size);
        for (const run of runs) {
            expect(run.map((d) => d.rank)).toEqual([...run.map((d) => d.rank)].sort((a, b) => a - b));
        }
        const distances = runs.map((run) => run[0].distance);
        for (let at = 1; at < distances.length; at++) {
            expect(distances[at]).toBeLessThanOrEqual(distances[at - 1] * (1 + 1e-6));
        }
    });

    it("draws the particles of a live emitter of a sorted mode the farthest first", async () => {
        const sorted = await inNewestWebview(async () => {
            await modelShown();
            await showEveryEffect();
            let found: number[][] = [];
            await browser.waitUntil(
                async () =>
                    (found = (await emitterProbes())
                        .filter((e) => !e.frozen && e.drawDepths !== null && e.drawDepths.length > 3)
                        .map((e) => e.drawDepths!)).length > 0,
                { timeout: 60_000, interval: 250, timeoutMsg: "No live emitter draws its particles by depth" },
            );
            return found;
        });

        for (const depths of sorted) {
            expect(depths).toEqual([...depths].sort((a, b) => b - a));
        }
    });
});

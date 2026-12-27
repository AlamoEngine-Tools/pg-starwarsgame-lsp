// PRV-121: an emitter emits the moment it starts. The game emits a continuous emitter's first particle as
// soon as its delay has passed, and one more for every interval of its rate after that. The preview waited one
// interval before the first: half a second for the two-a-second emitter of the interdictor's gravity well, a
// whole second for a one-a-second engine glow - after every start, and after every switch off and on.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { modelShown, openUnit } from "./unitPreview.js";

// Two emitters, both without a delay: two particles a second, and thirty.
const WELL = "pgw_grav_well";

/**
 * Shows the effect and says how many particles each of its emitters has after the third frame drawn from
 * then on: some fifty milliseconds at most. Run inside the preview.
 */
async function shownFor3Frames(name: string): Promise<number[]> {
    return browser.executeAsync((name: string, done: (counts: number[]) => void) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        const [id] = [...v.particles.particleSystems].find(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            ([, entry]: [string, any]) => (entry.proxyName ?? "").toLowerCase() === name,
        ) as [string, unknown];
        v.rows.setItemsVisible([v.rows.rowForSystem(id)], true);
        let frames = 0;
        const next = (): void => {
            if (++frames < 3) {
                requestAnimationFrame(next);
                return;
            }
            const entry = v.particles.particleSystems.get(id);
            done(
                entry.system.emitters.map(
                    (_: unknown, index: number) => entry.instance.emitterParticles(index).length as number,
                ),
            );
        };
        requestAnimationFrame(next);
    }, name);
}

describe("PRV-121", () => {
    before(async () => {
        await serverReady();
    });

    it("has a particle of every emitter out within three frames of the effect being shown", async () => {
        await openUnit("Interdictor_Cruiser");
        const counts = await inNewestWebview(async () => {
            await modelShown();
            return shownFor3Frames(WELL);
        });
        await closeAll();

        console.log("PRV-121: " + JSON.stringify(counts));
        expect(counts.length).toBe(2);
        for (const count of counts) {
            expect(count).toBeGreaterThan(0);
        }
    });
});

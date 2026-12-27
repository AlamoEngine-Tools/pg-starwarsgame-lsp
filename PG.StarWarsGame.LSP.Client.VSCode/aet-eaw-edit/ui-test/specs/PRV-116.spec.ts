// PRV-116: a turret's drag handles are drawn around the turret. They were sized from the whole model - six
// hundredths of its span - which on a capital ship stood far outside the turrets, and that span was the one
// measured when the first part arrived: with a turret model landing before its hull, one turret's.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { modelShown, openUnit } from "./unitPreview.js";

interface Handles {
    /** The model's span as the preview remembers it, and measured anew. */
    span: number;
    fresh: number;
    /** Each turret's track radius, and how far what its bone carries reaches from the bone. */
    handles: { id: string; radius: number; reach: number }[];
}

/** Run inside the preview. */
async function handles(): Promise<Handles> {
    return browser.execute(() => {
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        const found: { id: string; radius: number; reach: number }[] = [];
        for (const [id, nodes] of v.turret.turretHandleNodes) {
            let reach = 0;
            for (const piece of v.turret.turretShapes.get(id) ?? []) {
                const { min, max } = piece.box;
                reach = Math.max(
                    reach,
                    Math.hypot(
                        Math.max(Math.abs(min.x), Math.abs(max.x)),
                        Math.max(Math.abs(min.y), Math.abs(max.y)),
                        Math.max(Math.abs(min.z), Math.abs(max.z)),
                    ),
                );
            }
            found.push({ id, radius: nodes.yaw.radius, reach });
        }
        const span = v.cameraRig.modelSpan();
        v.cameraRig.forgetSpan();
        return { span, fresh: v.cameraRig.modelSpan(), handles: found };
    });
}

describe("PRV-116", () => {
    before(async () => {
        await serverReady();
    });

    it("draws the AT-AT's handles around its head, and knows the size of the whole model", async () => {
        await openUnit("AT_AT_Walker");
        const read = await inNewestWebview(async () => {
            await modelShown();
            return handles();
        });
        await closeAll();

        console.log("PRV-116: " + JSON.stringify(read));
        expect(read.handles.length).toBeGreaterThan(0);
        for (const handle of read.handles) {
            expect(handle.reach).toBeGreaterThan(0);
            expect(Math.abs(handle.radius - 1.25 * handle.reach)).toBeLessThan(0.01);
        }
        expect(Math.abs(read.span - read.fresh)).toBeLessThan(0.01);
    });
});

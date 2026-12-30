// PRV-125: a turret's drag handles are drawn around the turret as it is drawn. They were sized from the whole
// model - six hundredths of its span - which on a capital ship stood far outside the turrets, and that span was
// the one measured when the first part arrived: with a turret model landing before its hull, one turret's. Sized
// by the turret instead, they counted every mesh under its bone: the AT-AT's muzzle flashes, which the model
// keeps switched off, reach half again as far as its head, and the track stood at twice the gun tips.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { modelShown, openUnit } from "./unitPreview.js";

interface Handles {
    /** The model's span as the preview remembers it, and measured anew. */
    span: number;
    fresh: number;
    /** Each turret's track radius, and how far what the preview draws of it reaches from its bone. */
    handles: { id: string; radius: number; drawn: number }[];
}

/** Run inside the preview. */
async function handles(): Promise<Handles> {
    return browser.execute(() => {
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        const found: { id: string; radius: number; drawn: number }[] = [];
        for (const [id, nodes] of v.turret.turretHandleNodes) {
            let drawn = 0;
            for (const piece of v.turret.turretShapes.get(id) ?? []) {
                if (!v.turret.context.levels.drawn(piece.mesh)) {
                    continue;
                }
                const { min, max } = piece.box;
                drawn = Math.max(
                    drawn,
                    Math.hypot(
                        Math.max(Math.abs(min.x), Math.abs(max.x)),
                        Math.max(Math.abs(min.y), Math.abs(max.y)),
                        Math.max(Math.abs(min.z), Math.abs(max.z)),
                    ),
                );
            }
            found.push({ id, radius: nodes.yaw.radius, drawn });
        }
        const span = v.cameraRig.modelSpan();
        v.cameraRig.forgetSpan();
        return { span, fresh: v.cameraRig.modelSpan(), handles: found };
    });
}

describe("PRV-125", () => {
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

        console.log("PRV-125: " + JSON.stringify(read));
        expect(read.handles.length).toBeGreaterThan(0);
        for (const handle of read.handles) {
            expect(handle.drawn).toBeGreaterThan(0);
            expect(Math.abs(handle.radius - 1.1 * handle.drawn)).toBeLessThan(0.01);
        }
        expect(Math.abs(read.span - read.fresh)).toBeLessThan(0.01);
    });
});

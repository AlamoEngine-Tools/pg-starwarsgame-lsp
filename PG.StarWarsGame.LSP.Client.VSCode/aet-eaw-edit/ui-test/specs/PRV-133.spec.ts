// PRV-133: the camera aims at a skinned model where it stands. The model's bounds were read from each mesh's
// box as its file holds it, which for a skinned mesh is the bind pose before its bones stand it upright: the
// AT-AT's box lay on its back, the camera aimed below the ground in front of it, and the walker opened cut
// off at the top of the stage.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { modelShown, openUnit } from "./unitPreview.js";

type Point = [number, number, number];

interface Aim {
    /** Where the camera looks. */
    target: Point;
    /** The box of the hull's bones in the world: where the model stands. */
    min: Point;
    max: Point;
}

/** Run inside the preview. */
async function aim(): Promise<Aim> {
    return browser.execute(() => {
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        const context = v.turret.context;
        const min: [number, number, number] = [Infinity, Infinity, Infinity];
        const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
        context.modelRoot.updateWorldMatrix(false, true);
        for (const bone of context.parts.get("hull").bonesByIndex.values()) {
            const at = bone.matrixWorld.elements;
            for (let axis = 0; axis < 3; axis++) {
                min[axis] = Math.min(min[axis], at[12 + axis]);
                max[axis] = Math.max(max[axis], at[12 + axis]);
            }
        }
        const target = context.controls.target;
        return { target: [target.x, target.y, target.z], min, max };
    });
}

describe("PRV-133", () => {
    before(async () => {
        await serverReady();
    });

    it("aims the camera inside the AT-AT as its bones stand it", async () => {
        await openUnit("AT_AT_Walker");
        const read = await inNewestWebview(async () => {
            await modelShown();
            return aim();
        });
        await closeAll();

        console.log("PRV-133: " + JSON.stringify(read));
        for (let axis = 0; axis < 3; axis++) {
            expect(read.target[axis]).toBeGreaterThanOrEqual(read.min[axis]);
            expect(read.target[axis]).toBeLessThanOrEqual(read.max[axis]);
        }
    });
});

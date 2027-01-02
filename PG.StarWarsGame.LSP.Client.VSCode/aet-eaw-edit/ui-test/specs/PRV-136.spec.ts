// PRV-136: a turret's knobs stay in proportion to the model. A knob is eight hundredths of its track, and a track
// is sized by what its turret bone carries. A unit that names the model's root bone as its turret bone has a
// track round the whole model, and its knobs stood as balls of four to six hundredths of the model's span. No
// knob is larger than 3.2 hundredths of the span, on any unit: PRV-125 reads the same on a shipped one.
// The fixture's unit turns and elevates by the root bone of its model, the T4B tank's.
import { expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { modelShown, openUnit, turretSizes } from "./unitPreview.js";

describe("PRV-136", () => {
    before(async () => {
        await serverReady();
    });

    it("holds the knobs of a turret on the root bone to 3.2 hundredths of the model's span", async () => {
        await openUnit("Prv_Root_Turret");
        const found = await inNewestWebview(async () => {
            await modelShown();
            return turretSizes();
        });
        await closeAll();

        console.log("PRV-136: " + JSON.stringify(found));
        expect(found.handles).toHaveLength(1);
        const [handle] = found.handles;
        const most = 0.032 * found.span;
        // The track is the turret's, and the turret is the model: it still runs round all of it.
        expect(handle.yawTrack).toBeGreaterThan(0.4 * found.span);
        expect(handle.pitchTrack).toBeGreaterThanOrEqual(handle.yawTrack);
        // Eight hundredths of either track is more than the model allows, so both knobs stand at the most.
        expect(0.08 * handle.yawTrack).toBeGreaterThan(most);
        expect(Math.abs(handle.yawKnob - most)).toBeLessThan(0.001 * found.span);
        expect(Math.abs(handle.pitchKnob - most)).toBeLessThan(0.001 * found.span);
    });
});

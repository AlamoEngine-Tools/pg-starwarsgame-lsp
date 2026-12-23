// PRV-112 (#450): two marks that hide nothing in the game. A mesh a hardpoint names as its Collision_Mesh is
// drawn when the model file marks it visible, and an effect with a detail level in its name runs at every level.
// Prv_Marks_Collision names the corvette's hull as a collision mesh; the hull of Prv_Marks_Level tags LOD0 and
// LOD1, and its engine effect is tagged LOD0. No shipped model tags an effect, so the setup renames one.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { emittersWhen, pause } from "./particles.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { drawn, modelShown, openUnit } from "./unitPreview.js";

/** The detail level the unit is drawn at. Run inside the preview. */
async function detailLevel(): Promise<number> {
    return browser.execute(
        () => (window as unknown as { aetDebugViewport: { levels: { lod: number } } }).aetDebugViewport.levels.lod,
    );
}

describe("PRV-112", () => {
    before(async () => {
        await serverReady();
    });

    it("draws a mesh named as a collision mesh when the file marks it visible", async () => {
        await openUnit("Prv_Marks_Collision");
        await inNewestWebview(async () => {
            await modelShown();
            // The corvette's own collision mesh is marked hidden, and stays so.
            expect(await drawn("Corvette", "Collision")).toEqual({ Corvette: true, Collision: false });
        });
        await closeAll();
    });

    it("runs an effect tagged with the lower detail level at both levels", async () => {
        await openUnit("Prv_Marks_Level");
        await inNewestWebview(async () => {
            await modelShown();
            const parts = ["ev_missile_ship_LOD1", "ev_missile_ship_LOD0", "pe_missile_ship"];
            const running = "The engine effect did not run";

            expect(await detailLevel()).toBe(1);
            expect(Object.values(await drawn(...parts))).toEqual([true, false, true]);
            await emittersWhen((all) => all.some((e) => e.live > 0), 60_000, `${running} at LOD1`);

            await browser.execute(() => {
                const input = document.querySelector<HTMLSelectElement>(".pill-select.detail select")!;
                Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(input, "0");
                input.dispatchEvent(new Event("change", { bubbles: true }));
            });
            await browser.waitUntil(async () => (await detailLevel()) === 0, { timeout: 20_000, timeoutMsg: "LOD0 was not taken" });
            // Longer than a particle of the effect lives, so what is alive was born at this level.
            await pause(5_000);
            expect(Object.values(await drawn(...parts))).toEqual([false, true, true]);
            await emittersWhen((all) => all.some((e) => e.live > 0), 60_000, `${running} at LOD0`);
        });
    });
});

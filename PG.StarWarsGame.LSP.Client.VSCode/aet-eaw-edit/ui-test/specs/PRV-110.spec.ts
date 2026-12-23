// PRV-110 (#448): a unit opens with the effects its model file shows running, and Turbo swaps its engine
// effects. The Corellian Corvette carries PE_Corvetteengines and PTE_Corvetteengines, both shown by the file:
// the game holds the PTE one back until Turbo is on, and the PE one while it is.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { emittersWhen, pause } from "./particles.js";
import { press } from "./preview.js";
import { inNewestWebview } from "./storyGraph.js";
import { abilityKeys, drawn, modelShown, openUnit, pressAbility } from "./unitPreview.js";

const NORMAL = "PE_Corvetteengines";
const TURBO = "PTE_Corvetteengines";

/** Waits for the swap: the state both effects are in at once. Run inside the preview. */
async function enginesAre(turbo: boolean): Promise<void> {
    await browser.waitUntil(
        async () => {
            const now = await drawn(NORMAL, TURBO);
            return now[TURBO] === turbo && now[NORMAL] === !turbo;
        },
        { timeout: 20_000, timeoutMsg: `The engine effects did not follow Turbo ${turbo ? "on" : "off"}` },
    );
}

describe("PRV-110", () => {
    before(async () => {
        await serverReady();
    });

    it("runs the engine effect as the unit opens and swaps it with Turbo, and back", async () => {
        await openUnit("Corellian_Corvette");
        await inNewestWebview(async () => {
            await modelShown();
            // Nothing was pressed: the effect runs because the file shows it.
            await emittersWhen((all) => all.some((e) => e.live > 0), 60_000, "No effect ran as the unit opened");
            await enginesAre(false);

            await press('button.rotary-pos[title^="Gameplay"]');
            await pause(1_000);
            const keys = await abilityKeys();
            const turbo = keys.find((k) => k.title.includes("(TURBO)"));
            expect(turbo?.disabled).toBe(false);
            await enginesAre(false);

            await pressAbility(turbo!.label);
            await enginesAre(true);
            await pressAbility(turbo!.label);
            await enginesAre(false);
        });
    });
});

// PRV-111 (#446, #449, #451): what a cloak hides, shows and leaves in the unit preview, and what the Problems
// view says about it. The fixture's hull has a BaseMesh, a stealth part and parts named for neither, and a
// hardpoint puts a gun of its own model on it. Prv_Cloak_Stealth has a stealth, Prv_Cloak_Force a Force cloak,
// and the model of Prv_Cloak_Partless has neither part.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { pause } from "./particles.js";
import { press } from "./preview.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { abilityKeys, drawn, modelShown, openUnit, pressAbility } from "./unitPreview.js";
import { diagnosticsWhen, type Diagnostic } from "./xmlEditor.js";

const units = "C:/temp/aet-test-PRV-cloak/Data/XML/CloakUnits.xml";
// Named for neither BASEMESH nor STEALTH, so no cloak touches it.
const NEITHER = "lighting";
const GUN = "HP_Lft_TB";

interface Look {
    r: number;
    g: number;
    b: number;
    a: number;
}

/** The colour and the opacity the cloak has the whole unit at. Run inside the preview. */
async function look(): Promise<Look> {
    return browser.execute(() =>
        (window as unknown as { aetDebugViewport: { animation: { cloak: { current(): Look } } } }).aetDebugViewport.animation.cloak.current(),
    );
}

/** Whether a unit's parts are drawn and how it looks, once the .5 s of its cloak's transition are over. */
async function state(): Promise<Record<string, boolean | "full" | "faded">> {
    await pause(2_000);
    const { r, g, b, a } = await look();
    const near = (value: number, wanted: number): boolean => Math.abs(value - wanted) < 0.02;
    // <Stealth_Color> and <Force_Cloak_Color> are 51, 51, 255, 102.
    const faded = near(r, 0.2) && near(g, 0.2) && near(b, 1) && near(a, 0.4);
    const full = [r, g, b, a].every((value) => value === 1);
    expect(faded || full).toBe(true);
    return { ...(await drawn("BaseMesh", "stealth", NEITHER, GUN)), look: faded ? "faded" : "full" };
}

const OFF = { BaseMesh: true, stealth: false, [NEITHER]: true, [GUN]: true, look: "full" };

async function pressedThrough(unit: string, ability: string, on: object): Promise<void> {
    await openUnit(unit);
    await inNewestWebview(async () => {
        await modelShown();
        await press('button.rotary-pos[title^="Gameplay"]');
        const key = (await abilityKeys()).find((k) => k.title.includes(`(${ability})`))!;
        expect(await state()).toEqual(OFF);
        await pressAbility(key.label);
        expect(await state()).toEqual(on);
        await pressAbility(key.label);
        expect(await state()).toEqual(OFF);
    });
    await closeAll();
}

describe("PRV-111", () => {
    before(async () => {
        await serverReady();
    });

    it("hides the base mesh and the attached gun under a stealth, shows the stealth part and fades the unit", async () => {
        await pressedThrough("Prv_Cloak_Stealth", "STEALTH", { ...OFF, BaseMesh: false, stealth: true, [GUN]: false, look: "faded" });
    });

    it("leaves the attached gun drawn under a Force cloak", async () => {
        await pressedThrough("Prv_Cloak_Force", "FORCE_CLOAK", { ...OFF, BaseMesh: false, stealth: true, look: "faded" });
    });

    it("reports a cloak whose model misses its parts, and what a cloak leaves drawn", async () => {
        const all = await diagnosticsWhen(units, (found) => found.some((d) => d.code === "aetswg-007-0034"));
        const cloak = all.filter((d) => d.code.startsWith("aetswg-007-"));
        const on = (line: number): Diagnostic[] => cloak.filter((d) => d.line === line).sort((a, b) => a.code.localeCompare(b.code));
        console.log("PRV-111 findings: " + JSON.stringify(cloak));

        // Line 17, Prv_Cloak_Stealth's <Stealth_Ability>.
        expect(on(17).map((d) => d.code)).toEqual(["aetswg-007-0036"]);
        expect(on(17)[0].message).toContain("neither BASEMESH nor STEALTH in their names stay drawn under <Stealth_Ability> - engine2, lighting");
        // Lines 28 and 36, Prv_Cloak_Force's <HardPoints> and <Force_Cloak_Ability>.
        expect(on(28).map((d) => d.message)).toEqual([
            "Hardpoint 'HP_Prv_Cloak_Gun' attaches 'Prv_cloak_gun.alo', which <Force_Cloak_Ability> leaves drawn.",
        ]);
        expect(on(28)[0].code).toBe("aetswg-007-0035");
        expect(on(36).map((d) => d.code)).toEqual(["aetswg-007-0036"]);
        // Line 55, Prv_Cloak_Partless's <Stealth_Ability>.
        expect(on(55).map((d) => d.code)).toEqual(["aetswg-007-0033", "aetswg-007-0034", "aetswg-007-0036"]);
        expect(on(55)[0].message).toContain("No part of 'Prv_cloak_gun.alo' has BASEMESH in its name");
        expect(on(55)[1].message).toContain("No part of 'Prv_cloak_gun.alo' has STEALTH in its name");
        expect(cloak).toHaveLength(6);
    });
});

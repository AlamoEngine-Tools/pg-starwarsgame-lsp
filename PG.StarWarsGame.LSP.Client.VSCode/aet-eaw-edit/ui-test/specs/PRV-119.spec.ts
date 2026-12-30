// PRV-119: an effect shown a second time plays from its first frame, as it does the first time. Showing a
// system only resumed it: one of finite bursts that had finished drew nothing more, whatever its row's eye
// and its group's box said, and a running one came back in the middle of its run. And a group's box writes
// the reader's word on its rows as a row's own eye does, only where it disagrees with the model: a press on
// and off left every row of the group set by hand, where no rule of the unit could switch it any more.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { modelShown, openUnit } from "./unitPreview.js";

// The interdictor's gravity well: off until its ability runs, and seconds in building up.
const WELL = "pgw_grav_well";

/** The particles the gravity well has out, or -1 while it is not drawn. Run inside the preview. */
async function wellParticles(): Promise<number> {
    return browser.execute((name: string) => {
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        for (const entry of v.particles.particleSystems.values()) {
            if ((entry.proxyName ?? "").toLowerCase() !== name) continue;
            if (!entry.instance.root.visible) return -1;
            let live = 0;
            for (let i = 0; i < entry.system.emitters.length; i++) live += entry.instance.emitterParticles(i).length;
            return live;
        }
        throw new Error(`No effect ${name}`);
    }, WELL);
}

/** Presses the eye of the first tree row of this name. Run inside the preview. */
async function pressEye(name: string): Promise<void> {
    await browser.execute((name: string) => {
        const row = [...document.querySelectorAll(".bone-tree .bone-row")].find((r) => (r.textContent ?? "").trim().toLowerCase().startsWith(name));
        if (row === undefined) throw new Error(`No row ${name}`);
        row.querySelector<HTMLButtonElement>(".row-eye")!.click();
    }, name);
}

/** The labels of the effect groups. Run inside the preview. */
async function groups(): Promise<string[]> {
    return browser.execute(() =>
        [...document.querySelectorAll("label.field-label")]
            .filter((row) => row.querySelector("input[type=checkbox]") !== null && row.querySelector(".section-count") !== null)
            .map((row) => [...row.childNodes].filter((n) => n.nodeType === 3).map((n) => (n.textContent ?? "").trim()).join("")),
    );
}

/** Presses an effect group's box, by the group's label. Run inside the preview. */
async function pressGroup(label: string): Promise<void> {
    await browser.execute((label: string) => {
        for (const row of document.querySelectorAll("label.field-label")) {
            const text = [...row.childNodes].filter((n) => n.nodeType === 3).map((n) => (n.textContent ?? "").trim()).join("");
            if (text === label) {
                row.querySelector<HTMLInputElement>("input[type=checkbox]")!.click();
                return;
            }
        }
        throw new Error(`No group ${label}`);
    }, label);
}

/** How many rows the reader's word stands on. Run inside the preview. */
async function setByHand(): Promise<number> {
    return browser.execute(
        () => (window as unknown as { aetDebugViewport: any }).aetDebugViewport.rows.rowOverrideEntries().length as number,
    );
}

describe("PRV-119", () => {
    before(async () => {
        await serverReady();
    });

    it("plays an effect from its first frame when its row is shown a second time", async () => {
        await openUnit("Interdictor_Cruiser");
        await inNewestWebview(async () => {
            await modelShown();
            expect(await wellParticles()).toBe(-1);

            await pressEye(WELL);
            let built = 0;
            await browser.waitUntil(async () => (built = await wellParticles()) > 40, {
                timeout: 60_000,
                interval: 100,
                timeoutMsg: "The gravity well never built up",
            });

            await pressEye(WELL);
            expect(await wellParticles()).toBe(-1);
            await pressEye(WELL);
            const again = await wellParticles();
            console.log(`PRV-119: ${built} particles before, ${again} as it was shown again`);
            expect(again).toBeGreaterThanOrEqual(0);
            expect(again).toBeLessThan(built / 2);

            // Given back, the row is the model's again.
            await pressEye(WELL);
            expect(await setByHand()).toBe(0);
        });
        await closeAll();
    });

    it("leaves no row set by hand after a group was switched and switched back", async () => {
        await openUnit("Tartan_Patrol_Cruiser");
        await inNewestWebview(async () => {
            await modelShown();
            expect(await setByHand()).toBe(0);
            const labels = await groups();
            expect(labels).toContain("Engines");

            for (const label of labels) {
                await pressGroup(label);
                expect(await setByHand()).toBeGreaterThan(0);
                await pressGroup(label);
                expect(await setByHand()).toBe(0);
            }
        });
        await closeAll();
    });
});

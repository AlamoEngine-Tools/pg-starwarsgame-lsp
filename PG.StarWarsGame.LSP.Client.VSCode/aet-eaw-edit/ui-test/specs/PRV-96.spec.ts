// PRV-96 (#500): Opens with binds the camera preset picked, not the last one made. With two presets, every
// bind button took the last entry of the list, so a unit could only ever open with the newest preset. The
// spec saves two presets from two different views, binds the FIRST to the Stormtrooper, and opens the unit
// again: the camera has to frame it the way the first preset does.
import { browser, expect } from "@wdio/globals";
import { command, serverReady } from "../protocol.js";
import { press, sectionFields } from "./preview.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";

/**
 * Where the camera stands, in a preset's own terms: radii out from the subject's centre, and degrees
 * above the horizon and around from +Z. A preset is stored this way, so a shot compares with it
 * whatever size the subject had when the preset was saved.
 */
interface Shot {
    radii: number;
    pitch: number;
    yaw: number;
}

/** The camera's shot of the subject on screen. Run inside the preview. */
async function shot(): Promise<Shot> {
    return browser.execute(() => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const v = (window as any).aetDebugViewport;
        const p = v.camera.position;
        const c = v.cameraRig.subjectSphere.center;
        const dx = p.x - c.x;
        const dy = p.y - c.y;
        const dz = p.z - c.z;
        const degrees = 180 / Math.PI;
        return {
            radii: Math.hypot(dx, dy, dz) / v.cameraRig.subjectSphere.radius,
            pitch: Math.atan2(dy, Math.hypot(dx, dz)) * degrees,
            yaw: (((Math.atan2(dx, dz) * degrees) % 360) + 360) % 360,
        };
    });
}

/** How far apart two shots are, in degrees of view plus the difference in distance as a share. */
function apart(a: Shot, b: Shot): number {
    const yaw = Math.abs(a.yaw - b.yaw) % 360;
    return Math.abs(a.pitch - b.pitch) + Math.min(yaw, 360 - yaw) + (100 * Math.abs(a.radii - b.radii)) / b.radii;
}

/** Waits for the viewport and the unit's model. Run inside the preview. */
async function loaded(): Promise<void> {
    await browser.waitUntil(
        async () =>
            (await browser.execute(
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                () => ((window as any).aetDebugViewport?.cameraRig.subjectSphere?.radius ?? 0) > 1,
            )) === true,
        { timeout: 120_000, timeoutMsg: "The unit never loaded" },
    );
}

/** Picks one of the stage's own views by its label. Run inside the preview. */
async function look(from: string): Promise<void> {
    const found = await browser.execute((wanted: string) => {
        const radio = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="radiogroup"] [role="radio"]')).find(
            (b) =>
                b.closest('[role="radiogroup"]')?.getAttribute("aria-label") === "Where the camera looks from" &&
                (b.textContent ?? "").trim() === wanted,
        );
        radio?.click();
        return radio !== undefined;
    }, from);
    expect(found).toBe(true);
    await browser.pause(500);
}

/** Presses a button by its text or, failing that, its tooltip. Run inside the preview. */
async function button(text: string): Promise<void> {
    const found = await browser.execute((wanted: string) => {
        const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("button"));
        const target =
            buttons.find((b) => (b.textContent ?? "").trim() === wanted) ??
            buttons.find((b) => b.getAttribute("title") === wanted);
        target?.click();
        return target !== undefined;
    }, text);
    expect(found).toBe(true);
    await browser.pause(300);
}

/**
 * Picks the preset to bind, by its name. False when the section offers no such choice - the unfixed
 * client, where the bind buttons take the last preset whatever the reader wants.
 */
async function presetToBind(name: string): Promise<boolean> {
    const field = await browser.$('input[aria-label="Camera preset to bind"]');
    if (!(await field.isExisting())) {
        return false;
    }
    await field.click();
    const picked = await browser.execute((wanted: string) => {
        const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(
            (o) => (o.textContent ?? "").trim() === wanted,
        );
        option?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
        return option !== undefined;
    }, name);
    expect(picked).toBe(true);
    await browser.pause(300);
    return true;
}

describe("PRV-96", () => {
    before(async () => {
        await serverReady();
        await closeAll();
    });

    it("opens the unit with the preset bound to it, not the last one made", async () => {
        let first: Shot = { radii: 0, pitch: 0, yaw: 0 };
        let second: Shot = { radii: 0, pitch: 0, yaw: 0 };

        await command("aet-eaw-edit.lsp.previewAssembledUnit", "Stormtrooper");
        await inNewestWebview(async () => {
            await loaded();
            await press('button[title="Camera settings"]');

            await look("Front");
            first = await shot();
            await button("New camera preset");

            await look("Top");
            second = await shot();
            await button("New camera preset");
            console.log("PRV-96 views: " + JSON.stringify({ first, second }));
            expect(apart(first, second)).toBeGreaterThan(30);

            const offered = await presetToBind("Camera preset 1");
            console.log("PRV-96 preset picker: " + offered);
            await button("Bind this object");

            const opensWith = (await sectionFields("Camera presets")).find((f) => f.label === "Opens with");
            console.log("PRV-96 opens with: " + JSON.stringify(opensWith));
            expect(opensWith?.value).toBe("Camera preset 1");
        });

        await closeAll();
        await command("aet-eaw-edit.lsp.previewAssembledUnit", "Stormtrooper");
        await inNewestWebview(async () => {
            await loaded();
            // The model's parts arrive one after another and the sphere grows with them, so the shot is
            // read once the view has settled.
            let reopened = await shot();
            await browser.waitUntil(
                async () => {
                    reopened = await shot();
                    return apart(reopened, first) < 3;
                },
                { timeout: 30_000, timeoutMsg: "The unit did not open on the first preset" },
            ).catch((e: unknown) => {
                console.log("PRV-96 reopened: " + JSON.stringify(reopened));
                throw e;
            });
            console.log("PRV-96 reopened: " + JSON.stringify(reopened));
            expect(apart(reopened, second)).toBeGreaterThan(30);
        });
    });
});

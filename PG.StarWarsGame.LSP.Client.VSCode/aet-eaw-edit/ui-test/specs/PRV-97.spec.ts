// PRV-97 (#501): a camera preset is updated to the camera's current view instead of being deleted and made
// again. The spec saves a Front preset, binds it to the Stormtrooper, turns the camera to Top and updates the
// preset: the binding still names it, and the unit opens again on the Top view.
import { browser, expect } from "@wdio/globals";
import { command, serverReady } from "../protocol.js";
import { press, sectionFields } from "./preview.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";

/** Where the camera stands, in a preset's own terms: radii out, degrees above the horizon and around. */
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

/**
 * How far apart two shots are: the angle between the directions they look from, in degrees, plus the
 * difference in distance as a share. The angle and not pitch and yaw apart, since a view from straight
 * above has any yaw at all.
 */
function apart(a: Shot, b: Shot): number {
    const direction = (s: Shot): number[] => {
        const pitch = (s.pitch * Math.PI) / 180;
        const yaw = (s.yaw * Math.PI) / 180;
        return [Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)];
    };
    const [p, q] = [direction(a), direction(b)];
    const cos = Math.min(1, Math.max(-1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]));
    return (Math.acos(cos) * 180) / Math.PI + (100 * Math.abs(a.radii - b.radii)) / b.radii;
}

/** Waits for the viewport and the unit's model, past the one-unit sphere it frames before. */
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
async function button(text: string): Promise<boolean> {
    const found = await browser.execute((wanted: string) => {
        const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("button"));
        const target =
            buttons.find((b) => (b.textContent ?? "").trim() === wanted) ??
            buttons.find((b) => b.getAttribute("title") === wanted);
        target?.click();
        return target !== undefined;
    }, text);
    await browser.pause(300);
    return found;
}

async function opensWith(): Promise<string | undefined> {
    return (await sectionFields("Camera presets")).find((f) => f.label === "Opens with")?.value;
}

describe("PRV-97", () => {
    before(async () => {
        await serverReady();
        await closeAll();
    });

    it("updates a preset to the current view, and what it is bound to opens there", async () => {
        let top: Shot = { radii: 0, pitch: 0, yaw: 0 };

        await command("aet-eaw-edit.lsp.previewAssembledUnit", "Stormtrooper");
        await inNewestWebview(async () => {
            await loaded();
            await press('button[title="Camera settings"]');

            await look("Front");
            const front = await shot();
            expect(await button("New camera preset")).toBe(true);
            expect(await button("Bind this object")).toBe(true);
            expect(await opensWith()).toBe("Camera preset 1");

            await look("Top");
            top = await shot();
            console.log("PRV-97 views: " + JSON.stringify({ front, top }));
            expect(apart(front, top)).toBeGreaterThan(30);

            const updated = await button("Update Camera preset 1 to the current view");
            console.log("PRV-97 update offered: " + updated);
            expect(updated).toBe(true);
            expect(await opensWith()).toBe("Camera preset 1");
        });

        await closeAll();
        await command("aet-eaw-edit.lsp.previewAssembledUnit", "Stormtrooper");
        await inNewestWebview(async () => {
            await loaded();
            let reopened = await shot();
            await browser
                .waitUntil(
                    async () => {
                        reopened = await shot();
                        return apart(reopened, top) < 3;
                    },
                    { timeout: 30_000, timeoutMsg: "The unit did not open on the updated preset" },
                )
                .catch((e: unknown) => {
                    console.log("PRV-97 reopened: " + JSON.stringify(reopened));
                    throw e;
                });
            console.log("PRV-97 reopened: " + JSON.stringify(reopened));
        });
    });
});

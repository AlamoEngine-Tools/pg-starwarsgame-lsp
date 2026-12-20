// PRV-86 (#294, found in review): a switch to a map environment whose model does not carry the clip being
// watched leaves no clip named as playing. The fixture's unit is the base game's stormtrooper wearing the
// Rebel infantry's model on arctic maps; each model's clips carry its own name. Before, nothing played on
// the new model while the panel went on naming the stormtrooper's clip.
import { browser, expect } from "@wdio/globals";
import { command, serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";

type Debug = Window & {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    aetDebugViewport?: any;
};

/** Clicks an element once it exists, as PRV-43 does. Run inside the preview. */
async function press(selector: string): Promise<void> {
    const element = await browser.$(selector);
    await element.waitForExist({ timeout: 30_000 });
    await browser.execute(
        (e) => (e as unknown as HTMLElement).click(),
        element,
    );
    await browser.pause(600);
}

/** Whether the viewport's clip advances. Run inside the preview. */
async function running(): Promise<boolean> {
    return browser.execute(
        () =>
            (window as Debug).aetDebugViewport.animation.animationProgress()
                .running as boolean,
    );
}

describe("PRV-86", () => {
    before(async () => {
        await serverReady();
        await closeAll();
    });

    it("names no clip as playing once the model of the picked environment cannot play it", async () => {
        await command(
            "aet-eaw-edit.lsp.previewAssembledUnit",
            "Prv_Terrain_Clips_Trooper",
        );
        await inNewestWebview(async () => {
            await browser.waitUntil(
                async () =>
                    browser.execute(() => {
                        const v = (window as Debug).aetDebugViewport;
                        return (
                            v !== undefined &&
                            v.parts.size > 0 &&
                            v.animation.animationNames.length > 0
                        );
                    }),
                {
                    timeout: 120_000,
                    timeoutMsg: "The unit or its clips did not load",
                },
            );

            await press('button.rotary-pos[title^="Animation"]');
            await press('.play-card .play-card-button[aria-label="Idle"]');
            await browser.waitUntil(running, {
                timeout: 30_000,
                timeoutMsg: "The clip did not start",
            });

            await browser.execute(() => {
                (window as unknown as { __prv86?: number }).__prv86 = 0;
                window.addEventListener("message", (event: MessageEvent) => {
                    const message = event.data as {
                        type?: string;
                        partId?: string;
                    } | null;
                    if (message?.type === "glb" && message.partId === "hull") {
                        (window as unknown as { __prv86: number }).__prv86++;
                    }
                });
                const select = document.querySelector<HTMLSelectElement>(
                    ".pill-select.environment select",
                )!;
                Object.getOwnPropertyDescriptor(
                    HTMLSelectElement.prototype,
                    "value",
                )!.set!.call(select, "Arctic");
                select.dispatchEvent(new Event("change", { bubbles: true }));
            });
            await browser.waitUntil(
                async () =>
                    (await browser.execute(
                        () =>
                            (window as unknown as { __prv86?: number })
                                .__prv86 ?? 0,
                    )) > 0,
                {
                    timeout: 60_000,
                    timeoutMsg: "The Rebel model did not arrive",
                },
            );
            await browser.pause(1_500);

            const after = await browser.execute(() => ({
                clips: (
                    (window as Debug).aetDebugViewport
                        .animation.animationNames as string[]
                ).slice(0, 3),
                current: [
                    ...document.querySelectorAll(
                        ".play-card.active .play-card-button",
                    ),
                ].map((b) => b.getAttribute("aria-label")),
                clock: (
                    document.querySelector(".player .player-time")
                        ?.textContent ?? ""
                ).trim(),
            }));
            console.log(
                "PRV-86 after the switch: " +
                    JSON.stringify({ ...after, running: await running() }),
            );

            expect(await running()).toBe(false);
            expect(after.current).toEqual(["Rest pose"]);
        });
    });
});

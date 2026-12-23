// PRV-85 (#294, found in review): a clip keeps playing when the unit is switched to another map environment,
// and the rest pose stands in the clip library as a card of the same shape as the clips. Reported on the
// Stormtrooper: switched to Arctic mid-clip, the snow model stood in its file pose while the panel went on
// showing the clip as playing; and the rest pose was a cramped row above full-size clip cards.
import { browser, expect } from "@wdio/globals";
import { command, serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";

type Debug = Window & {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    aetDebugViewport?: any;
};

/** The clip the viewport is playing and whether it advances. Run inside the preview. */
async function clipState(): Promise<{
    time: number;
    duration: number;
    running: boolean;
    hull: string;
}> {
    return browser.execute(() => {
        const v = (window as Debug).aetDebugViewport;
        const progress = v.animation.animationProgress() as {
            time: number;
            duration: number;
            running: boolean;
        };
        const hull =
            [
                ...(
                    v.parts as Map<
                        string,
                        { root: { userData: Record<string, unknown> } }
                    >
                ).keys(),
            ][0] ?? "";
        return { ...progress, hull };
    });
}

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

describe("PRV-85", () => {
    before(async () => {
        await serverReady();
        await closeAll();
    });

    it("keeps the clip playing on the model of the environment picked mid-clip", async () => {
        await command("aet-eaw-edit.lsp.previewAssembledUnit", "Stormtrooper");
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
                    timeoutMsg: "The Stormtrooper or its clips did not load",
                },
            );

            // The Animation lens, then the Idle card's play button, as a reader presses them.
            await press('button.rotary-pos[title^="Animation"]');
            await press('.play-card .play-card-button[aria-label="Idle"]');
            await browser.waitUntil(async () => (await clipState()).running, {
                timeout: 30_000,
                timeoutMsg: "The clip did not start",
            });

            await browser.execute(() => {
                (
                    window as unknown as { __prv85Scenes?: number }
                ).__prv85Scenes = 0;
                window.addEventListener("message", (event: MessageEvent) => {
                    const message = event.data as {
                        type?: string;
                        partId?: string;
                    } | null;
                    if (message?.type === "glb" && message.partId === "hull") {
                        (window as unknown as { __prv85Scenes: number })
                            .__prv85Scenes++;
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
                            (window as unknown as { __prv85Scenes?: number })
                                .__prv85Scenes ?? 0,
                    )) > 0,
                {
                    timeout: 60_000,
                    timeoutMsg: "The snow model did not arrive",
                },
            );
            await browser.pause(1_500);

            const after = await clipState();
            const active = await browser.execute(
                () => document.querySelectorAll(".play-card.active").length,
            );
            const panel = await browser.execute(() => ({
                lens: document
                    .querySelector("button.rotary-pos.active")
                    ?.getAttribute("title"),
                cards: document.querySelectorAll(".play-card").length,
                transport: (
                    document.querySelector(".player")?.textContent ?? ""
                ).trim(),
                buttons: [...document.querySelectorAll(".player button")].map(
                    (b) => b.getAttribute("title"),
                ),
            }));
            console.log(
                "PRV-85 after the switch: " +
                    JSON.stringify({ ...after, active, panel }),
            );

            await press('button.rotary-pos[title^="Animation"]');
            const back = {
                ...(await clipState()),
                active: await browser.execute(() =>
                    [
                        ...document.querySelectorAll(
                            ".play-card.active .play-card-button",
                        ),
                    ].map((b) => b.getAttribute("aria-label")),
                ),
            };
            console.log(
                "PRV-85 back in the Animation lens: " + JSON.stringify(back),
            );

            // The panel still names the clip, and the mixer is playing it on the new model.
            expect(active).toBe(1);
            expect(after.running).toBe(true);
            expect(after.duration).toBeGreaterThan(0);
        });
    });

    it("draws the rest pose as a card of the same shape as a clip's", async () => {
        await inNewestWebview(async () => {
            const shape = await browser.execute(() => {
                const box = (element: Element | null) => {
                    if (element === null) {
                        return null;
                    }
                    const style = getComputedStyle(element);
                    return {
                        height: Math.round(
                            element.getBoundingClientRect().height,
                        ),
                        border: style.borderTopWidth,
                        radius: style.borderTopLeftRadius,
                        paddingTop: style.paddingTop,
                        playWidth: Math.round(
                            element
                                .querySelector(".play-card-button")
                                ?.getBoundingClientRect().width ?? 0,
                        ),
                    };
                };
                // Found by what it says, so the old row and a card are measured alike.
                const marked = document.querySelector(
                    '[title="Stop - show the rest pose"]',
                );
                const rest = marked?.closest(".play-card") ?? marked;
                const oneTake = [
                    ...document.querySelectorAll(".play-card"),
                ].find(
                    (card) =>
                        card.querySelector(".anim-takes") === null &&
                        card !== rest,
                );
                return { rest: box(rest), clip: box(oneTake ?? null) };
            });
            console.log("PRV-85 shapes: " + JSON.stringify(shape));

            expect(shape.rest).not.toBeNull();
            expect(shape.clip).not.toBeNull();
            expect(shape.rest).toEqual(shape.clip);
        });
    });
});

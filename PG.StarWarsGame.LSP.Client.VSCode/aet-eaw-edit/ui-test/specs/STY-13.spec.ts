// STY-13: an event node names its trigger and its reward the way their palette tiles do (#223). The
// trigger is in the node's headband, the reward in its strip; each shows the name the setting
// aet-eaw-edit.editors.storyTypeNames picks, the other name in its tooltip, and the type's own glyph - a
// clock for Seconds Elapsed, a flag for Set Flag. The setting switches the names in the open graph. The
// card reads band, Trigger, reward strip, General, and its last row ends inside its border. Before, the
// card had a plain header, General first, and type chips showing the technical name and a generic mark.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { graphLoaded, inNewestWebview, openStoryGraph } from "./storyGraph.js";

const SETTING = "aet-eaw-edit.editors.storyTypeNames";

interface Chip {
    text: string;
    title: string;
    /** The classes of the chip's glyph, which name the Tabler icon drawn. */
    glyph: string;
}

/** A type's chip on the node, or null while no mounted node shows it. Run inside the panel. */
async function chip(type: string): Promise<Chip | null> {
    return browser.execute((name: string) => {
        const el = document.querySelector<HTMLElement>(`[data-testid="node"] .type-name[data-type="${name}"]`);
        if (!el) return null;
        return {
            text: (el.querySelector(".type-name-text")?.textContent ?? "").trim(),
            title: el.getAttribute("title") ?? "",
            glyph: el.querySelector("svg")?.getAttribute("class") ?? "",
        };
    }, type);
}

interface Layout {
    /** The card's parts from the top: the band, the reward strip, and each section head by its name. */
    order: string[];
    triggerInBand: boolean;
    rewardInStrip: boolean;
    /** Room between the last row and the card's bottom edge, in the card's own pixels. */
    slack: number;
}

/** How the event's card is laid out. Run inside the panel. */
async function layout(): Promise<Layout> {
    return browser.execute(() => {
        const node = document.querySelector<HTMLElement>('[data-testid="node"]')!;
        const flow = Array.from(node.children).filter(
            (e) => e instanceof HTMLElement && getComputedStyle(e).position !== "absolute",
        );
        const order = flow
            .filter((e) => e.matches(".band, .reward-strip, .row.section-head"))
            .map((e) =>
                e.matches(".band")
                    ? "band"
                    : e.matches(".reward-strip")
                      ? "strip"
                      : (e.textContent ?? "").trim().split(/\s/)[0].toLowerCase(),
            );
        const card = node.getBoundingClientRect();
        const last = flow[flow.length - 1].getBoundingClientRect();
        const scale = card.width / node.offsetWidth;
        return {
            order,
            triggerInBand: node.querySelector('.band [data-type="STORY_ELAPSED"]') !== null,
            rewardInStrip: node.querySelector('.reward-strip [data-type="SET_FLAG"]') !== null,
            slack: (card.bottom - last.bottom) / scale,
        };
    });
}

async function setNames(value: string | undefined): Promise<void> {
    await browser.executeWorkbench(
        (vscode, key: string, to: string | null) =>
            vscode.workspace.getConfiguration().update(key, to ?? undefined, vscode.ConfigurationTarget.Global),
        SETTING,
        value ?? null,
    );
}

describe("STY-13", () => {
    before(async () => {
        await serverReady();
        await setNames(undefined);
        await openStoryGraph("Types_Campaign", "Empire");
        await inNewestWebview(async () => {
            await graphLoaded();
            await browser.waitUntil(async () => (await chip("STORY_ELAPSED")) !== null, {
                timeout: 30_000,
                timeoutMsg: "The event's node did not mount",
            });
        });
    });

    after(async () => {
        await setNames(undefined);
    });

    it("draws the trigger in the band and the reward in its strip, General last, inside the card", async () => {
        await inNewestWebview(async () => {
            const card = await layout();
            expect(card.order).toEqual(["band", "trigger", "strip", "general"]);
            expect(card.triggerInBand).toBe(true);
            expect(card.rewardInStrip).toBe(true);
            // The card's 2px border and the body's 6px foot, give or take a pixel of rounding.
            expect(card.slack).toBeGreaterThanOrEqual(7);
            expect(card.slack).toBeLessThanOrEqual(13);
        });
    });

    it("names the trigger and the reward by their display names, with their own glyphs", async () => {
        await inNewestWebview(async () => {
            const trigger = await chip("STORY_ELAPSED");
            expect(trigger?.text).toBe("Seconds Elapsed");
            expect(trigger?.title.split("\n")[1]).toBe("STORY_ELAPSED");
            expect(trigger?.glyph).toContain("tabler-icon-clock");

            const reward = await chip("SET_FLAG");
            expect(reward?.text).toBe("Set Flag");
            expect(reward?.title.split("\n")[1]).toBe("SET_FLAG");
            expect(reward?.glyph).toContain("tabler-icon-flag");
        });
    });

    it("switches the chips to the technical names with the setting, in the open graph", async () => {
        await setNames("technical");
        await inNewestWebview(async () => {
            await browser.waitUntil(async () => (await chip("STORY_ELAPSED"))?.text === "STORY_ELAPSED", {
                timeout: 30_000,
                timeoutMsg: "The chips kept their display names",
            });
            expect((await chip("STORY_ELAPSED"))?.title.split("\n")[1]).toBe("Seconds Elapsed");
            expect((await chip("SET_FLAG"))?.text).toBe("SET_FLAG");
        });
    });
});

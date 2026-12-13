// STY-17: wiring from a reward dot (#223). In Edit mode a wire drawn from a reward's dot lights the
// events the reward can reach and dims the rest; let go on one, the reward's parameter names it and the
// edge appears; let go on one that cannot take it, nothing changes and a note on the canvas's lower edge
// says why, until the next action. Let go on empty canvas, a list opens: New, Existing with a filter, and
// one disabled row counting the targets out of reach. A reward edge is not pulled off on the canvas.
// Before, a wire from the dot wrote nothing, and a refusal covered the whole graph.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import {
    doubleClickAt,
    eventCard,
    graphLoaded,
    inNewestWebview,
    middleOf,
    openStoryGraph,
    type Point,
    pointerTarget,
} from "./storyGraph.js";

/** The middle of an event's band and of its dots, in screen pixels, or null. Run inside the panel. */
async function card(label: string): Promise<{ band: Point; reward: Point | null; in: Point | null } | null> {
    const found = await eventCard(label);
    return found && { band: middleOf(found.band), reward: found.reward, in: found.in };
}

/** The events lit while a wire runs. Run inside the panel. */
async function lit(): Promise<{ wiring: boolean; lit: string[] }> {
    return browser.execute(() => ({
        wiring: document.querySelector(".reward-wiring") !== null,
        lit: Array.from(document.querySelectorAll('[data-testid="node"].reach-in'))
            .map((n) => (n.querySelector(".band .title")?.textContent ?? "").trim())
            .sort(),
    }));
}

/** How many flag edges are drawn. Run inside the panel. */
async function flagEdges(): Promise<number> {
    return browser.execute(() => document.querySelectorAll('[data-testid="connection"].k-Flag').length);
}

/**
 * The flag edge that ends at an event's input dot: a point of its line on screen that no card
 * covers, and how many corners it carries, or null when none ends there. Run inside the panel.
 */
async function flagEdgeTo(label: string): Promise<{ free: Point | null; waypoints: number } | null> {
    const input = (await card(label))?.in;
    if (!input) return null;
    return browser.execute((at: Point) => {
        for (const svg of Array.from(document.querySelectorAll('[data-testid="connection"].k-Flag'))) {
            const path = svg.querySelector<SVGPathElement>("path:not(.glow-underlay):not(.edge-hit)");
            const ctm = path?.getScreenCTM();
            if (!path || !ctm) continue;
            const screen = (q: DOMPoint) => ({
                x: q.x * ctm.a + q.y * ctm.c + ctm.e,
                y: q.x * ctm.b + q.y * ctm.d + ctm.f,
            });
            const end = screen(path.getPointAtLength(path.getTotalLength()));
            if (Math.hypot(end.x - at.x, end.y - at.y) < 24) {
                // The line runs behind the cards; a press only reaches it where it is on top.
                let free: Point | null = null;
                for (let share = 0.1; share < 0.95 && free === null; share += 0.05) {
                    const q = screen(path.getPointAtLength(path.getTotalLength() * share));
                    if (document.elementFromPoint(q.x, q.y)?.closest('[data-testid="connection"]') === svg) {
                        free = q;
                    }
                }
                return {
                    free,
                    waypoints: svg.querySelectorAll('[data-testid="waypoint"]').length,
                };
            }
        }
        return null;
    }, input);
}

/** Whether a drawn flag edge ends at an event's input dot. Run inside the panel. */
async function flagEndsAt(label: string): Promise<boolean> {
    return (await flagEdgeTo(label)) !== null;
}

/** A point of the canvas with no node and no edge under it. Run inside the panel. */
async function blank(): Promise<Point> {
    return browser.execute(() => {
        const canvas = document.querySelector(".canvas")!.getBoundingClientRect();
        for (let y = canvas.bottom - 40; y > canvas.top + 40; y -= 20) {
            for (let x = canvas.left + 40; x < canvas.right - 40; x += 20) {
                const under = document.elementsFromPoint(x, y);
                if (
                    under[0]?.closest(".canvas") &&
                    !under.some((e) => e.closest('[data-node-id], [data-testid="connection"]'))
                ) {
                    return { x, y };
                }
            }
        }
        throw new Error("No blank point on the canvas");
    });
}

/** Presses at `from` and moves to `to`, still pressed. */
async function pressAndMove(from: Point, to: Point): Promise<void> {
    await browser
        .action("pointer")
        .move(await pointerTarget(from))
        .pause(100)
        .down()
        .pause(100)
        .move({ ...(await pointerTarget(to)), duration: 250 })
        .pause(100)
        .perform(true);
}

/** Lets go at `at`. A new action sequence starts its pointer elsewhere, so it moves there first. */
async function letGo(at: Point): Promise<void> {
    await browser.action("pointer").move(await pointerTarget(at)).up().perform();
    await browser.pause(400);
}

async function wire(from: Point, to: Point): Promise<void> {
    await pressAndMove(from, to);
    await letGo(to);
}

const listShown = (): Promise<boolean> =>
    browser.execute(() => document.querySelector('[data-testid="reward-drop-list"]') !== null);

/** The note on the canvas's lower edge, and whether a cover hides the graph. Run inside the panel. */
const note = (): Promise<{ text: string; covered: boolean }> =>
    browser.execute(() => ({
        text: document.querySelector('[data-testid="canvas-note"]')?.textContent ?? "",
        covered: document.querySelector("p.status") !== null,
    }));

async function setter(): Promise<{ band: Point; reward: Point | null; in: Point | null }> {
    const found = await card("Setter");
    if (!found?.reward) throw new Error("Setter has no reward dot");
    return found;
}

describe("STY-17", () => {
    before(async () => {
        await serverReady();
        await openStoryGraph("Wiring_Campaign", "Empire");
        await inNewestWebview(async () => {
            await graphLoaded();
            await browser.waitUntil(async () => (await card("Setter")) !== null, {
                timeout: 30_000,
                timeoutMsg: "The Setter card was not drawn",
            });
            await (await browser.$('button.rotary-pos[title="Edit"]')).click();
            await browser.pause(300);
        });
    });

    it("lights the events the reward can reach while the wire runs and dims the rest", async () => {
        await inNewestWebview(async () => {
            const spot = await blank();
            await pressAndMove((await setter()).reward!, spot);
            const during = await lit();
            await letGo(spot);
            await browser.keys("Escape");

            expect(during.wiring).toBe(true);
            expect(during.lit).toEqual(["Linked", "Reader", "Setter"]);
            expect((await lit()).wiring).toBe(false);
        });
    });

    it("writes the flag a target reads when the wire is let go on it", async () => {
        await inNewestWebview(async () => {
            const before = await flagEdges();
            await wire((await setter()).reward!, (await card("Reader"))!.band);
            await browser.waitUntil(async () => (await flagEdges()) === before + 1, {
                timeout: 15_000,
                timeoutMsg: "No flag edge from Setter to Reader",
            });
            expect(await flagEndsAt("Reader")).toBe(true);
        });
    });

    it("keeps a corner set on an edge that is not saved yet through the next staged change", async () => {
        await inNewestWebview(async () => {
            // Setter's edge to Reader is staged: the plot file on disk does not hold it.
            const at = (await flagEdgeTo("Reader"))!.free;
            if (!at) throw new Error("No point of Setter's edge to Reader is in the clear");
            await doubleClickAt(at);
            expect((await flagEdgeTo("Reader"))!.waypoints).toBe(1);

            // Another staged change asks for the graph again: Linker's reward names LINKED anew.
            await wire((await card("Linker"))!.reward!, (await card("Linked"))!.band);
            await browser.pause(2_500);
            expect((await flagEdgeTo("Reader"))!.waypoints).toBe(1);
        });
    });

    it("changes nothing on a target that cannot take the reward, and says why", async () => {
        await inNewestWebview(async () => {
            const before = await flagEdges();
            await wire((await setter()).reward!, (await card("Plain"))!.band);
            await browser.pause(800);
            // The graph stays in sight: the reason once covered all of it until the next change.
            expect(await note()).toEqual({ text: "Not linked to Plain: Reads no flag", covered: false });
            expect(await flagEdges()).toBe(before);
            // The next action takes the note away.
            await browser.keys("Escape");
            await browser.pause(200);
            expect((await note()).text).toBe("");
        });
    });

    it("opens New and Existing on empty canvas, filters, and links the target picked", async () => {
        await inNewestWebview(async () => {
            await wire((await setter()).reward!, await blank());
            const list = await browser.$('[data-testid="reward-drop-list"]');
            await list.waitForDisplayed({ timeout: 5_000 });

            const texts = async (testid: string) =>
                browser.execute(
                    (id: string) =>
                        Array.from(document.querySelectorAll(`[data-testid="${id}"]`)).map((e) =>
                            (e.textContent ?? "").trim(),
                        ),
                    testid,
                );
            expect(await texts("reward-drop-new")).toEqual(["Flag reader - GO"]);
            expect(await texts("reward-drop-existing")).toEqual(["Reader", "Linked"]);
            expect(await texts("reward-drop-out-of-reach")).toEqual(["2 out of reach: Reads no flag"]);

            // The wheel over the list scrolls its rows; it does not close the list.
            await browser.execute(() =>
                document
                    .querySelector('[data-testid="reward-drop-existing"]')!
                    .dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: 40 })),
            );
            await browser.pause(200);
            expect(await listShown()).toBe(true);

            await (await browser.$('[data-testid="reward-drop-filter"]')).setValue("link");
            expect(await texts("reward-drop-existing")).toEqual(["Linked"]);

            const before = await flagEdges();
            await (await browser.$('[data-testid="reward-drop-existing"]')).click();
            expect(await list.isExisting()).toBe(false);
            // Setter now names LINKED: its edge leaves Reader for Linked, beside Linker's.
            await browser.waitUntil(async () => !(await flagEndsAt("Reader")), {
                timeout: 15_000,
                timeoutMsg: "Setter's edge still runs to Reader",
            });
            expect(await flagEdges()).toBe(before);
            expect(await flagEndsAt("Linked")).toBe(true);
            // Brought into view: the picked event sits inside the canvas.
            const linked = (await card("Linked"))!.band;
            const canvas = await browser.execute(() => {
                const r = document.querySelector(".canvas")!.getBoundingClientRect();
                return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
            });
            expect(linked.x > canvas.left && linked.x < canvas.right).toBe(true);
            expect(linked.y > canvas.top && linked.y < canvas.bottom).toBe(true);
        });
    });

    it("creates an event that reads the reward's flag from New", async () => {
        await inNewestWebview(async () => {
            const nodes = async () => browser.execute(() => document.querySelectorAll('[data-testid="node"]').length);
            const beforeNodes = await nodes();
            const beforeEdges = await flagEdges();
            await wire((await setter()).reward!, await blank());
            const created = await browser.$('[data-testid="reward-drop-new"]');
            await created.waitForDisplayed({ timeout: 5_000 });
            expect((await created.getText()).trim()).toBe("Flag reader - LINKED");
            await created.click();
            await browser.keys("Escape"); // the new event's name box opens; keep the name
            await browser.waitUntil(
                async () => (await nodes()) === beforeNodes + 1 && (await flagEdges()) === beforeEdges + 2,
                { timeout: 15_000, timeoutMsg: "No new flag reader with its edges" },
            );
        });
    });

    it("does not pull a reward edge off on the canvas", async () => {
        await inNewestWebview(async () => {
            const before = await flagEdges();
            await wire((await card("Linked"))!.in!, await blank());
            await browser.pause(800);
            expect(await note()).toEqual({
                text: "A reward edge changes through the reward's parameter.",
                covered: false,
            });
            expect(await flagEdges()).toBe(before);
            // And starts no wire of the reward at the edge's other end: nothing is lit, no list opens.
            expect((await lit()).wiring).toBe(false);
            expect(await listShown()).toBe(false);
        });
    });
});

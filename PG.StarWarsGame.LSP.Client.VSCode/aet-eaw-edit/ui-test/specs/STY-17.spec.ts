// STY-17: wiring from a reward dot (#223). In Edit mode a wire drawn from a reward's dot lights the
// events the reward can reach and dims the rest; let go on one, the reward's parameter names it and the
// edge appears; let go on one that cannot take it, nothing changes and the status line says why. Let go
// on empty canvas, a list opens: New, Existing with a filter, and one disabled row counting the targets
// out of reach. A reward edge is not pulled off on the canvas. Before, a wire from the dot wrote nothing.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { graphLoaded, inNewestWebview, openStoryGraph } from "./storyGraph.js";

interface Point {
    x: number;
    y: number;
}

/** The middle of an event's band and of its dots, in screen pixels, or null. Run inside the panel. */
async function card(label: string): Promise<{ band: Point; reward: Point | null; in: Point | null } | null> {
    return browser.execute((name: string) => {
        const node = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="node"]')).find(
            (n) => (n.querySelector(".band .title")?.textContent ?? "").trim() === name,
        );
        if (!node) return null;
        const middle = (el: Element | null) => {
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        };
        return {
            band: middle(node.querySelector(".band"))!,
            reward: middle(node.querySelector(".reward-socket")),
            in: middle(node.querySelector(".input-socket")),
        };
    }, label);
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

/** Whether a drawn flag edge ends at an event's input dot. Run inside the panel. */
async function flagEndsAt(label: string): Promise<boolean> {
    const input = (await card(label))?.in;
    if (!input) return false;
    return browser.execute((at: Point) => {
        return Array.from(document.querySelectorAll('[data-testid="connection"].k-Flag')).some((svg) => {
            const path = svg.querySelector<SVGPathElement>("path:not(.glow-underlay):not(.edge-hit)");
            const ctm = path?.getScreenCTM();
            if (!path || !ctm) return false;
            const end = path.getPointAtLength(path.getTotalLength());
            const x = end.x * ctm.a + end.y * ctm.c + ctm.e;
            const y = end.x * ctm.b + end.y * ctm.d + ctm.f;
            return Math.hypot(x - at.x, y - at.y) < 24;
        });
    }, input);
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

/** A point in the panel as a pointer target: an offset from the body's middle. Run inside the panel. */
async function target(p: Point) {
    const middle = await browser.execute(() => {
        const r = document.body.getBoundingClientRect();
        return {
            x: (Math.max(r.left, 0) + Math.min(r.right, window.innerWidth)) / 2,
            y: (Math.max(r.top, 0) + Math.min(r.bottom, window.innerHeight)) / 2,
        };
    });
    return { origin: await browser.$("body"), x: Math.round(p.x - middle.x), y: Math.round(p.y - middle.y) };
}

/** Presses at `from` and moves to `to`, still pressed. */
async function pressAndMove(from: Point, to: Point): Promise<void> {
    await browser
        .action("pointer")
        .move(await target(from))
        .pause(100)
        .down()
        .pause(100)
        .move({ ...(await target(to)), duration: 250 })
        .pause(100)
        .perform(true);
}

/** Lets go at `at`. A new action sequence starts its pointer elsewhere, so it moves there first. */
async function letGo(at: Point): Promise<void> {
    await browser.action("pointer").move(await target(at)).up().perform();
    await browser.pause(400);
}

async function wire(from: Point, to: Point): Promise<void> {
    await pressAndMove(from, to);
    await letGo(to);
}

const status = (): Promise<string> =>
    browser.execute(() => document.querySelector("p.status")?.textContent ?? "");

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

    it("changes nothing on a target that cannot take the reward, and says why", async () => {
        await inNewestWebview(async () => {
            const before = await flagEdges();
            await wire((await setter()).reward!, (await card("Plain"))!.band);
            await browser.pause(800);
            expect(await status()).toBe("Not linked to Plain: Reads no flag");
            expect(await flagEdges()).toBe(before);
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
            expect(await status()).toBe("A reward edge changes through the reward's parameter");
            expect(await flagEdges()).toBe(before);
        });
    });
});

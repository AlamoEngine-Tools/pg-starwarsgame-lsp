// STY-14: where an event's edges start and end (#223). An event's in and out dots sit on its band, so
// a requirement runs band to band. A reward that can make an edge - it names a flag, an event, a
// branch or a battle, or plays something a listener waits for - has a dot of its own on its strip,
// and its edges leave from there; the dot is hollow while nothing is at the other end, and a reward
// that can make no edge has none. AND and OR junctions keep their in and out dots. Before, every
// edge left from one dot halfway down the card, whatever made it.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { type Box, eventCard as card, graphLoaded, inNewestWebview, openStoryGraph } from "./storyGraph.js";

/** The first point of each drawn edge of a kind, in screen pixels. Run inside the panel. */
async function edgeStarts(kind: string): Promise<{ x: number; y: number }[]> {
    return browser.execute((k: string) => {
        return Array.from(document.querySelectorAll<SVGElement>(`[data-testid="connection"].k-${k}`)).flatMap((svg) => {
            const path = svg.querySelector<SVGPathElement>("path:not(.glow-underlay)");
            const ctm = path?.getScreenCTM();
            if (!path || !ctm) return [];
            const at = path.getPointAtLength(0);
            return [{ x: at.x * ctm.a + at.y * ctm.c + ctm.e, y: at.x * ctm.b + at.y * ctm.d + ctm.f }];
        });
    }, kind);
}

/** Whether every AND junction carries an in and an out dot. Run inside the panel. */
async function junctionDots(): Promise<{ count: number; withBoth: number }> {
    return browser.execute(() => {
        const junctions = Array.from(document.querySelectorAll('[data-testid="node"].k-AndJunction'));
        return {
            count: junctions.length,
            withBoth: junctions.filter((j) => j.querySelector(".input-socket") && j.querySelector(".output-socket"))
                .length,
        };
    });
}

const within = (y: number, box: Box) => y > box.top && y < box.bottom;
/**
 * Whether an edge leaves from this dot: at its height, just right of it. The classic preset starts a
 * connection 12px out from the socket it leaves, not at the socket's middle.
 */
const leaves = (start: { x: number; y: number }, dot: { x: number; y: number }) =>
    Math.abs(start.y - dot.y) <= 3 && start.x >= dot.x && start.x - dot.x <= 15;

describe("STY-14", () => {
    before(async () => {
        await serverReady();
        await openStoryGraph("Dots_Campaign", "Empire");
        await inNewestWebview(async () => {
            await graphLoaded();
            await browser.waitUntil(async () => (await card("Finale")) !== null, {
                timeout: 30_000,
                timeoutMsg: "The events' nodes did not mount",
            });
        });
    });

    it("puts an event's in and out dots on its band", async () => {
        await inNewestWebview(async () => {
            for (const label of ["Opening", "Reacts", "Lonely", "Finale"]) {
                const c = (await card(label))!;
                expect(within(c.in!.y, c.band)).toBe(true);
                expect(within(c.out!.y, c.band)).toBe(true);
            }
        });
    });

    it("gives a reward that can make an edge a dot on its strip, hollow while nothing is linked", async () => {
        await inNewestWebview(async () => {
            const opening = (await card("Opening"))!;
            expect(opening.reward).not.toBeNull();
            expect(within(opening.reward!.y, opening.strip!)).toBe(true);
            expect(opening.reward!.hollow).toBe(false);

            const lonely = (await card("Lonely"))!;
            expect(lonely.reward).not.toBeNull();
            expect(lonely.reward!.hollow).toBe(true);

            // Credits name nothing the graph draws an edge to.
            expect((await card("Reacts"))!.reward).toBeNull();
        });
    });

    it("starts the flag edge at the reward dot and the requirement at the band", async () => {
        await inNewestWebview(async () => {
            const opening = (await card("Opening"))!;
            const flags = await edgeStarts("Flag");
            expect(flags.length).toBe(1);
            expect(leaves(flags[0], opening.reward!)).toBe(true);

            const requirements = await edgeStarts("Prereq");
            expect(requirements.some((start) => leaves(start, opening.out!))).toBe(true);
        });
    });

    it("keeps the AND junction's in and out dots", async () => {
        await inNewestWebview(async () => {
            const dots = await junctionDots();
            expect(dots.count).toBe(1);
            expect(dots.withBoth).toBe(1);
        });
    });
});

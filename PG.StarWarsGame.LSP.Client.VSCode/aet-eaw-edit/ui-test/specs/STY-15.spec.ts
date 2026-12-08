// STY-15: how edges run (#223). Every edge is square-cornered and keeps its arrowhead. Edges of one
// kind that meet at one event without a junction turn at one point in front of its input and run in
// together; that point carries a hollow merge dot. An AND or OR junction is the join itself, so
// nothing merges in front of one, and a lone edge has no dot. Before, every edge was a curve and
// nothing marked a merge.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { graphLoaded, inNewestWebview, openStoryGraph } from "./storyGraph.js";

interface Drawn {
    kind: string;
    d: string;
    marker: string;
    mergeDots: { x: number; y: number }[];
}

/** Every drawn edge: its kind, its path, its arrowhead and its merge dots in screen pixels. Run inside the panel. */
async function edges(): Promise<Drawn[]> {
    return browser.execute(() =>
        Array.from(document.querySelectorAll<SVGElement>('[data-testid="connection"]')).flatMap((svg) => {
            const path = svg.querySelector<SVGPathElement>("path:not(.glow-underlay)");
            if (!path) return [];
            const kind = Array.from(svg.classList).find((c) => c.startsWith("k-"))?.slice(2) ?? "";
            return [
                {
                    kind,
                    d: path.getAttribute("d") ?? "",
                    marker: getComputedStyle(path).markerEnd,
                    mergeDots: Array.from(svg.querySelectorAll('[data-testid="merge-dot"]')).map((dot) => {
                        const r = dot.getBoundingClientRect();
                        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
                    }),
                },
            ];
        }),
    );
}

/** An event's input dot in screen pixels, or null while it is not mounted. Run inside the panel. */
async function inputDot(label: string): Promise<{ x: number; y: number } | null> {
    return browser.execute((name: string) => {
        const node = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="node"]')).find(
            (n) => (n.querySelector(".band .title")?.textContent ?? "").trim() === name,
        );
        const dot = node?.querySelector(".input-socket");
        if (!dot) return null;
        const r = dot.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, label);
}

const NUMBER = "-?\\d+(?:\\.\\d+)?(?:e-?\\d+)?";
const POLYLINE = new RegExp(`^M ${NUMBER} ${NUMBER}(?: L ${NUMBER} ${NUMBER})+$`);

/** The corners of a path drawn as straight lines, or null for anything else (a curve). */
function corners(d: string): { x: number; y: number }[] | null {
    if (!POLYLINE.test(d.trim())) return null;
    const numbers = d.match(new RegExp(NUMBER, "g"))!.map(Number);
    const points: { x: number; y: number }[] = [];
    for (let i = 0; i < numbers.length; i += 2) points.push({ x: numbers[i], y: numbers[i + 1] });
    return points;
}

const square = (points: { x: number; y: number }[]) =>
    points.slice(1).every((q, i) => Math.abs(q.x - points[i].x) < 0.01 || Math.abs(q.y - points[i].y) < 0.01);

describe("STY-15", () => {
    before(async () => {
        await serverReady();
        await openStoryGraph("Route_Campaign", "Empire");
        await inNewestWebview(async () => {
            await graphLoaded();
            await browser.waitUntil(async () => (await inputDot("Gate")) !== null && (await edges()).length >= 5, {
                timeout: 30_000,
                timeoutMsg: "The events' nodes and edges did not mount",
            });
        });
    });

    it("draws every edge square-cornered, with its arrowhead", async () => {
        await inNewestWebview(async () => {
            const drawn = await edges();
            for (const edge of drawn) {
                const points = corners(edge.d);
                expect(points).not.toBeNull();
                expect(square(points!)).toBe(true);
                expect(edge.marker).not.toBe("none");
            }
            // The layout puts at least one edge across a difference in height, so it turns.
            expect(drawn.some((edge) => corners(edge.d)!.length > 2)).toBe(true);
        });
    });

    it("joins the two flag edges at one merge dot in front of the event that reads the flag", async () => {
        await inNewestWebview(async () => {
            const flags = (await edges()).filter((edge) => edge.kind === "Flag");
            expect(flags.length).toBe(2);
            const dots = flags.flatMap((edge) => edge.mergeDots);
            expect(dots.length).toBe(2);
            expect(Math.abs(dots[0].x - dots[1].x)).toBeLessThanOrEqual(1);
            expect(Math.abs(dots[0].y - dots[1].y)).toBeLessThanOrEqual(1);

            const input = (await inputDot("Reacts"))!;
            expect(Math.abs(dots[0].y - input.y)).toBeLessThanOrEqual(3);
            expect(dots[0].x).toBeLessThan(input.x);
        });
    });

    it("puts no merge dot on a lone edge or in front of a junction", async () => {
        await inNewestWebview(async () => {
            const requirements = (await edges()).filter((edge) => edge.kind === "Prereq");
            // Finale's own, two into the AND junction, and the junction's into Gate.
            expect(requirements.length).toBe(4);
            for (const edge of requirements) {
                expect(edge.mergeDots.length).toBe(0);
            }
        });
    });
});

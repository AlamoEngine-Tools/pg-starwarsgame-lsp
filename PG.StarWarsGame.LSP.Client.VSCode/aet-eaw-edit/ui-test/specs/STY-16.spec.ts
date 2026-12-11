// STY-16: waypoints on an edge (#223). In Edit mode a double-click on an edge adds a corner where it was
// clicked, the corner drags, and a double-click on it or Delete takes it away. The corners are saved
// with the layout, per edge: they come back when the graph opens again and Arrange leaves them alone.
// Outside Edit mode a double-click adds nothing. Before, an edge had no corners of its own.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import {
    closeAll,
    doubleClickAt,
    graphLoaded,
    inNewestWebview,
    openStoryGraph,
    pathCorners,
    type Point,
    pointerTarget,
} from "./storyGraph.js";

interface Waypoint {
    /** In the canvas's own coordinates, as saved. */
    cx: number;
    cy: number;
    /** On screen, in the panel. */
    x: number;
    y: number;
}

interface Edge {
    d: string;
    waypoints: Waypoint[];
    /** Halfway along the line, on screen. */
    mid: Point;
}

/** The requirement edge as drawn, or null while it is not. Run inside the panel. */
async function edge(): Promise<Edge | null> {
    return browser.execute(() => {
        const svg = document.querySelector('[data-testid="connection"].k-Prereq');
        const path = svg?.querySelector<SVGPathElement>("path:not(.glow-underlay):not(.edge-hit)");
        const ctm = path?.getScreenCTM();
        if (!svg || !path || !ctm) return null;
        const screen = (x: number, y: number) => ({ x: x * ctm.a + y * ctm.c + ctm.e, y: x * ctm.b + y * ctm.d + ctm.f });
        const half = path.getPointAtLength(path.getTotalLength() / 2);
        return {
            d: path.getAttribute("d") ?? "",
            waypoints: Array.from(svg.querySelectorAll('[data-testid="waypoint"]')).map((c) => {
                const cx = Number(c.getAttribute("cx"));
                const cy = Number(c.getAttribute("cy"));
                return { cx, cy, ...screen(cx, cy) };
            }),
            mid: screen(half.x, half.y),
        };
    });
}

/** Whether the line runs through the waypoint: at a corner, or along a straight stretch past it. */
const passes = (d: string, w: Waypoint) => {
    const points = pathCorners(d);
    return points.slice(1).some((b, i) => {
        const a = points[i];
        const across = Math.abs(a.y - b.y) < 0.5 && Math.abs(a.y - w.cy) < 0.5;
        const upDown = Math.abs(a.x - b.x) < 0.5 && Math.abs(a.x - w.cx) < 0.5;
        return (
            (across && w.cx >= Math.min(a.x, b.x) - 0.5 && w.cx <= Math.max(a.x, b.x) + 0.5) ||
            (upDown && w.cy >= Math.min(a.y, b.y) - 0.5 && w.cy <= Math.max(a.y, b.y) + 0.5)
        );
    });
};

async function drag(from: Point, to: Point): Promise<void> {
    const a = await pointerTarget(from);
    const b = await pointerTarget(to);
    await browser
        .action("pointer")
        .move(a)
        .pause(100)
        .down()
        .pause(100)
        .move({ ...b, duration: 250 })
        .pause(100)
        .up()
        .perform();
    await browser.pause(300);
}

async function enterEdit(): Promise<void> {
    await (await browser.$('button.rotary-pos[title="Edit"]')).click();
    await browser.pause(300);
}

async function edgeDrawn(): Promise<Edge> {
    await browser.waitUntil(async () => (await edge()) !== null, {
        timeout: 30_000,
        timeoutMsg: "The requirement edge was not drawn",
    });
    return (await edge())!;
}

async function reopen(): Promise<void> {
    // The save is a notification; give it a moment before the graph asks for the layout again.
    await browser.pause(800);
    await closeAll();
    await openStoryGraph("Waypoints_Campaign", "Empire");
}

describe("STY-16", () => {
    before(async () => {
        await serverReady();
        await openStoryGraph("Waypoints_Campaign", "Empire");
        await inNewestWebview(async () => {
            await graphLoaded();
            await edgeDrawn();
        });
    });

    it("adds nothing on a double-click outside Edit mode", async () => {
        await inNewestWebview(async () => {
            await doubleClickAt((await edgeDrawn()).mid);
            expect((await edgeDrawn()).waypoints.length).toBe(0);
        });
    });

    it("adds a waypoint where the edge is double-clicked in Edit mode, on the line", async () => {
        await inNewestWebview(async () => {
            await enterEdit();
            const before = await edgeDrawn();
            await doubleClickAt(before.mid);

            const after = await edgeDrawn();
            expect(after.waypoints.length).toBe(1);
            const [w] = after.waypoints;
            expect(Math.abs(w.x - before.mid.x)).toBeLessThanOrEqual(3);
            expect(Math.abs(w.y - before.mid.y)).toBeLessThanOrEqual(3);
            expect(passes(after.d, w)).toBe(true);
        });
    });

    it("moves the waypoint by dragging it, and the edge turns there", async () => {
        await inNewestWebview(async () => {
            const [w] = (await edgeDrawn()).waypoints;
            await drag(w, { x: w.x, y: w.y + 60 });

            const after = await edgeDrawn();
            expect(after.waypoints.length).toBe(1);
            const [moved] = after.waypoints;
            expect(Math.abs(moved.y - (w.y + 60))).toBeLessThanOrEqual(3);
            expect(moved.cy).toBeGreaterThan(w.cy);
            expect(passes(after.d, moved)).toBe(true);
            expect(
                pathCorners(after.d).some((q) => Math.abs(q.x - moved.cx) < 0.5 && Math.abs(q.y - moved.cy) < 0.5),
            ).toBe(true);
        });
    });

    it("keeps the waypoint through Arrange and when the graph opens again", async () => {
        const placed = await inNewestWebview(async () => {
            const [w] = (await edgeDrawn()).waypoints;
            await (await browser.$('[title="Arrange - recompute the automatic layout"]')).click();
            await browser.pause(800);
            const arranged = await edgeDrawn();
            expect(arranged.waypoints.map((a) => [a.cx, a.cy])).toEqual([[w.cx, w.cy]]);
            return w;
        });

        await reopen();
        await inNewestWebview(async () => {
            await graphLoaded();
            await browser.waitUntil(async () => ((await edge())?.waypoints.length ?? 0) > 0, {
                timeout: 30_000,
                timeoutMsg: "The waypoint did not come back with the graph",
            });
            const back = await edgeDrawn();
            expect(back.waypoints.map((a) => [a.cx, a.cy])).toEqual([[placed.cx, placed.cy]]);
            expect(passes(back.d, back.waypoints[0])).toBe(true);
        });
    });

    it("removes a waypoint with Delete and one with a double-click, for good", async () => {
        await inNewestWebview(async () => {
            await enterEdit();
            const [w] = (await edgeDrawn()).waypoints;
            await drag(w, w); // a press focuses it
            await browser.keys("Delete");
            await browser.pause(300);
            expect((await edgeDrawn()).waypoints.length).toBe(0);

            await doubleClickAt((await edgeDrawn()).mid);
            const [added] = (await edgeDrawn()).waypoints;
            expect(added).toBeDefined();
            await doubleClickAt(added);
            expect((await edgeDrawn()).waypoints.length).toBe(0);
        });

        await reopen();
        await inNewestWebview(async () => {
            await graphLoaded();
            await edgeDrawn();
            await browser.pause(1_000);
            expect((await edgeDrawn()).waypoints.length).toBe(0);
        });
    });
});

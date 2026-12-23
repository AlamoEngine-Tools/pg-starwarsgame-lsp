// The Mod Browser's steps, timed in its webview: see wdio.conf.ts. A step runs from the press - done by
// script, at a known instant - until what it waited for is on the page and nothing has changed for a
// second: no node added or removed, no answer from the host, no long task. Its record names the long
// tasks inside it, every message the host sent and its size, and the size of the page afterwards.
import fs from "node:fs";
import path from "node:path";
import { browser } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { openOutline, searchPlate, tableReady } from "../specs/modBrowser.js";
import { inNewestWebview } from "../specs/storyGraph.js";

const label = process.env.AET_TIMING_LABEL ?? "current";
const units = (process.env.AET_TIMING_UNITS ?? "")
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);
const list = process.env.AET_TIMING_LIST ?? "Game Objects";
const out = path.join(import.meta.dirname, "out", label);

/** What one step took. Times in milliseconds from the press. */
interface Step {
    step: string;
    /** When what the step waited for was on the page; null when it never was. */
    condMs: number | null;
    /** The last change the step caused: a node, a message or the end of a long task. */
    settledMs: number;
    timedOut: boolean;
    longCount: number;
    longMs: number;
    longMax: number;
    messages: { ms: number; type: string; bytes: number }[];
    nodes: number;
    railRows: number;
    tableRows: number;
    heapMb: number | null;
    /** The long animation frames inside the step: their script time, and their style and layout time. */
    frameCount: number;
    scriptMs: number;
    styleLayoutMs: number;
    /** The scripts that took longest, by what started them. */
    topScripts: { what: string; ms: number }[];
    /**
     * The style and layout the step left to do, forced and timed once it settled. A window on the hidden
     * desktop draws no frames, so this is the part a visible window pays in its next frame.
     */
    layoutMs: number;
    /** The press, on the wall clock, to find the step's requests in the server's log. */
    wall0: number;
    /** Why the step did not run. Not "error": WebDriver reads a script result with that key as its own failure. */
    problem?: string;
}

/** The recorder, installed once in the webview: long tasks, messages from the host, and the last change. */
function install(): void {
    const w = window as any;
    if (w.__timing) {
        return;
    }
    const t: any = { longtasks: [] as number[][], frames: [] as any[], messages: [] as { at: number; data: any }[], lastChange: 0 };
    w.__timing = t;
    new PerformanceObserver((entries) => {
        for (const e of entries.getEntries()) {
            t.longtasks.push([e.startTime, e.duration]);
        }
    }).observe({ type: "longtask" });
    // A long animation frame says how much of it was script and how much style and layout.
    new PerformanceObserver((entries) => {
        for (const e of entries.getEntries() as any[]) {
            t.frames.push({
                start: e.startTime,
                end: e.startTime + e.duration,
                styleLayout: e.styleAndLayoutStart > 0 ? e.startTime + e.duration - e.styleAndLayoutStart : 0,
                scripts: (e.scripts ?? []).map((s: any) => ({
                    ms: s.duration,
                    what: `${s.invoker ?? "?"} ${s.sourceFunctionName ?? ""}`.trim(),
                })),
            });
        }
    }).observe({ type: "long-animation-frame" });
    window.addEventListener(
        "message",
        (e) => {
            const now = performance.now();
            t.messages.push({ at: now, data: e.data });
            t.lastChange = Math.max(t.lastChange, now);
        },
        true,
    );
    new MutationObserver(() => {
        t.lastChange = performance.now();
    }).observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["class", "hidden", "aria-selected", "aria-expanded", "disabled"],
    });
    const lower = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
    t.railNodes = () => Array.from(document.querySelectorAll<HTMLElement>('nav.rail [role="treeitem"]'));
    t.depthOf = (n: HTMLElement) => n.querySelectorAll(".guide").length;
    t.railNode = (text: string, depth: number) =>
        t.railNodes().find(
            (n: HTMLElement) => lower(n.querySelector(".label")?.textContent) === lower(text) && t.depthOf(n) === depth,
        ) ?? null;
    t.row = (name: string) =>
        Array.from(document.querySelectorAll<HTMLElement>("table.data-table tbody tr")).find(
            (r) => lower(r.querySelector("td")?.textContent) === lower(name),
        ) ?? null;
}

/** One step in the webview: the action on its target, then the wait. Answers a {@link Step} without its name. */
function run(
    action: string,
    target: string,
    depth: number,
    until: string,
    quietMs: number,
    limitMs: number,
    done: (result: unknown) => void,
): void {
    const t = (window as any).__timing;
    const fromMsg = t.messages.length;
    const fromLong = t.longtasks.length;
    const fromFrame = t.frames.length;
    const t0 = performance.now();
    const wall0 = Date.now();
    t.lastChange = t0;
    const el: HTMLElement | null = action.startsWith("rail")
        ? t.railNode(target, depth)
        : action.startsWith("row")
          ? t.row(target)
          : action === "type"
            ? document.querySelector<HTMLInputElement>(".data-table-foot .search-plate .search-plate-field")
            : null;
    if (action !== "none" && el === null) {
        done({ wall0, problem: `No target for ${action} - ${target}` });
        return;
    }
    if (action === "railClick" || action === "rowClick") {
        el!.click();
    } else if (action === "railUnfold") {
        // Choosing a list may have unfolded it already; the twisty of an open list would fold it.
        if (el!.getAttribute("aria-expanded") !== "true") {
            el!.querySelector<HTMLElement>(".twisty")!.click();
        }
    } else if (action === "railFold") {
        if (el!.getAttribute("aria-expanded") === "true") {
            el!.querySelector<HTMLElement>(".twisty")!.click();
        }
    } else if (action === "railDouble" || action === "rowDouble") {
        (action === "rowDouble" ? el!.querySelector("td") ?? el! : el!).dispatchEvent(
            new MouseEvent("dblclick", { bubbles: true, cancelable: true, detail: 2 }),
        );
    } else if (action === "type") {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
        setter.call(el, target);
        el!.dispatchEvent(new Event("input", { bubbles: true }));
    }
    const met = (): boolean => {
        if (until === "tableRows") {
            return document.querySelectorAll("table.data-table tbody tr").length > 0;
        }
        if (until === "row") {
            return t.row(target) !== null;
        }
        if (until === "entryTitle") {
            return (document.querySelector("section.entry-head .entry-title")?.textContent ?? "").trim() === target;
        }
        if (until === "railChildren" || until === "railNoChildren") {
            const nodes = t.railNodes();
            const at = nodes.findIndex(
                (n: HTMLElement) =>
                    (n.querySelector(".label")?.textContent ?? "").trim().toLowerCase() === target.toLowerCase() &&
                    t.depthOf(n) === depth,
            );
            const unfolded = at >= 0 && at + 1 < nodes.length && t.depthOf(nodes[at + 1]) > depth;
            return until === "railChildren" ? unfolded : !unfolded;
        }
        return true;
    };
    const longEnd = (): number =>
        t.longtasks.slice(fromLong).reduce((m: number, [s, d]: number[]) => Math.max(m, s + d), 0);
    let cond = -1;
    const finish = (timedOut: boolean): void => {
        const longs: number[][] = t.longtasks.slice(fromLong).filter(([s]: number[]) => s >= t0 - 50);
        const size = (data: unknown): number => {
            try {
                return JSON.stringify(data ?? null).length;
            } catch {
                return -1;
            }
        };
        const memory = (performance as any).memory;
        const r0 = performance.now();
        void document.body.getBoundingClientRect().height;
        void document.body.offsetHeight;
        const layoutMs = Math.round(performance.now() - r0);
        const frames: any[] = t.frames.slice(fromFrame).filter((f: any) => f.end >= t0);
        const byScript = new Map<string, number>();
        for (const f of frames) {
            for (const s of f.scripts) {
                byScript.set(s.what, (byScript.get(s.what) ?? 0) + s.ms);
            }
        }
        done({
            wall0,
            condMs: cond < 0 ? null : Math.round(cond - t0),
            settledMs: Math.round(Math.max(t.lastChange, longEnd(), cond) - t0),
            timedOut,
            longCount: longs.length,
            longMs: Math.round(longs.reduce((s, [, d]) => s + d, 0)),
            longMax: Math.round(longs.reduce((m, [, d]) => Math.max(m, d), 0)),
            messages: t.messages.slice(fromMsg).map((m: { at: number; data: any }) => ({
                ms: Math.round(m.at - t0),
                type: String(m.data?.type ?? "?"),
                bytes: size(m.data),
            })),
            nodes: document.getElementsByTagName("*").length,
            railRows: t.railNodes().length,
            tableRows: document.querySelectorAll("table.data-table tbody tr").length,
            heapMb: memory ? Math.round(memory.usedJSHeapSize / 1048576) : null,
            layoutMs,
            frameCount: frames.length,
            scriptMs: Math.round(frames.reduce((n, f) => n + f.scripts.reduce((m: number, s: any) => m + s.ms, 0), 0)),
            styleLayoutMs: Math.round(frames.reduce((n, f) => n + f.styleLayout, 0)),
            topScripts: [...byScript.entries()]
                .sort((a, b) => b[1] - a[1])
                .slice(0, 3)
                .map(([what, ms]) => ({ what, ms: Math.round(ms) })),
        });
    };
    const tick = (): void => {
        const now = performance.now();
        if (cond < 0 && met()) {
            cond = now;
        }
        if (cond >= 0 && now - Math.max(t.lastChange, longEnd(), cond) >= quietMs) {
            finish(false);
            return;
        }
        if (now - t0 >= limitMs) {
            finish(true);
            return;
        }
        setTimeout(tick, 16);
    };
    setTimeout(tick, 0);
}

const steps: Step[] = [];

/**
 * Scrolls the rail or the table from its top until a row is drawn - both draw only the rows in view -
 * and brings it into the middle, as a reader scrolls to it. Not timed. Answers whether it was found.
 */
function reveal(kind: string, target: string, depth: number, done: (found: boolean) => void): void {
    const t = (window as any).__timing;
    const find = (): HTMLElement | null => (kind === "rail" ? t.railNode(target, depth) : t.row(target));
    const scroller = document.querySelector<HTMLElement>(kind === "rail" ? "nav.rail" : ".data-table-scroll");
    if (scroller === null) {
        done(false);
        return;
    }
    const look = (): void => {
        const found = find();
        if (found !== null) {
            found.scrollIntoView({ block: "center" });
            setTimeout(() => done(true), 300);
        } else if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1) {
            done(false);
        } else {
            scroller.scrollTop += scroller.clientHeight;
            setTimeout(look, 50);
        }
    };
    if (find() === null) {
        scroller.scrollTop = 0;
    }
    setTimeout(look, 50);
}

async function revealed(kind: string, target: string, depth: number): Promise<boolean> {
    return (await browser.executeAsync(reveal, kind, target, depth)) as boolean;
}

async function step(name: string, action: string, target: string, depth: number, until: string): Promise<void> {
    const result = (await browser.executeAsync(run, action, target, depth, until, 1000, 60_000)) as Omit<Step, "step">;
    const record = { step: name, ...result } as Step;
    steps.push(record);
    const messages = (record.messages ?? []).filter((m) => m.type !== "?");
    const kb = Math.round(messages.reduce((s, m) => s + Math.max(0, m.bytes), 0) / 1024);
    console.log(
        `${name}: ${record.problem ?? `${record.condMs ?? "never"} ms to the change, ${record.settledMs} ms to settle` +
            `${record.timedOut ? " (limit)" : ""}; long tasks ${record.longCount} / ${record.longMs} ms (max ${record.longMax});` +
            ` ${messages.length} messages, ${kb} KB; layout left ${record.layoutMs} ms;` +
            ` ${record.nodes} nodes, ${record.railRows} tree rows, ${record.tableRows} table rows` +
            `${record.heapMb === null ? "" : `, heap ${record.heapMb} MB`}`}`,
    );
    if (record.problem === undefined && record.frameCount > 0) {
        console.log(
            `  frames ${record.frameCount}: script ${record.scriptMs} ms, style and layout ${record.styleLayoutMs} ms; ` +
                record.topScripts.map((s) => `${s.what} ${s.ms} ms`).join("; "),
        );
    }
}

function wall(name: string, from: number): void {
    const ms = Date.now() - from;
    steps.push({
        step: name,
        condMs: ms,
        settledMs: ms,
        timedOut: false,
        longCount: 0,
        longMs: 0,
        longMax: 0,
        messages: [],
        nodes: 0,
        railRows: 0,
        tableRows: 0,
        heapMb: null,
        layoutMs: 0,
        frameCount: 0,
        scriptMs: 0,
        styleLayoutMs: 0,
        topScripts: [],
        wall0: from,
    });
    console.log(`${name}: ${ms} ms (wall clock)`);
}

describe("Mod Browser timing", () => {
    before(async () => {
        if (units.length < 2) {
            throw new Error("AET_TIMING_UNITS names fewer than two units.");
        }
        // A step waits up to two minutes inside the page.
        await browser.setTimeout({ script: 180_000 });
        const from = Date.now();
        await serverReady(1_500_000);
        wall("server ready", from);
    });

    after(() => {
        fs.mkdirSync(out, { recursive: true });
        fs.writeFileSync(path.join(out, "steps.json"), JSON.stringify(steps, null, 1));
    });

    it("times the list, the tree and a unit's page", async () => {
        const from = Date.now();
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await tableReady(600_000);
            wall("open Game Data", from);
            await browser.execute(install);

            await step(`list: show ${list}`, "railClick", list, 0, "tableRows");
            await step(`tree: unfold ${list}`, "railUnfold", list, 0, "railChildren");
            // The tree holds the rows the list has loaded: a unit beyond them is timed in the table only.
            const inTree: string[] = [];
            for (const unit of units) {
                if (await revealed("rail", unit, 1)) {
                    inTree.push(unit);
                }
            }
            console.log(`in the tree: ${inTree.join(", ") || "none"}`);
            for (const [i, unit] of [...inTree, ...inTree.slice(0, 1)].entries()) {
                const again = i === inTree.length ? " again" : "";
                await revealed("rail", unit, 1);
                await step(`tree: select ${unit}${again}`, "railClick", unit, 1, "none");
                await step(`tree: open ${unit}${again}`, "railDouble", unit, 1, "entryTitle");
            }
            await step(`tree: fold ${list}`, "railFold", list, 0, "railNoChildren");

            await step(`list: show ${list} again`, "railClick", list, 0, "tableRows");
            await tableReady();
            await searchPlate();
            for (const unit of units) {
                await step(`table: search ${unit}`, "type", unit, 0, "row");
                await revealed("row", unit, 0);
                await step(`table: select ${unit}`, "rowClick", unit, 0, "none");
                await step(`table: open ${unit}`, "rowDouble", unit, 0, "entryTitle");
                await tableReady();
            }
        });
    });
});

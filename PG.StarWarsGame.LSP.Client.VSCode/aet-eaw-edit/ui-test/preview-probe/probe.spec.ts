// Opens the unit's or the file's preview and hands the probe its tools: see wdio.conf.ts.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { browser } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { openInPreview } from "../specs/preview.js";
import { inNewestWebview } from "../specs/storyGraph.js";
import { modelShown, openUnit } from "../specs/unitPreview.js";

const label = process.env.AET_PROBE_LABEL ?? "current";
const unit = process.env.AET_PROBE_UNIT ?? "";
const file = process.env.AET_PROBE_FILE;
const script = process.env.AET_PROBE_SCRIPT;
const out = path.join(import.meta.dirname, "out", label);

/** What a probe works with. Everything it reads of the preview it reads through {@link Probe.page}. */
export interface Probe {
    /** The unit the run opened, or the file. */
    unit: string;
    /**
     * Runs a function inside the preview's page and returns what it returns. The function is sent as
     * its text, so it reads nothing of the probe's own module: what it needs goes in as arguments.
     * The viewport is `window.aetDebugViewport` there.
     */
    page<T>(run: (...args: never[]) => T | Promise<T>, ...args: unknown[]): Promise<T>;
    /** Saves the window as out/<label>/<name>.png. */
    shot(name: string): Promise<void>;
    pause(ms: number): Promise<void>;
    /** A line of out/<label>/probe.log, also on the console. */
    log(line: string): void;
}

describe("preview probe", () => {
    it("runs the probe in the unit's preview", async () => {
        fs.mkdirSync(out, { recursive: true });
        const lines: string[] = [];
        const probe: Probe = {
            unit: file ?? unit,
            page: (run, ...args) => browser.execute(run as never, ...args) as never,
            shot: async (name) => {
                await browser.saveScreenshot(path.join(out, `${name}.png`));
            },
            pause: (ms) => browser.pause(ms),
            log: (line) => {
                lines.push(line);
                console.log(line);
            },
        };

        await serverReady(900_000);
        if (file === undefined) {
            await openUnit(unit);
        } else {
            await openInPreview(path.resolve(file));
        }
        try {
            await inNewestWebview(async () => {
                await modelShown();
                await probe.shot("opened");
                if (script !== undefined) {
                    const module = (await import(pathToFileURL(path.resolve(script)).href)) as {
                        default: (probe: Probe) => Promise<void>;
                    };
                    await module.default(probe);
                }
            }, 300_000);
        } finally {
            fs.writeFileSync(path.join(out, "probe.log"), lines.join("\n") + "\n");
        }
    });
});

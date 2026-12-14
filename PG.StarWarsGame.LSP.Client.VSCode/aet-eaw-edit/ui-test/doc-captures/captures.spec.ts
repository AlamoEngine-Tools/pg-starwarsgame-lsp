// The documentation captures of one session: each id run.mjs asked for, from its brief's first step, in
// this session's theme. Every capture starts and ends at the Baseline; its outcome goes to the results
// file run.mjs reports from.
import fs from "node:fs";
import path from "node:path";
import { browser } from "@wdio/globals";
import { setSettings } from "../protocol.js";
import { captures } from "./captures.js";
import {
    frame,
    ids,
    ready,
    rejected,
    reset,
    results,
    session,
    theme,
} from "./harness.js";

const outcomes: Record<string, { outcome: string; detail?: string }> = {};
const write = () => {
    fs.mkdirSync(path.dirname(results), { recursive: true });
    fs.writeFileSync(results, JSON.stringify(outcomes, null, 2));
};

describe(`Documentation captures, ${theme}, ${session}`, () => {
    before(async () => {
        for (const id of ids) outcomes[id] = { outcome: "not run" };
        write();
        // Sized first: sizing sends the window behind the desktop's others and hands the focus back,
        // which should not wait for the server.
        await frame();
        // Without a project file the server offers one and never reports ready; the offer is the
        // capture, so nothing clears the notifications before it.
        if (session !== "start-no-project") {
            await ready();
            await reset();
        }
    });

    for (const id of ids) {
        it(id, async () => {
            const capture = captures[id];
            if (capture === undefined) {
                outcomes[id] = {
                    outcome: "fail",
                    detail: "no capture in captures.ts",
                };
                write();
                throw new Error(`No capture '${id}' in captures.ts`);
            }
            const settings = capture.settings ?? {};
            try {
                if (Object.keys(settings).length > 0)
                    await setSettings(settings);
                await capture.run();
                outcomes[id] = { outcome: "pass" };
            } catch (e) {
                outcomes[id] = {
                    outcome: "fail",
                    detail: e instanceof Error ? e.message : String(e),
                };
                // What the window showed when a step failed, beside a check's rejected frame.
                const look = path.join(rejected, `${id}.${theme}.failed.png`);
                fs.mkdirSync(path.dirname(look), { recursive: true });
                await browser.saveScreenshot(look).catch(() => undefined);
                throw e;
            } finally {
                write();
                await reset().catch(() => undefined);
                if (Object.keys(settings).length > 0)
                    await setSettings(
                        Object.fromEntries(
                            Object.keys(settings).map((k) => [k, undefined]),
                        ),
                    );
                await browser.pause(500);
            }
        });
    }
});

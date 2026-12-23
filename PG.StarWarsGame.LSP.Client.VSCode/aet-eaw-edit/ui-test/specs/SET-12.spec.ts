// SET-12: with no baseline setting the baseline comes from the newest release, else the default branch. The
// branch seen is recorded in the run's output; before the 0.5.0 baseline release an EaW project refuses the
// default branch's baseline, so the rest skips as SET-04 does. A release is one file for good: once a start
// has fetched it, the next one reads its copy and asks the network for nothing. The default branch can
// change and is fetched on every start.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { browser, expect } from "@wdio/globals";
import { command, copyBugReport, logLine, restartServer, serverReady } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";

const RELEASED = /Baseline release (v5\.\d+\.0) of AlamoEngine-Tools\/eaw-baseline resolved/;
const BRANCH = /No baseline release of AlamoEngine-Tools\/eaw-baseline inside >=5\.0\.0 <6\.0\.0 available; using its default branch/;
const cacheDir = path.join(os.homedir(), ".aetswg", "baselines");
const BASELINE = "aet-pg-swg-lsp-eaw-baseline.aet";

/**
 * The cached copies of a downloaded file. A copy's name is the file's with a key before the extension:
 * the release tag, when the file is a release's, and eight hex digits of its address's hash.
 */
function copies(name: string, tag: string | null): string[] {
    const dot = name.lastIndexOf(".");
    const [stem, extension] = [name.slice(0, dot), name.slice(dot)];
    const hash = /^[0-9a-f]{8}$/;
    // The tag is compared as text, so a release's tag is never read as a pattern.
    const keyed = (key: string): boolean =>
        tag === null ? hash.test(key) : key.startsWith(`${tag}.`) && hash.test(key.slice(tag.length + 1));
    if (!fs.existsSync(cacheDir)) {
        return [];
    }
    return fs
        .readdirSync(cacheDir)
        .filter((f) => f.startsWith(`${stem}.`) && f.endsWith(extension))
        .filter((f) => keyed(f.slice(stem.length + 1, f.length - extension.length)))
        .map((f) => path.join(cacheDir, f));
}

describe("SET-12", () => {
    let tag: string | null = null;
    let before = 0;

    it("resolves the baseline from the newest release or the default branch", async () => {
        await serverReady();
        const seen = await logLine(new RegExp(`${RELEASED.source}|${BRANCH.source}`), "Alamo Engine Tools - Empire at War Edit");
        tag = RELEASED.exec(seen)?.[1] ?? null;
        console.log(`SET-12 baseline lookup: ${tag === null ? "default branch" : "release"} - ${seen.trim()}`);
        // The first start has fetched what it lacked; the restart is the start that finds the copy.
        before = Math.max(0, ...copies(BASELINE, tag).map((f) => fs.statSync(f).mtimeMs));
        await restartServer();
    });

    it("reads a release's copy without a download, and loads the icon pack on a preview", async function () {
        const report = await copyBugReport();
        if (report.includes("- Project: BaselineRefused")) this.skip();
        const [copy] = copies(BASELINE, tag);
        expect(copy).toBeDefined();
        if (tag === null) {
            expect(report).toMatch(/- Baseline: Network, official, built .+, manifest \S+/);
            expect(fs.statSync(copy).mtimeMs).toBeGreaterThanOrEqual(before);
        } else {
            expect(report).toMatch(/- Baseline: Cache, official, built .+, manifest \S+/);
            expect(fs.statSync(copy).mtimeMs).toBe(before);
        }
        expect(report).toContain("- Icon pack: NotLoaded, official");

        await command("aet-eaw-edit.lsp.showEncyclopedia", "Corellian_Corvette");
        await inNewestWebview(async () => {
            await (await browser.$('input[aria-label="Screen"]')).waitForExist({ timeout: 120_000 });
        });
        expect(await copyBugReport()).toMatch(/- Icon pack: (Network|Cache), official/);
        expect(copies(`${BASELINE}.icons`, tag).length).toBe(1);
    });
});

// PRJ-21 (mod-bound), part 3 of 3: the core again reads its own snapshot and parses nothing - the proof that
// the leaf's start in part 2 left the core-alone snapshot as it was - and writes none.
import { expect } from "@wdio/globals";
import { copyBugReport, serverReady } from "../protocol.js";
import { kept_, snapshots, writtenSince } from "./snapshots.js";

describe("PRJ-21 part 3", () => {
    it("starts the core again from its snapshot", async () => {
        await serverReady();
        const report = await copyBugReport("Basic + extended stats");
        expect(report).toMatch(/- Caches: .*index snapshots 1 of 1 layers, \d+ files reused, 0 parsed/);
        const now = snapshots();
        expect(writtenSince(kept_("leaf"), now)).toEqual([]);
        expect(Object.keys(now).length).toBeLessThanOrEqual(8);
    });
});

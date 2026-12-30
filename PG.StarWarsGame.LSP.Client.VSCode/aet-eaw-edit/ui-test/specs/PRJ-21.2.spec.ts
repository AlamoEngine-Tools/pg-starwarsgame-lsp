// PRJ-21 (mod-bound), part 2 of 3: a leaf over the core writes a snapshot of its own context, leaving the
// core-alone one as it was. The core keeps one snapshot file for each context it is indexed in, and the
// leaf's start writes the leaf's own when that is absent or out of date - so one file may be written here,
// and no more. Which file is the core-alone one cannot be told from the folder: part 3 shows it survived.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { keep, kept_, snapshots, writtenSince } from "./snapshots.js";

describe("PRJ-21 part 2", () => {
    it("writes no snapshot of the core but the leaf's own when the leaf starts", async () => {
        await serverReady();
        await browser.pause(5_000);
        const before = kept_("core");
        const now = snapshots();
        const written = writtenSince(before, now);
        console.log("PRJ-21 part 2: written as the leaf started: " + written.length);
        expect(written.length).toBeLessThanOrEqual(1);
        expect(Object.keys(now).length).toBeLessThanOrEqual(8);
        keep("leaf", now);
    });
});

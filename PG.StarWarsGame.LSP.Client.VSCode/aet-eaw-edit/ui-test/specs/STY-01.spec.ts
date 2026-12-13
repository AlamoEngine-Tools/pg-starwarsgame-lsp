// STY-01 (#362): a story script whose StoryModeEvents table holds two keys that differ only in case.
// The shipped library registers both and selects a state by the XML event's exact name
// (Pgstorymode.lua: StoryModeEvents[name]), so they are two states. The Mod Browser lists the
// campaign, and the key no event spells the same way keeps its case-only-match warning.
import { expect } from "@wdio/globals";
import { findingOn, openFile, serverReady } from "../protocol.js";
import { openOutline, railChildren, railExpand, tableReady } from "./modBrowser.js";
import { inNewestWebview } from "./storyGraph.js";

const script = "C:\\temp\\aet-test-STY-dup\\Data\\Scripts\\Story\\Story_Dup.lua";

describe("STY-01", () => {
    before(async () => {
        await serverReady();
    });

    it("lists the campaign", async () => {
        await openOutline("Story");
        await inNewestWebview(async () => {
            await tableReady();
            // No campaign of the project is in a set, so they stand directly beneath the list.
            await railExpand("Campaign", 0);
            expect((await railChildren("Campaign")).map((n) => n.label)).toContain("Dup_Campaign");
        });
    });

    it("warns on the key no event spells the same way", async () => {
        await openFile(script);
        const warning = await findingOn(script, 6, "aetswg-001-0036");
        expect(warning.severity).toBe(1);
        expect(warning.message).toContain("Story_Enter_1_SECTOR_FORCES");
    });
});

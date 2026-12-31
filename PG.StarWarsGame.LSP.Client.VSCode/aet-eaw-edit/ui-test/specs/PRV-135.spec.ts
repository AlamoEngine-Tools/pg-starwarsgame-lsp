// PRV-135: an effect that belongs to no family is grouped by what it is - an explosion, smoke, fire - and not
// by a word of its file name. The AT-AT's 23 effects stood under "P atat", "P electricalstatic",
// "P electricalstatic3", "P explosion" and "P smoke", with two of them in no group for being the only one of
// their name. They are five kinds, and every one of the 23 is in one.
import { expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { effectGroups, modelShown, openUnit } from "./unitPreview.js";

describe("PRV-135", () => {
    before(async () => {
        await serverReady();
    });

    it("groups the AT-AT's effects by their kind", async () => {
        await openUnit("AT_AT_Walker");
        const groups = await inNewestWebview(async () => {
            await modelShown();
            return effectGroups();
        });
        await closeAll();

        console.log("PRV-135: " + JSON.stringify(groups));
        // A group's count reads "x8", or "2 of 8" while some of it plays: the last number is how many it has.
        const read = groups.map((group) => ({ label: group.label, has: Number(/(\d+)$/.exec(group.count)?.[1]) }));
        expect(read).toEqual([
            { label: "Death", has: 3 },
            { label: "Explosions", has: 4 },
            { label: "Fire", has: 1 },
            { label: "Electrical damage", has: 7 },
            { label: "Smoke", has: 8 },
        ]);
    });
});

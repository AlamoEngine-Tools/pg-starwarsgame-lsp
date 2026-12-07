// PRJ-08: the navigators list one group per project. (The localisation tab title is checked with the
// localisation editor.)
import { expect } from "@wdio/globals";
import { EAW, FOC, projectsReady, viewTopLevel } from "../protocol.js";

describe("PRJ-08", () => {
    it("groups each navigator by project", async () => {
        await projectsReady(2);
        for (const view of ["Campaign Editor", "Localisation Editor", "Mod Browser"]) {
            const items = await viewTopLevel(view);
            expect(items.filter((i) => i === EAW || i === FOC)).toEqual([EAW, FOC]);
        }
    });
});

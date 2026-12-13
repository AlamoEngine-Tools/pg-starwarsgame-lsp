// PRJ-08: the Mod Browser's view lists one group per project.
import { expect } from "@wdio/globals";
import { EAW, FOC, projectsReady, viewTopLevel } from "../protocol.js";

describe("PRJ-08", () => {
    it("groups the outlines by project", async () => {
        await projectsReady(2);
        const items = await viewTopLevel("Mod Browser");
        expect(items.filter((i) => i === EAW || i === FOC)).toEqual([EAW, FOC]);
    });
});

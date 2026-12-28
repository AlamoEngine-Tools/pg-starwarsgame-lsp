// PRV-129: the Mod Browser's tab names its project, with one project in the window too. The tab read "Mod Browser"
// until a second project ran, so nothing on it said which mod it shows.
import { expect } from "@wdio/globals";
import { serverReady, tabLabels } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { openOutline, tableReady } from "./modBrowser.js";

describe("PRV-129", () => {
    before(async () => {
        await serverReady();
    });

    it("titles the tab with the project's name while one project runs", async () => {
        await openOutline("Game Data");
        await inNewestWebview(async () => {
            await tableReady();
        });
        const tabs = (await tabLabels()).filter((label) => label.startsWith("Mod Browser"));

        console.log("PRV-129: " + JSON.stringify(tabs));
        expect(tabs).toEqual(["Mod Browser - Empire at War - Vanilla"]);
    });
});

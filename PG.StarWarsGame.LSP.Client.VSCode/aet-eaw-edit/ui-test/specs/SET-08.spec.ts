// SET-08: Story Simulator restarts the server, and a new story graph has Simulation or its reason.
import { browser, expect } from "@wdio/globals";
import { logLine, serverReady, serverStarts, setSettings } from "../protocol.js";
import { closeAll, SIMULATION_OFF, storyModes } from "./storyGraph.js";

async function toggleRestarts(value: boolean): Promise<void> {
    const starts = serverStarts();
    await setSettings({ "aet-eaw-edit.experimental.storySimulator": value });
    await logLine(/Experimental features or executables changed - restarting LSP server\./);
    await browser.waitUntil(async () => serverStarts() > starts, { timeout: 60_000, timeoutMsg: "No restart" });
    await serverReady();
}

describe("SET-08", () => {
    before(async () => {
        await serverReady();
    });

    it("restarts the server when Story Simulator is ticked, and a new graph offers Simulation", async () => {
        await toggleRestarts(true);
        expect(await storyModes("Full_Story_Campaign_Empire", "Empire")).toEqual(["View", "Edit", "Simulation"]);
        await closeAll();
    });

    it("restarts again when it is unticked, and a new graph disables Simulation with its reason", async () => {
        await toggleRestarts(false);
        expect(await storyModes("Full_Story_Campaign_Empire", "Empire")).toEqual(["View", "Edit", SIMULATION_OFF]);
    });
});

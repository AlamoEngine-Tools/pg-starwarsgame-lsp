// STY-24: the story graph can be edited without any story setting, and its dial always shows its three
// modes. With the simulator's setting off, Simulation is disabled and says so, and the dial's centre
// steps past it; an open graph follows the setting, both ways. Before, Edit waited for a setting of its
// own and a mode whose setting was off was missing from the dial.
import { browser, expect } from "@wdio/globals";
import { serverReady, serverStarts, setSettings } from "../protocol.js";
import { graphLoaded, inNewestWebview, openStoryGraph, SIMULATION_OFF } from "./storyGraph.js";

const CAMPAIGN = "Full_Story_Campaign_Empire";

interface Position {
    title: string;
    disabled: boolean;
    active: boolean;
}

/** The dial's positions in their order. Run inside the panel. */
async function dial(): Promise<Position[]> {
    return browser.execute(() =>
        Array.from(document.querySelectorAll<HTMLButtonElement>("button.rotary-pos")).map((b) => ({
            title: b.getAttribute("title") ?? "",
            disabled: b.disabled,
            active: b.classList.contains("active"),
        })),
    );
}

/** The title of the mode the dial stands on. Run inside the panel. */
async function active(): Promise<string> {
    return (await dial()).find((p) => p.active)?.title ?? "";
}

async function press(selector: string): Promise<void> {
    const button = await browser.$(selector);
    await button.waitForClickable({ timeout: 30_000 });
    await button.click();
}

/** Waits until the dial stands on this mode. Run inside the panel. */
async function standsOn(mode: string): Promise<void> {
    await browser.waitUntil(async () => (await active()) === mode, {
        timeout: 30_000,
        timeoutMsg: `The dial did not reach ${mode}`,
    });
}

async function simulator(on: boolean): Promise<void> {
    const starts = serverStarts();
    await setSettings({ "aet-eaw-edit.experimental.storySimulator": on });
    await browser.waitUntil(async () => serverStarts() > starts, { timeout: 60_000, timeoutMsg: "No restart" });
    await serverReady();
}

describe("STY-24", () => {
    before(async () => {
        await serverReady();
        await openStoryGraph(CAMPAIGN, "Empire");
        await inNewestWebview(async () => {
            await (await browser.$("button.rotary-pos")).waitForExist({ timeout: 90_000 });
            await graphLoaded();
        });
    });

    it("shows all three modes, Simulation disabled with its reason", async () => {
        expect(await inNewestWebview(dial)).toEqual([
            { title: "View", disabled: false, active: true },
            { title: "Edit", disabled: false, active: false },
            { title: SIMULATION_OFF, disabled: true, active: false },
        ]);
    });

    it("opens Edit, with its Save button and nothing staged", async () => {
        const save = await inNewestWebview(async () => {
            await press('button.rotary-pos[title="Edit"]');
            const button = await browser.$('[title^="Save - "]');
            await button.waitForExist({ timeout: 15_000 });
            return { title: await button.getAttribute("title"), enabled: await button.isEnabled() };
        });
        expect(save).toEqual({ title: "Save - nothing is staged", enabled: false });
    });

    it("steps from Edit to View at the dial's centre", async () => {
        await inNewestWebview(async () => {
            expect(await active()).toBe("Edit");
            await press("button.rotary-center");
            await standsOn("View");
        });
    });

    it("opens Simulation in the open graph once the simulator's setting is on", async () => {
        await simulator(true);
        const reached = await inNewestWebview(async () => {
            await press('button.rotary-pos[title="Simulation"]');
            await standsOn("Simulation");
            return dial();
        });
        expect(reached).toEqual([
            { title: "View", disabled: false, active: false },
            { title: "Edit", disabled: false, active: false },
            { title: "Simulation", disabled: false, active: true },
        ]);
    });

    it("goes back to View and disables Simulation when the setting is off again", async () => {
        await simulator(false);
        const left = await inNewestWebview(async () => {
            await standsOn("View");
            return dial();
        });
        expect(left).toEqual([
            { title: "View", disabled: false, active: true },
            { title: "Edit", disabled: false, active: false },
            { title: SIMULATION_OFF, disabled: true, active: false },
        ]);
    });
});

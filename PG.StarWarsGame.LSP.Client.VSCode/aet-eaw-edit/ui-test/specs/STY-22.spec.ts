// STY-22: the simulator's speed, auto-resume and lenses are the person's and live in the user state
// document (#505). What an earlier version left in the webview's own storage is carried over once, a
// broken value as its default, and its keys are removed; a change made afterwards comes back when the
// graph opens again. Before, the three sat in the webview's storage, where no document versions them.
import fs from "node:fs";
import path from "node:path";
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, graphLoaded, inNewestWebview, openStoryGraph } from "./storyGraph.js";

const USER_STATE = path.join(process.env.AETSWG_USER_HOME!, ".aetswg", "settings", "user.state.json");

const OLD = {
    "storyGraph.simPace": "{broken",
    "storyGraph.simAutoResume": "false",
    "storyGraph.simLenses": '{"activeOnly":false,"hideFlow":true,"hideLua":false}',
};

interface Simulation {
    pace: string;
    ticksPerSecond: number;
    autoResume: boolean;
    activeOnly: boolean;
    hideFlow: boolean;
    hideLua: boolean;
}

/** What the user state document holds of the simulator, or null. */
function kept(): Simulation | null {
    if (!fs.existsSync(USER_STATE)) return null;
    const entry = JSON.parse(fs.readFileSync(USER_STATE, "utf8")).simulations?.["storyGraph/simulation"];
    if (!entry) return null;
    const { pace, ticksPerSecond, autoResume, activeOnly, hideFlow, hideLua } = entry;
    return { pace, ticksPerSecond, autoResume, activeOnly, hideFlow, hideLua };
}

/** The old keys the webview's storage still holds. Run inside the panel. */
const oldKeys = (): Promise<string[]> =>
    browser.execute((keys: string[]) => keys.filter((key) => localStorage.getItem(key) !== null), Object.keys(OLD));

/** Whether a toggle of the running simulation is pressed. Run inside the panel. */
const pressed = (title: string): Promise<boolean> =>
    browser.execute(
        (name: string) =>
            document.querySelector(`button[title="${name}"][aria-pressed]`)?.getAttribute("aria-pressed") === "true",
        title,
    );

async function open(): Promise<void> {
    await openStoryGraph("SimView_Campaign", "Empire");
    await inNewestWebview(async () => {
        await graphLoaded();
    });
}

/** Runs the story and waits for the lens toggles. Run inside the panel. */
async function simulate(): Promise<void> {
    await (await browser.$('button.rotary-pos[title="Simulation"]')).click();
    await (await browser.$(".lens-corner")).waitForExist({ timeout: 30_000 });
    await browser.pause(300);
}

describe("STY-22", () => {
    before(async () => {
        await serverReady();
        await open();
    });

    it("carries the values an earlier version kept in the webview over once, a broken one as its default", async () => {
        await inNewestWebview(async () => {
            await browser.execute((old: Record<string, string>) => {
                for (const [key, value] of Object.entries(old)) localStorage.setItem(key, value);
            }, OLD);
            expect((await oldKeys()).length).toBe(3);
        });
        expect(kept()).toBeNull();
        await closeAll();
        await open();

        await browser.waitUntil(async () => kept() !== null, {
            timeout: 15_000,
            timeoutMsg: "The user state document holds no simulation view",
        });
        expect(kept()).toEqual({
            pace: "custom",
            ticksPerSecond: 1,
            autoResume: false,
            activeOnly: false,
            hideFlow: true,
            hideLua: false,
        });
        await inNewestWebview(async () => {
            expect(await oldKeys()).toEqual([]);
            await simulate();
            expect(await pressed("Active path")).toBe(false);
            expect(await pressed("Flow")).toBe(false);
            expect(await pressed("Script states")).toBe(true);
            expect(await pressed("Resume after an answer")).toBe(false);
        });
    });

    it("keeps a change and shows it when the graph opens again", async () => {
        await inNewestWebview(async () => {
            await (await browser.$('button[title="Flow"]')).click();
            await (await browser.$('button[title="Resume after an answer"]')).click();
        });
        await browser.waitUntil(async () => kept()?.hideFlow === false && kept()?.autoResume === true, {
            timeout: 15_000,
            timeoutMsg: "The user state document did not take the change",
        });
        expect(kept()?.activeOnly).toBe(false);

        await closeAll();
        await open();
        await inNewestWebview(async () => {
            await simulate();
            expect(await pressed("Flow")).toBe(true);
            expect(await pressed("Active path")).toBe(false);
            expect(await pressed("Resume after an answer")).toBe(true);
        });
    });
});

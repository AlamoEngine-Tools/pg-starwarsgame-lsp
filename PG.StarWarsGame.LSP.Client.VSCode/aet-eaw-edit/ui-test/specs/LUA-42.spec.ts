// LUA-42: a script requires a loader, which requires a plugin by a name it puts together. The plugin runs in
// the script's state: what the script requires is not missing there, and a require only the plugin needs is
// not unused.
import { expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { diagnosticsWhen } from "./xmlEditor.js";

const scripts = "C:\\temp\\aet-test-lua42\\Data\\Scripts";
const plugin = `${scripts}\\Library\\aet-plugins\\one\\init.lua`;
const host = `${scripts}\\GameObject\\AetPluginHost.lua`;
const NOT_REQUIRED = "aetswg-006-0019";
const UNUSED = "aetswg-006-0021";
const UNKNOWN_TO_THE_HOST_LINE = 3;
const UNUSED_LINE = 2;

describe("LUA-42", () => {
    before(async () => {
        await serverReady();
    });

    it("reports only the function the plugin's host does not hold", async () => {
        const all = await diagnosticsWhen(
            plugin,
            (found) => found.some((d) => d.code === NOT_REQUIRED && d.line === UNKNOWN_TO_THE_HOST_LINE),
            120_000,
            "The function no script of the state requires was never reported",
        );
        console.log("LUA-42 plugin findings: " + JSON.stringify(all));
        expect(all.filter((d) => d.code === NOT_REQUIRED).map((d) => d.line)).toEqual([UNKNOWN_TO_THE_HOST_LINE]);
    });

    it("reports only the require nothing in the state needs", async () => {
        const all = await diagnosticsWhen(
            host,
            (found) => found.some((d) => d.code === UNUSED && d.line === UNUSED_LINE),
            30_000,
            "The require nothing needs was never reported",
        );
        console.log("LUA-42 host findings: " + JSON.stringify(all));
        expect(all.filter((d) => d.code === UNUSED).map((d) => d.line)).toEqual([UNUSED_LINE]);
    });
});

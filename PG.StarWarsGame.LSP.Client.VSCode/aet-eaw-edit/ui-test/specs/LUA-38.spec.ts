// LUA-38 (#464): what the Lua rules say since each was checked against the game. A `require` finds a script as
// the game does, a file whose table or value is used is no unused one, a file loaded under two spellings is
// named, and moving a local inside its function is offered for a one-line declaration only.
import { expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { diagnosticsWhen, findingLines, quickFixes } from "./xmlEditor.js";

const story = "C:/temp/aet-test-lua38/Data/Scripts/Story/";
const MOVE = "Move local inside function";
const MARK = "Suppress with ---@upvalue-ok";

/** The findings of a script's own lines; what the game does with a whole script's state stands on line 1. */
async function findingsOf(file: string, sign: string): Promise<string[]> {
    const all = await diagnosticsWhen(story + file, (d) => d.some((x) => x.code === sign));
    return findingLines(all.filter((d) => !["aetswg-011-0016", "aetswg-011-0017"].includes(d.code)));
}

/** Our quick fixes at the use of a file-level local. */
async function fixes(line: number, name: string): Promise<string[]> {
    const offered = await quickFixes(story + "AetUpvalue.lua", line, name);
    return offered.map((f) => f.title).filter((title) => [MOVE, MARK].includes(title));
}

describe("LUA-38", () => {
    before(async () => {
        await serverReady();
    });

    it("checks each require as the game loads it", async () => {
        const twice = (line: number, name: string, other: string): string =>
            `${line} aetswg-006-0023 require("${name}") runs 'AetLib.lua' a second time: It is also required as '${other}', and the game loads a file once per spelling.`;
        // AetLib.lua assigns AetLibValue, which line 8 uses, and Custom/AetOutside.lua the value beside it.
        expect(await findingsOf("AetRequire.lua", "aetswg-006-0022")).toEqual([
            twice(1, "AetLib", "AETLIB"),
            twice(2, "AETLIB", "AetLib"),
            "3 aetswg-001-0028 Cannot find module 'AetOutside': No script of that name in the project, its dependencies or the game.",
            '5 aetswg-006-0021 require("AetUnused") is unused: This script uses nothing the file defines.',
            "7 aetswg-006-0022 Global 'AetLibFunction' overrides a symbol from a required file. Add ---@Override to suppress.",
        ]);
    });

    it("offers to move a one-line local only", async () => {
        const lost = (line: number, name: string, by: string): string =>
            `${line} aetswg-011-0005 File-level local '${name}' is an upvalue of '${by}': A saved game does not store it, and after loading, '${by}' holds an invalid reference in its place.`;
        expect(await findingsOf("AetUpvalue.lua", "aetswg-011-0005")).toEqual([
            lost(8, "one_line", "Aet_First"),
            lost(12, "several_lines", "Aet_Second"),
        ]);
        expect((await fixes(8, "one_line")).sort()).toEqual([MOVE, MARK].sort());
        expect(await fixes(12, "several_lines")).toEqual([MARK]);
    });

    it("reports syntax the game's Lua does not read and a loop that assigns its own variable", async () => {
        expect(await findingsOf("AetLoop.lua", "aetswg-016-0007")).toEqual([
            "3 aetswg-016-0007 Should not reassign to iter variable",
            "5 aetswg-012-3011 'break' is the last statement of its block in Lua: Lua 5.0 does not parse a statement after it; 'do break end' leaves a loop early.",
            "7 aetswg-012-3011 Labels are Lua 5.2: The game runs Lua 5.0 and does not load this script.",
        ]);
    });
});

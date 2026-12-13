// XML-35 (#141): a faction's Basic_AI names an AI player, which the server does not read yet. The name
// carries the notice that checking it is not supported, at the level of an information, and no error. A
// unit's Damaged_Smoke_Asset_Name names a model file the game ships, and carries nothing.
import { browser, expect } from "@wdio/globals";
import path from "node:path";
import { repo } from "../paths.js";
import { type Finding, findings, openFile, serverReady } from "../protocol.js";

const xml = path.join(repo, "eaw", "Data", "Xml");
const factions = path.join(xml, "Factions.xml");
const vehicles = path.join(xml, "Groundvehicles.xml");

const INFORMATION = 2;

/** The findings on one 1-based line, once the file has any at all. */
async function onLine(file: string, line: number): Promise<Finding[]> {
    let all: Finding[] = [];
    await browser.waitUntil(async () => (all = await findings(file)).length > 0, {
        timeout: 180_000,
        interval: 2_000,
        timeoutMsg: `No finding arrived for ${path.basename(file)}`,
    });
    return all.filter((f) => f.line === line - 1);
}

describe("XML-35", () => {
    before(async () => {
        await serverReady();
    });

    it("says that a faction's AI player cannot be checked yet", async () => {
        await openFile(factions);
        for (const [line, player] of [
            [31, "BasicRebel"],
            [713, "BasicEmpire"],
        ] as const) {
            const found = await onLine(factions, line);
            expect(found.map((f) => f.message)).toEqual([
                `Cannot verify reference '${player}': Checking AIPlayerType references is not supported yet.`,
            ]);
            expect(found[0].severity).toBe(INFORMATION);
        }
    });

    it("finds the smoke a damaged vehicle names", async () => {
        await openFile(vehicles);
        expect(await onLine(vehicles, 1203)).toEqual([]);
    });
});

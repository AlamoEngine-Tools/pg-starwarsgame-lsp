// PRJ-33 (#459, #504): a project file holding an object of a newer format is refused and left as it is. The file
// itself is of the current format; an object inside it names version 99.
import fs from "node:fs";
import { browser, expect } from "@wdio/globals";
import { findings, notifications } from "../protocol.js";

const folder = "C:/temp/aet-test-PRJ-newer";
const project = `${folder}/newer.pgproj`;
const REFUSED =
    "Could not load mod project 'newer.pgproj': This project file was written by a newer version of EaWEdit. Update the extension to open it.";

describe("PRJ-33", () => {
    it("names the refused file in a notification and does not write it", async () => {
        const before = fs.readFileSync(project, "utf8");
        await browser.waitUntil(async () => (await notifications()).some((n) => n.message === REFUSED), {
            timeout: 120_000,
            interval: 1_000,
            timeoutMsg: "The project file was never refused",
        });
        const refused = (await notifications()).filter((n) => n.message === REFUSED);
        expect(refused).toHaveLength(1);
        expect(refused[0].type).toBe("error");

        // Longer than the server takes to write a project file it has read.
        await browser.pause(5_000);
        expect(fs.readFileSync(project, "utf8")).toBe(before);
        // No saved state beside a file that could not be read.
        expect(fs.readdirSync(folder).sort()).toEqual(["Data", "newer.pgproj"]);
        console.log("PRJ-33 findings: " + JSON.stringify(await findings(project)));
    });
});

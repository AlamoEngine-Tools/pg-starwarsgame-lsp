// PRJ-30: two projects opened through a junction are served under the path the window opened them at.
// The setup makes C:\temp\aet-test-PRJ-link\linked a junction to the folder beside it that holds both
// projects; a file opened through it gets its findings from its own project.
import { expect } from "@wdio/globals";
import { findingOn, openFile, projectsReady } from "../protocol.js";

const file = "C:\\temp\\aet-test-PRJ-link\\linked\\alpha\\Data\\Xml\\AlphaUnits.xml";

describe("PRJ-30", () => {
    before(async () => {
        await projectsReady(2);
    });

    it("diagnoses a file opened through the junction, from its own project", async () => {
        await openFile(file);
        const warning = await findingOn(file, 3, "aetswg-006-0012");
        expect(warning.message.startsWith("<Zzq_Not_A_Tag> is not a known SpaceUnit tag.")).toBe(true);
        expect(warning.source).toBe("aetswg (Alpha)");
    });
});

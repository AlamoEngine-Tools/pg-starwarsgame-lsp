// PRV-115 (#464): the model preview honours the project's suppressions, and an entry that silences nothing is
// named. The fixture's unit has the two placeless hardpoints of PRV-63, whose rule its suppressions.json names
// beside a retired rule. PRV-63 shows the notes without the file.
import { browser, expect } from "@wdio/globals";
import { command, notifications, serverReady } from "../protocol.js";
import { previewNotesWhen } from "./preview.js";
import { inNewestWebview } from "./storyGraph.js";

const DEAD = "suppressions.json has entries without effect - 'aetswg-001-0001' (retired rule).";

describe("PRV-115", () => {
    before(async () => {
        await serverReady();
    });

    it("leaves a suppressed rule out of the preview's problems and keeps the others", async () => {
        await command("aet-eaw-edit.lsp.previewAssembledUnit", "Prv_Quiet_Unit");
        await inNewestWebview(async () => {
            const notes = await previewNotesWhen(
                (all) => all.some((n) => n.id === "aetswg-014-0014"),
                "The unbound Turbo effect was not noted",
            );
            expect(notes.filter((n) => n.id === "aetswg-014-0009")).toEqual([]);
        });
    });

    it("names the entry of a retired rule once", async () => {
        const about = async (): Promise<string[]> =>
            (await notifications()).map((n) => n.message).filter((message) => message.startsWith("suppressions.json"));
        await browser.waitUntil(async () => (await about()).length > 0, {
            timeout: 60_000,
            interval: 1_000,
            timeoutMsg: "The entry without effect was not named",
        });
        const said = await about();
        expect(said).toHaveLength(1);
        expect(said[0]).toContain(DEAD);
    });
});

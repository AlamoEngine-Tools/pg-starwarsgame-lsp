// PRV-92: an Origin pick pinned for the project (#381). The pin row at the foot of the pill's list pins the pick;
// a browser opened afterwards starts every list at the pin, the pill's X goes back to it, and unpinning clears it.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { openOutline, pickInPill, pillClear, pillValue, pinRow, pressPinRow, railClick, rows, tableReady } from "./modBrowser.js";

/** Opens Game Data's Game Objects in a browser of its own and runs `read` in it. */
async function inGameObjects<T>(read: () => Promise<T>): Promise<T> {
    await openOutline("Game Data");
    return inNewestWebview(async () => {
        await tableReady();
        await railClick("Game Objects");
        await tableReady();
        return read();
    });
}

describe("PRV-92", () => {
    before(async () => {
        await serverReady();
        // A pin left by an earlier run is taken back first.
        await inGameObjects(async () => {
            if ((await pinRow("Origin"))?.pressed) {
                await pressPinRow("Origin");
            }
        });
        await closeAll();
    });

    it("pins an Origin pick for the project, starts every list at it, and goes back to it", async () => {
        const origin = await inGameObjects(async () => {
            expect(await pinRow("Origin")).toMatchObject({ label: "Pin the selection", live: false, marked: false });

            const first = (await rows())[0].cells[3];
            await pickInPill("Origin", [first]);
            expect(await pinRow("Origin")).toMatchObject({ label: "Pin the selection", live: true, pressed: false });

            await pressPinRow("Origin");
            expect(await pinRow("Origin")).toMatchObject({ label: "Unpin", live: true, pressed: true, marked: true });
            expect(await pillClear("Origin")).toMatchObject({ title: "Origin - at the pin", live: false });
            return first;
        });
        await closeAll();

        // A browser opened afterwards: the list has no pick of its own and starts at the pin.
        await inGameObjects(async () => {
            expect(await pillValue("Origin")).toBe(origin);
            expect(await pinRow("Origin")).toMatchObject({ label: "Unpin", pressed: true, marked: true });
            expect((await rows()).every((row) => row.cells[3] === origin)).toBe(true);

            // Another pick replaces the pin, or goes back to it by the pill's X.
            await pickInPill("Origin", [origin]);
            expect(await pillValue("Origin")).toBe("All origins");
            expect(await pinRow("Origin")).toMatchObject({ label: "Replace the pin", live: false, pressed: false });
            expect(await pillClear("Origin")).toMatchObject({ title: "Back to the pin - Origin", live: true });
            await (await browser.$(".data-table-foot .search-plate .pill-clear[title='Back to the pin - Origin']")).click();
            await browser.pause(1_500);
            expect(await pillValue("Origin")).toBe(origin);

            // Unpinned, the pill is back at all origins.
            await pressPinRow("Origin");
            expect(await pillValue("Origin")).toBe("All origins");
            expect(await pinRow("Origin")).toMatchObject({ label: "Pin the selection", live: false, marked: false });
            expect(await pillClear("Origin")).toMatchObject({ live: false });
        });
    });
});

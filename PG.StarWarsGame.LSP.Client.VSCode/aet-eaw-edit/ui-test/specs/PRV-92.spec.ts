// PRV-92: an Origin pick pinned for the project (#381). The pin row at the foot of the pill's list pins the pick;
// a browser opened afterwards starts every list at the pin, the pill's X goes back to it, and unpinning clears it.
// The Behaves like pill keeps a pin the same way, and a list without a game object is not narrowed by it.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import {
    kindTags,
    openOutline,
    pickInPill,
    pillClear,
    pillValue,
    pinRow,
    pressPinRow,
    railClick,
    rows,
    searchPlate,
    tableReady,
} from "./modBrowser.js";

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

/**
 * Takes back a pin of either pill. The pins are the project's, kept in the workspace every other spec opens:
 * one left behind starts their lists narrowed.
 */
async function unpinAll(): Promise<void> {
    await inGameObjects(async () => {
        if ((await pinRow("Origin"))?.pressed) {
            await pressPinRow("Origin");
        }
        if ((await pinRow("Behaves like"))?.pressed) {
            await pressPinRow("Behaves like");
        }
    });
    await closeAll();
}

describe("PRV-92", () => {
    before(async () => {
        await serverReady();
        // A pin left by an earlier run is taken back first.
        await unpinAll();
    });

    // And again when a test failed before taking its own back.
    after(async () => {
        await unpinAll();
    });

    it("pins an Origin pick for the project, starts every list at it, and goes back to it", async () => {
        const origin = await inGameObjects(async () => {
            expect(await pinRow("Origin")).toMatchObject({ label: "Pin the selection", live: false, marked: false });

            const first = (await rows())[0].byColumn.Origin;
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
            expect((await rows()).every((row) => row.byColumn.Origin === origin)).toBe(true);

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

    it("pins a Behaves like pick, starts the next browser at it, and leaves a list without a game object whole", async () => {
        const kind = await inGameObjects(async () => {
            const first = (await kindTags()).find((tag) => !tag.disabled)!.label;
            await pickInPill("Behaves like", [first]);
            const picked = (await pillValue("Behaves like"))!;
            await pressPinRow("Behaves like");
            expect(await pinRow("Behaves like")).toMatchObject({ label: "Unpin", pressed: true, marked: true });
            return picked;
        });
        await closeAll();

        // A browser opened afterwards starts its game objects at the pin.
        const narrowed = await inGameObjects(async () => {
            expect(await pillValue("Behaves like")).toBe(kind);
            expect(await pinRow("Behaves like")).toMatchObject({ label: "Unpin", pressed: true, marked: true });
            return (await rows()).length;
        });
        expect(narrowed).toBeGreaterThan(0);
        await closeAll();

        // Textures behave like no kind: the pin leaves them whole, and the pill says why it does nothing.
        await openOutline("Assets");
        await inNewestWebview(async () => {
            await tableReady();
            await railClick("Textures");
            await tableReady();
            expect((await rows()).length).toBeGreaterThan(0);
            // Disabled, the pill's list is named by the reason rather than by "Behaves like - ".
            await searchPlate();
            const pill = await browser.execute(() => {
                const frame = document
                    .querySelector('.data-table-foot .search-plate button.pill-list[aria-label^="Only a game object"]')
                    ?.closest(".pill-select");
                return frame
                    ? {
                          shown: (frame.querySelector(".pill-value")?.textContent ?? "").trim(),
                          disabled: frame.classList.contains("disabled"),
                          marked: frame.querySelector(".pill-pinned") !== null,
                      }
                    : null;
            });
            expect(pill).toEqual({ shown: "All kinds", disabled: true, marked: true });
        });
        await closeAll();

        // Unpinned, the game objects are back at every kind.
        await inGameObjects(async () => {
            await pressPinRow("Behaves like");
            expect(await pillValue("Behaves like")).toBe("All kinds");
            expect(await pinRow("Behaves like")).toMatchObject({ label: "Pin the selection", marked: false });
        });
    });
});

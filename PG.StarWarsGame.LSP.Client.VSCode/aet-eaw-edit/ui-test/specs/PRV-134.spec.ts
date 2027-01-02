// PRV-134: the Effect groups section has a search, the plate every list has. A pattern lists the groups it finds
// an effect of, unfolded to those effects: by an effect's name, by the bone it stands under, or by the group's
// label for all of that group's effects. The header says how many groups are listed, and the reset puts every
// group back folded as it was.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { effectGroups, effectRows, modelShown, openUnit } from "./unitPreview.js";

const SECTION = ".dock-section:has(.effect-tree)";
const PLATE = `${SECTION} .search-plate`;

/** Opens the section's search field and types a pattern into it. Run inside the preview. */
async function search(pattern: string): Promise<void> {
    const field = await browser.$(`${PLATE} .search-plate-field`);
    if (!(await field.isExisting())) {
        await (await browser.$(`${PLATE} .search-plate-toggle`)).click();
    }
    await field.waitForExist({ timeout: 10_000 });
    await field.setValue(pattern);
}

/** What the section lists, with its header's count and whether it says nothing matches. Run inside the preview. */
async function listed() {
    return {
        groups: await effectGroups(),
        effects: await effectRows(),
        count: await browser.execute(
            (section: string) =>
                (document.querySelector(`${section} .title-end .section-count`)?.textContent ?? "").trim(),
            SECTION,
        ),
        nothing: await (await browser.$(`${SECTION} .field-note`)).isExisting(),
    };
}

describe("PRV-134", () => {
    before(async () => {
        await serverReady();
    });

    it("lists the groups and effects a pattern finds, and all of them again after the reset", async () => {
        await openUnit("Tartan_Patrol_Cruiser");
        const read = await inNewestWebview(async () => {
            await modelShown();
            const before = await listed();

            await search("pte_");
            const byName = await listed();

            await search("Turbo");
            const byLabel = await listed();

            await search("no such effect");
            const none = await listed();

            await (await browser.$(`${PLATE} .search-plate-reset`)).click();
            const after = await listed();

            return { before, byName, byLabel, none, after };
        });
        await closeAll();

        console.log("PRV-134: " + JSON.stringify(read));
        const all = read.before.groups.length;
        expect(all).toBeGreaterThan(1);
        expect(read.before.groups.every((group) => !group.open)).toBe(true);
        expect(read.before.count).toBe(String(all));

        // By an effect's name: only the groups that hold one, unfolded to the effects found.
        expect(read.byName.groups.length).toBeGreaterThan(0);
        expect(read.byName.groups.length).toBeLessThan(all);
        expect(read.byName.groups.every((group) => group.open)).toBe(true);
        expect(read.byName.effects.length).toBeGreaterThan(0);
        expect(read.byName.effects.every((effect) => effect.name.toLowerCase().includes("pte_"))).toBe(true);
        expect(read.byName.count).toBe(`${read.byName.groups.length} of ${all}`);

        // By a group's label: that group, with every effect it has.
        expect(read.byLabel.groups.map((group) => group.label)).toEqual(["Turbo engines"]);
        expect(read.byLabel.groups[0].count).toBe(`x${read.byLabel.effects.length}`);

        expect(read.none.groups).toEqual([]);
        expect(read.none.nothing).toBe(true);
        expect(read.none.count).toBe(`0 of ${all}`);

        expect(read.after).toEqual(read.before);
    });
});

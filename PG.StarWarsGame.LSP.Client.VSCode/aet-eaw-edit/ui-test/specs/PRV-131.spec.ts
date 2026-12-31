// PRV-131: the Effect groups section is a tree. A group is a row with a twisty and one eye for all of its
// effects, folded when a model opens. Unfolded, each of its effects is a row below it with the eye of its row
// in the model tree: pressing it switches that one effect, and the group's eye and count say what plays.
// A group's row carries the picture of a group, and while only some of its effects play its eye is one of its
// own: half open, not the dotted eye a row in the tree wears for a state it inherits.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import {
    effectGroups,
    effectRows,
    foldGroup,
    modelShown,
    openUnit,
    pressEffectEye,
    pressGroupEye,
} from "./unitPreview.js";

/** Whether the model tree's row is drawn, by the viewport's own word. Run inside the preview. */
async function drawn(row: string): Promise<boolean> {
    return browser.execute(
        (row: string) =>
            (window as unknown as { aetDebugViewport: any }).aetDebugViewport.rows.treeItems().find((item: any) => item.id === row)
                .visible as boolean,
        row,
    );
}

/** How many rows the reader's word stands on. Run inside the preview. */
async function setByHand(): Promise<number> {
    return browser.execute(
        () => (window as unknown as { aetDebugViewport: any }).aetDebugViewport.rows.rowOverrideEntries().length as number,
    );
}

const group = async (label: string) => (await effectGroups()).find((row) => row.label === label);

/** Whether each group's row carries the picture of a group, in the order drawn. Run inside the preview. */
async function groupPictures(): Promise<boolean[]> {
    return browser.execute(() =>
        [...document.querySelectorAll(".effect-tree .effect-group")].map(
            (row) => row.querySelector(".row-kind.kind-group svg") !== null,
        ),
    );
}

/** The classes of the glyph a group's eye draws, by the group's label. Run inside the preview. */
async function eyeGlyph(label: string): Promise<string> {
    return browser.execute((label: string) => {
        const row = [...document.querySelectorAll(".effect-tree .effect-group")].find(
            (one) => (one.querySelector(".tree-name")?.textContent ?? "").trim() === label,
        );
        return row?.querySelector(".row-eye svg")?.getAttribute("class") ?? "";
    }, label);
}

describe("PRV-131", () => {
    before(async () => {
        await serverReady();
    });

    it("folds each group under one eye, and unfolded lists its effects with the eyes of their tree rows", async () => {
        await openUnit("Tartan_Patrol_Cruiser");
        const read = await inNewestWebview(async () => {
            await modelShown();
            // Folded as the model opens: the groups and their eyes, and no effect of any.
            const folded = { groups: await effectGroups(), effects: await effectRows(), pictures: await groupPictures() };

            await foldGroup("Engines");
            const open = { group: await group("Engines"), effects: await effectRows() };

            // One effect off by its own eye: the group says some play, and the model tree's row is the one switched.
            await pressEffectEye(0);
            const one = {
                group: await group("Engines"),
                effects: await effectRows(),
                drawn: await drawn(open.effects[0].row),
                glyph: await eyeGlyph("Engines"),
            };

            // The group's eye shows the rest, and the row is the model's again.
            await pressGroupEye("Engines");
            const rest = { group: await group("Engines"), effects: await effectRows(), byHand: await setByHand() };

            // The group's eye again: every effect of it off.
            await pressGroupEye("Engines");
            const off = { group: await group("Engines"), effects: await effectRows() };
            await pressGroupEye("Engines");

            // An effect's row is its model tree row a second time: a click selects the effect there.
            await (await browser.$$(".effect-tree .effect-row .tree-name"))[1].click();
            const picked = {
                effects: await effectRows(),
                said: (await (await browser.$(".section-count.as-button")).getText()).trim(),
                inTree: await browser.execute(
                    (row: string) => {
                        const found = document.querySelector(`.bone-tree [data-row="${row}"]`);
                        return found === null ? null : found.classList.contains("selected");
                    },
                    open.effects[1].row,
                ),
            };

            // Two groups open at once, and one folded again takes only its own rows with it.
            await foldGroup("Turbo engines");
            const two = await effectRows();
            await foldGroup("Engines");
            const left = { groups: await effectGroups(), effects: await effectRows() };
            return { folded, open, one, rest, off, picked, two, left };
        });
        await closeAll();

        console.log("PRV-131: " + JSON.stringify(read));
        expect(read.folded.groups).toEqual([
            { label: "Engines", count: "x2", eye: "all", open: false },
            { label: "Turbo engines", count: "x2", eye: "none", open: false },
            { label: "Power to weapons", count: "x2", eye: "none", open: false },
            { label: "Ion stun", count: "x1", eye: "none", open: false },
        ]);
        expect(read.folded.effects).toEqual([]);
        expect(read.folded.pictures).toEqual([true, true, true, true]);

        expect(read.open.group).toEqual({ label: "Engines", count: "x2", eye: "all", open: true });
        expect(read.open.effects.map((effect) => [effect.name, effect.bone, effect.eye])).toEqual([
            ["pe_tartanengine_sml", "engines_small", "shown"],
            ["pe_tartanengine_lrg", "engines_big", "shown"],
        ]);
        // A narrow dock cuts the name and has no room for the bone: the row's tooltip says both.
        expect(read.open.effects[0].title.split("\n").slice(0, 2)).toEqual(["pe_tartanengine_sml", "Bone - engines_small"]);

        expect(read.one.group).toEqual({ label: "Engines", count: "1 of 2", eye: "some", open: true });
        expect(read.one.effects.map((effect) => effect.eye)).toEqual(["hidden", "shown"]);
        expect(read.one.drawn).toBe(false);
        expect(read.one.glyph).toContain("aet-eye-some");

        expect(read.rest.group).toEqual({ label: "Engines", count: "x2", eye: "all", open: true });
        expect(read.rest.effects.map((effect) => effect.eye)).toEqual(["shown", "shown"]);
        expect(read.rest.byHand).toBe(0);

        expect(read.off.group).toEqual({ label: "Engines", count: "x2", eye: "none", open: true });
        expect(read.off.effects.map((effect) => effect.eye)).toEqual(["hidden", "hidden"]);

        expect(read.picked.effects.map((effect) => effect.selected)).toEqual([false, true]);
        expect(read.picked.said).toBe("1 selected");
        // The model tree draws the row unless a bone above it is folded shut: where it is drawn, it is selected.
        expect(read.picked.inTree).not.toBe(false);

        expect(read.two.map((effect) => effect.name)).toEqual([
            "pe_tartanengine_sml",
            "pe_tartanengine_lrg",
            "pte_tartanengine_sml",
            "pte_tartanengine_lrg",
        ]);
        expect(read.left.effects.map((effect) => effect.name)).toEqual(["pte_tartanengine_sml", "pte_tartanengine_lrg"]);
        expect(read.left.groups.map((row) => [row.label, row.open])).toEqual([
            ["Engines", false],
            ["Turbo engines", true],
            ["Power to weapons", false],
            ["Ion stun", false],
        ]);
    });
});

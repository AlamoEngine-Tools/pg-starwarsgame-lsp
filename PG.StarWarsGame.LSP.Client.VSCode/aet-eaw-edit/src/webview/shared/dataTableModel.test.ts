// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    copyTexts,
    keyBelongsToField,
    unsizedWidth,
    virtualSpacers,
} from "./dataTableModel";

/**
 * The columns of a table the reader has not sized. A grid of texts keeps its key column wide enough
 * to read a key in, however many languages stand beside it; a share of the width cut the keys off.
 */
describe("a column's width while the reader has sized none", () => {
    it("is its share of the table's width where no column keeps a width of its own", () => {
        const columns = [{ share: 3 }, {}, {}];

        assert.equal(unsizedWidth(columns[0], columns), "60%");
        assert.equal(unsizedWidth(columns[1], columns), "20%");
    });

    it("is the width the column keeps, and the others take what is left evenly", () => {
        const columns = [{ width: 260 }, { share: 3 }, { share: 3 }];

        assert.equal(unsizedWidth(columns[0], columns), 260);
        assert.equal(unsizedWidth(columns[1], columns), undefined);
        assert.equal(unsizedWidth(columns[2], columns), undefined);
    });
});

/**
 * A table too long to draw whole draws the rows in view, in a real table: the rows stay in the
 * table's own flow, so its columns stay aligned, and two spacers stand in for the rest (#384).
 */
describe("a table that draws only the rows in view", () => {
    it("stands in for the rows above the first drawn and below the last", () => {
        const drawn = [
            { index: 10, start: 260, end: 286 },
            { index: 11, start: 286, end: 312 },
        ];

        assert.deepEqual(virtualSpacers(drawn, 26 * 100), {
            above: 260,
            below: 26 * 100 - 312,
        });
    });

    it("needs no spacer where the drawn rows reach the list's own end", () => {
        const drawn = [
            { index: 0, start: 0, end: 26 },
            { index: 1, start: 26, end: 52 },
        ];

        assert.deepEqual(virtualSpacers(drawn, 52), { above: 0, below: 0 });
    });

    it("keeps the list's whole height while no row is drawn yet", () => {
        assert.deepEqual(virtualSpacers([], 2600), { above: 0, below: 2600 });
    });
});

/**
 * A row of the table takes the arrow keys, Home, End and Enter. A row whose cells are edited in
 * place must leave those keys to the field the caret is in.
 */
describe("a key pressed inside a row", () => {
    it("is the field's own while a field is being typed into", () => {
        assert.equal(keyBelongsToField({ tagName: "INPUT" }), true);
        assert.equal(keyBelongsToField({ tagName: "select" }), true);
        assert.equal(keyBelongsToField({ tagName: "TEXTAREA" }), true);
        assert.equal(
            keyBelongsToField({ tagName: "DIV", isContentEditable: true }),
            true,
        );
    });

    it("is the row's on the row itself and on a button in it", () => {
        assert.equal(keyBelongsToField({ tagName: "TR" }), false);
        assert.equal(keyBelongsToField({ tagName: "BUTTON" }), false);
        assert.equal(keyBelongsToField(null), false);
    });
});

/**
 * What a row's menu copies. A value is copied by a menu entry, never by selecting the text a cell
 * shows, so a column says what its cell is as text; a column that does not is in neither copy.
 */
describe("copyTexts", () => {
    interface Row {
        name: string;
        kinds: string[];
        factions: string[];
    }
    const columns = [
        { key: "name", label: "Name", text: (r: Row) => r.name },
        {
            key: "kinds",
            label: "Behaves like",
            text: (r: Row) => r.kinds.join(", "),
        },
        {
            key: "factions",
            label: "Affiliation",
            text: (r: Row) => r.factions.join(", "),
        },
        { key: "origin", label: "Origin" },
    ];
    const wing: Row = {
        name: "A_Wing_Squadron",
        kinds: ["SquadronUnit"],
        factions: ["Rebel"],
    };
    const planet: Row = {
        name: "Abregado_Rae",
        kinds: ["Planet"],
        factions: [],
    };

    it("copies the cell the menu was opened on, under its column's heading", () => {
        assert.deepEqual(copyTexts(columns, wing, "factions").cell, {
            label: "Affiliation",
            text: "Rebel",
        });
    });

    it("has no cell to copy for an empty cell, a column without a text and no column at all", () => {
        assert.equal(copyTexts(columns, planet, "factions").cell, null);
        assert.equal(copyTexts(columns, wing, "origin").cell, null);
        assert.equal(copyTexts(columns, wing, undefined).cell, null);
        assert.equal(copyTexts(columns, wing, "gone").cell, null);
    });

    it("copies the row as its cells in column order, a tab between two", () => {
        assert.equal(
            copyTexts(columns, wing, undefined).row,
            "A_Wing_Squadron\tSquadronUnit\tRebel",
        );
        // An empty cell keeps its place, so the columns line up row for row.
        assert.equal(
            copyTexts(columns, planet, "name").row,
            "Abregado_Rae\tPlanet\t",
        );
    });
});

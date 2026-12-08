// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { LayoutTile, TileLayout } from "../protocol/modBrowser";
import {
    addSpacer,
    addTileChoices,
    dismissTile,
    dropEmptyRows,
    hideTile,
    moveTile,
    resizeTile,
    setColumns,
    showTile,
    sizeOptions,
} from "./tileArrange";

function tile(
    id: string,
    x: number,
    y: number,
    width: number,
    height: number,
    shown = true,
): LayoutTile {
    return { id, x, y, width, height, shown };
}

/** The unit page's default, cut down: identity and problems across the top, references under them. */
const DEFAULT: TileLayout = {
    columns: 3,
    tiles: [
        tile("identity", 0, 0, 1, 2),
        tile("problems", 1, 0, 1, 2),
        tile("references", 0, 2, 2, 2),
        tile("models", 0, 0, 1, 2, false),
        tile("hardpoints", 0, 0, 1, 2, false),
    ],
};

/** Where each shown tile is, as id@x,y wxh, in the order the layout holds them. */
function placed(layout: TileLayout | null): string[] {
    assert.ok(layout);
    return layout.tiles
        .filter((t) => t.shown)
        .map((t) => `${t.id}@${t.x},${t.y} ${t.width}x${t.height}`);
}

describe("moveTile (#347)", () => {
    it("moves a tile to free cells", () => {
        assert.deepEqual(placed(moveTile(DEFAULT, "problems", 2, 0)), [
            "identity@0,0 1x2",
            "problems@2,0 1x2",
            "references@0,2 2x2",
        ]);
    });

    it("refuses cells another tile holds, and cells off the grid", () => {
        assert.equal(moveTile(DEFAULT, "problems", 0, 1), null);
        assert.equal(moveTile(DEFAULT, "references", 2, 2), null);
        assert.equal(moveTile(DEFAULT, "problems", -1, 0), null);
    });

    it("drops a row the move leaves empty", () => {
        // References moved beside the others leaves rows 2 and 3 empty: they go.
        const moved = moveTile({ ...DEFAULT, columns: 4 }, "references", 2, 0);
        assert.deepEqual(placed(moved), [
            "identity@0,0 1x2",
            "problems@1,0 1x2",
            "references@2,0 2x2",
        ]);
    });
});

describe("resizeTile (#347)", () => {
    it("sizes a tile in whole cells from its corner", () => {
        assert.deepEqual(
            placed(resizeTile(DEFAULT, "problems", 2, 2)).slice(0, 2),
            ["identity@0,0 1x2", "problems@1,0 2x2"],
        );
    });

    it("refuses a size that covers another tile or leaves the grid", () => {
        assert.equal(resizeTile(DEFAULT, "problems", 1, 3), null);
        assert.equal(resizeTile(DEFAULT, "problems", 3, 2), null);
        assert.equal(resizeTile(DEFAULT, "problems", 0, 2), null);
    });
});

describe("sizeOptions (#347)", () => {
    it("marks the current and the default size, and says why a size is disabled", () => {
        const options = sizeOptions(DEFAULT, "problems", DEFAULT);
        const one = (w: number, h: number) =>
            options.find((o) => o.width === w && o.height === h);
        assert.deepEqual(one(1, 2), {
            width: 1,
            height: 2,
            current: true,
            isDefault: true,
            disabledReason: null,
        });
        assert.equal(one(2, 2)?.disabledReason, null);
        assert.equal(one(1, 3)?.disabledReason, "Covers References");
        assert.equal(one(3, 1)?.disabledReason, "Too wide for the grid");
    });
});

describe("hideTile and showTile (#347)", () => {
    it("hides a tile, keeping its entry, and drops the rows it leaves", () => {
        const hidden = hideTile(DEFAULT, "references");
        assert.deepEqual(placed(hidden), [
            "identity@0,0 1x2",
            "problems@1,0 1x2",
        ]);
        assert.equal(
            hidden.tiles.find((t) => t.id === "references")?.shown,
            false,
        );
    });

    it("adds a hidden tile at its size in the first free cells", () => {
        assert.deepEqual(
            placed(showTile(DEFAULT, "models", DEFAULT)).at(-1),
            "models@2,0 1x2",
        );
    });

    it("adds a tile the saved layout lacks with the default's size", () => {
        const saved: TileLayout = {
            columns: 3,
            tiles: [tile("identity", 0, 0, 3, 1)],
        };
        assert.deepEqual(placed(showTile(saved, "references", DEFAULT)), [
            "identity@0,0 3x1",
            "references@0,1 2x2",
        ]);
    });
});

describe("dismissTile (#347)", () => {
    it("takes a new tile in hidden, so it is no longer new", () => {
        const saved: TileLayout = {
            columns: 3,
            tiles: [tile("identity", 0, 0, 1, 2)],
        };
        const dismissed = dismissTile(saved, "hardpoints", DEFAULT);
        assert.deepEqual(
            dismissed.tiles.at(-1),
            tile("hardpoints", 0, 0, 1, 2, false),
        );
    });
});

describe("addSpacer (#347)", () => {
    it("adds a one-cell spacer, each with an id of its own, in the first free cell", () => {
        const one = addSpacer(DEFAULT);
        const two = addSpacer(one);
        assert.deepEqual(placed(two).slice(-2), [
            "spacer:1@2,0 1x1",
            "spacer:2@2,1 1x1",
        ]);
    });
});

describe("setColumns (#347)", () => {
    it("moves nothing when the count is raised", () => {
        assert.deepEqual(placed(setColumns(DEFAULT, 4)), placed(DEFAULT));
        assert.equal(setColumns(DEFAULT, 4).columns, 4);
    });

    it("narrows a tile wider than the new grid and places every tile again in reading order", () => {
        const lowered = setColumns(
            {
                columns: 3,
                tiles: [
                    tile("identity", 0, 0, 1, 2),
                    tile("problems", 1, 0, 1, 2),
                    tile("encyclopedia", 2, 0, 1, 4),
                    tile("references", 0, 2, 2, 3),
                ],
            },
            2,
        );
        assert.deepEqual(placed(lowered), [
            "identity@0,0 1x2",
            "problems@1,0 1x2",
            "encyclopedia@0,2 1x4",
            "references@0,6 2x3",
        ]);
    });

    it("keeps the count between 1 and 12", () => {
        assert.equal(setColumns(DEFAULT, 0).columns, 1);
        assert.equal(setColumns(DEFAULT, 13).columns, 12);
    });

    // The server refuses a layout with any tile off the grid, a hidden one included.
    it("keeps a hidden tile on the narrower grid", () => {
        const lowered = setColumns(
            hideTile(moveTile(DEFAULT, "problems", 2, 0)!, "problems"),
            2,
        );
        const problems = lowered.tiles.find((t) => t.id === "problems")!;
        assert.ok(
            problems.x + problems.width <= 2,
            `problems at column ${problems.x}`,
        );
    });
});

describe("dropEmptyRows (#347)", () => {
    it("closes a row no shown tile covers", () => {
        const gapped: TileLayout = {
            columns: 2,
            tiles: [tile("identity", 0, 0, 1, 1), tile("problems", 0, 3, 1, 1)],
        };
        assert.deepEqual(placed(dropEmptyRows(gapped)), [
            "identity@0,0 1x1",
            "problems@0,1 1x1",
        ]);
    });
});

describe("addTileChoices (#347)", () => {
    it("offers every tile of the page, a shown one disabled, a new one marked, and a spacer always", () => {
        const saved: TileLayout = {
            columns: 3,
            tiles: [
                tile("identity", 0, 0, 1, 2),
                tile("references", 1, 0, 2, 2, false),
            ],
        };
        assert.deepEqual(
            addTileChoices(saved, DEFAULT, [
                "problems",
                "models",
                "hardpoints",
            ]),
            [
                {
                    id: "identity",
                    label: "Header",
                    disabledReason: "Shown",
                    isNew: false,
                },
                {
                    id: "problems",
                    label: "Problems",
                    disabledReason: null,
                    isNew: true,
                },
                {
                    id: "references",
                    label: "References",
                    disabledReason: null,
                    isNew: false,
                },
                {
                    id: "models",
                    label: "Models",
                    disabledReason: null,
                    isNew: true,
                },
                {
                    id: "hardpoints",
                    label: "Hardpoints",
                    disabledReason: null,
                    isNew: true,
                },
                {
                    id: "spacer",
                    label: "Spacer",
                    disabledReason: null,
                    isNew: false,
                },
            ],
        );
    });
});

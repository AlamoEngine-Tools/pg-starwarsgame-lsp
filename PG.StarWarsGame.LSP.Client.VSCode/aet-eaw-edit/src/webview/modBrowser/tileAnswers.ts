// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The answers to a preview page's pending tiles, asked for once per page and tile. A tile is drawn
// again for the same page whenever the arrange grid takes the page over or gives it back, and a
// request of its own each time held the server's other Mod Browser requests up behind it: a layout
// saved meanwhile came back only after the arranging was done.

import type {
    GetSymbolPreviewTileResult,
    PreviewTile,
} from "../../protocol/modBrowser";

/** A page's tile as asked for: its answer, and the answer once it has come. */
export interface TileAnswer {
    answer: Promise<GetSymbolPreviewTileResult | null>;
    /** Set when the answer has come; its value is null where the server did not answer in time. */
    settled?: { value: GetSymbolPreviewTileResult | null };
}

/** Each page, by the tiles the server answered it with, and its tiles asked for, by id. */
const asked = new WeakMap<readonly PreviewTile[], Map<string, TileAnswer>>();

/** The answer a page's tile has had; undefined while it has not come, or was never asked for. */
export function settledTile(
    page: readonly PreviewTile[],
    id: string,
): { value: GetSymbolPreviewTileResult | null } | undefined {
    return asked.get(page)?.get(id)?.settled;
}

/** A page's tile, asked for on its first draw only: a new page of the entry asks again. */
export function askTile(
    page: readonly PreviewTile[],
    id: string,
    load: (id: string) => Promise<GetSymbolPreviewTileResult | null>,
): TileAnswer {
    let tiles = asked.get(page);
    if (!tiles) {
        tiles = new Map();
        asked.set(page, tiles);
    }
    const known = tiles.get(id);
    if (known) {
        return known;
    }
    const entry: TileAnswer = { answer: load(id) };
    void entry.answer.then((value) => {
        entry.settled = { value };
    });
    tiles.set(id, entry);
    return entry;
}

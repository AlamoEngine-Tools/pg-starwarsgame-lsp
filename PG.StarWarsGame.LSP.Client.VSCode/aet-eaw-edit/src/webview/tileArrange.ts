// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The arrange mode's rules (#347): what moving, sizing, hiding and adding a tile, and changing the
// column count, do to a layout. Pure: each takes the layout as it is and gives the one to save, or
// null where the change cannot be made. The server checks every layout it keeps against the same
// rules (TileLayouts.Validate), so a layout built here is never refused there.

import * as l10n from "@vscode/l10n";

import type { LayoutTile, TileLayout } from "../protocol/modBrowser";
import { tileLabel } from "./modBrowserModel";

/** The prefix of a spacer's id; a layout holds any number, each an entry of its own. */
export const SPACER_PREFIX = "spacer:";
/** The column counts a layout may have, as the server allows them. */
export const MIN_COLUMNS = 1;
export const MAX_COLUMNS = 12;
/** The sizes the size menu offers, in cells, beside the tile's own and its default. */
const MENU_WIDTHS = 4;
const MENU_HEIGHTS = 4;

export function isSpacer(id: string): boolean {
    return id.startsWith(SPACER_PREFIX);
}

/** The shown tile other than `except` whose cells `x, y, width, height` would cover; null for none. */
export function coveredTile(
    layout: TileLayout,
    x: number,
    y: number,
    width: number,
    height: number,
    except?: string,
): LayoutTile | null {
    return (
        layout.tiles.find(
            (t) =>
                t.shown &&
                t.id !== except &&
                t.x < x + width &&
                x < t.x + t.width &&
                t.y < y + height &&
                y < t.y + t.height,
        ) ?? null
    );
}

/** Whether `width` by `height` cells at `x, y` stay on the grid's columns. */
function onGrid(
    layout: TileLayout,
    x: number,
    y: number,
    width: number,
    height: number,
): boolean {
    return (
        x >= 0 &&
        y >= 0 &&
        width >= 1 &&
        height >= 1 &&
        x + width <= layout.columns
    );
}

/** The first free cells a tile of this size fits, in reading order: top to bottom, left to right. */
export function firstFree(
    layout: TileLayout,
    width: number,
    height: number,
): { x: number; y: number } {
    const w = Math.min(width, layout.columns);
    for (let y = 0; ; y++) {
        for (let x = 0; x + w <= layout.columns; x++) {
            if (coveredTile(layout, x, y, w, height) === null) {
                return { x, y };
            }
        }
    }
}

function withTile(
    layout: TileLayout,
    id: string,
    change: Partial<LayoutTile>,
): TileLayout {
    return {
        ...layout,
        tiles: layout.tiles.map((t) => (t.id === id ? { ...t, ...change } : t)),
    };
}

/** The layout with every row no shown tile covers taken out, the tiles below moving up. */
export function dropEmptyRows(layout: TileLayout): TileLayout {
    const covered = new Set<number>();
    for (const t of layout.tiles.filter((t) => t.shown)) {
        for (let row = t.y; row < t.y + t.height; row++) {
            covered.add(row);
        }
    }
    const above = (row: number) => [...covered].filter((r) => r < row).length;
    return {
        ...layout,
        tiles: layout.tiles.map((t) => (t.shown ? { ...t, y: above(t.y) } : t)),
    };
}

/** The tile `id` moved to `x, y`; null when the cells are off the grid or another tile holds them. */
export function moveTile(
    layout: TileLayout,
    id: string,
    x: number,
    y: number,
): TileLayout | null {
    const tile = layout.tiles.find((t) => t.id === id);
    if (
        !tile ||
        !onGrid(layout, x, y, tile.width, tile.height) ||
        coveredTile(layout, x, y, tile.width, tile.height, id) !== null
    ) {
        return null;
    }
    return dropEmptyRows(withTile(layout, id, { x, y }));
}

/** The tile `id` sized to `width` by `height` from its corner; null when that leaves the grid or covers a tile. */
export function resizeTile(
    layout: TileLayout,
    id: string,
    width: number,
    height: number,
): TileLayout | null {
    const tile = layout.tiles.find((t) => t.id === id);
    if (
        !tile ||
        !onGrid(layout, tile.x, tile.y, width, height) ||
        coveredTile(layout, tile.x, tile.y, width, height, id) !== null
    ) {
        return null;
    }
    return dropEmptyRows(withTile(layout, id, { width, height }));
}

/** One size the size menu offers. */
export interface SizeOption {
    width: number;
    height: number;
    current: boolean;
    /** The size the page's default gives the tile. */
    isDefault: boolean;
    /** Why the size cannot be taken; null when it can. */
    disabledReason: string | null;
}

/** The sizes the tile `id` may take, each with whether it is its own, its default, and why not where it cannot. */
export function sizeOptions(
    layout: TileLayout,
    id: string,
    defaults: TileLayout,
): SizeOption[] {
    const tile = layout.tiles.find((t) => t.id === id);
    if (!tile) {
        return [];
    }
    const fallback = defaults.tiles.find((t) => t.id === id) ?? tile;
    const sizes: [number, number][] = [];
    for (let height = 1; height <= MENU_HEIGHTS; height++) {
        for (
            let width = 1;
            width <= Math.min(MENU_WIDTHS, layout.columns);
            width++
        ) {
            sizes.push([width, height]);
        }
    }
    for (const extra of [
        [tile.width, tile.height],
        [fallback.width, fallback.height],
    ] as [number, number][]) {
        if (!sizes.some(([w, h]) => w === extra[0] && h === extra[1])) {
            sizes.push(extra);
        }
    }
    return sizes.map(([width, height]) => {
        const covered = coveredTile(layout, tile.x, tile.y, width, height, id);
        return {
            width,
            height,
            current: width === tile.width && height === tile.height,
            isDefault: width === fallback.width && height === fallback.height,
            disabledReason: !onGrid(layout, tile.x, tile.y, width, height)
                ? l10n.t("Too wide for the grid")
                : covered !== null
                  ? l10n.t("Covers {0}", tileLabel(covered.id))
                  : null,
        };
    });
}

/** The tile `id` hidden: its entry stays, its cells are freed. */
export function hideTile(layout: TileLayout, id: string): TileLayout {
    return dropEmptyRows(withTile(layout, id, { shown: false }));
}

/** The size a tile is added at: its own entry's, else the default's, narrowed to the grid. */
function addedSize(
    layout: TileLayout,
    id: string,
    defaults: TileLayout,
): { width: number; height: number } {
    const entry =
        layout.tiles.find((t) => t.id === id) ??
        defaults.tiles.find((t) => t.id === id);
    return {
        width: Math.min(entry?.width ?? 1, layout.columns),
        height: entry?.height ?? 2,
    };
}

/** The tile `id` shown in the first free cells its size fits, added to the layout when it lacks it. */
export function showTile(
    layout: TileLayout,
    id: string,
    defaults: TileLayout,
): TileLayout {
    const size = addedSize(layout, id, defaults);
    const at = firstFree(layout, size.width, size.height);
    const placedTile = { ...size, ...at, shown: true };
    return layout.tiles.some((t) => t.id === id)
        ? withTile(layout, id, placedTile)
        : { ...layout, tiles: [...layout.tiles, { id, ...placedTile }] };
}

/** A tile the page gained, taken in hidden: seen, no longer new, not placed. */
export function dismissTile(
    layout: TileLayout,
    id: string,
    defaults: TileLayout,
): TileLayout {
    if (layout.tiles.some((t) => t.id === id)) {
        return layout;
    }
    const entry = defaults.tiles.find((t) => t.id === id);
    return {
        ...layout,
        tiles: [
            ...layout.tiles,
            {
                id,
                x: 0,
                y: 0,
                width: entry?.width ?? 1,
                height: entry?.height ?? 2,
                shown: false,
            },
        ],
    };
}

/** A one-cell spacer in the first free cell, with an id no other spacer has. */
export function addSpacer(layout: TileLayout): TileLayout {
    const taken = layout.tiles
        .filter((t) => isSpacer(t.id))
        .map((t) => Number(t.id.slice(SPACER_PREFIX.length)))
        .filter((n) => Number.isFinite(n));
    const id = `${SPACER_PREFIX}${Math.max(0, ...taken) + 1}`;
    return {
        ...layout,
        tiles: [
            ...layout.tiles,
            {
                id,
                ...firstFree(layout, 1, 1),
                width: 1,
                height: 1,
                shown: true,
            },
        ],
    };
}

/**
 * The layout on `count` columns, kept between 1 and 12. Raising it moves nothing; lowering it narrows
 * a tile wider than the grid and places every shown tile again in reading order, each in the first
 * cells free for it.
 */
export function setColumns(layout: TileLayout, count: number): TileLayout {
    const columns = Math.min(MAX_COLUMNS, Math.max(MIN_COLUMNS, count));
    if (columns >= layout.columns) {
        return { ...layout, columns };
    }
    const order = layout.tiles
        .filter((t) => t.shown)
        .sort((a, b) => a.y - b.y || a.x - b.x)
        .map((t) => t.id);
    // Every tile on the narrower grid, a hidden one too: the server refuses a layout with any tile
    // off it. The shown ones are then placed again.
    let next: TileLayout = {
        columns,
        tiles: layout.tiles.map((t) => {
            const width = Math.min(t.width, columns);
            return {
                ...t,
                width,
                x: Math.min(t.x, columns - width),
                shown: false,
            };
        }),
    };
    for (const id of order) {
        const t = next.tiles.find((e) => e.id === id)!;
        next = withTile(next, id, {
            ...firstFree(next, t.width, t.height),
            shown: true,
        });
    }
    return dropEmptyRows(next);
}

/** One row of Add tile. */
export interface AddTileChoice {
    /** The tile's id, or `spacer` for a new spacer. */
    id: string;
    label: string;
    /** Why it cannot be added - Shown; null when it can. */
    disabledReason: string | null;
    /** A tile the page gained since its layout was saved. */
    isNew: boolean;
}

/** Every tile of the page's catalogue in its order, a shown one disabled, a new one marked, then a spacer. */
export function addTileChoices(
    layout: TileLayout,
    defaults: TileLayout,
    newTiles: readonly string[],
): AddTileChoice[] {
    return [
        ...defaults.tiles
            .filter((t) => !isSpacer(t.id))
            .map((t) => ({
                id: t.id,
                label: tileLabel(t.id),
                disabledReason: layout.tiles.some(
                    (e) => e.id === t.id && e.shown,
                )
                    ? l10n.t("Shown")
                    : null,
                isNew: newTiles.includes(t.id),
            })),
        {
            id: "spacer",
            label: l10n.t("Spacer"),
            disabledReason: null,
            isNew: false,
        },
    ];
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The arrange mode of a preview page (#347), the picked option A of the tile mockups: one page action
// turns the page into its own editor until Done. Every tile shows a grip to move it, a size menu and
// a corner to size it in whole cells, and an eye to hide it; a spacer has a remove instead of an eye.
// The side panel beside the grid holds the column count, Add tile, Reset to default and Done. Every
// change is the whole layout, saved at once; the rules are tileArrange's.

import * as l10n from "@vscode/l10n";
import { ReactNode, useRef, useState } from "react";

import type {
    LayoutTile,
    PreviewTile,
    TileLayout,
} from "../protocol/modBrowser";
import {
    PREVIEW_CELL,
    pageDefinitionLabel,
    tileLabel,
    withoutTile,
} from "./modBrowserModel";
import { Button, IconButton } from "./shared/Button";
import { Icon } from "./shared/Icon";
import { Panel, PanelChrome, PanelChromeParts } from "./shared/Panel";
import { menuAction, RowMenuFrame } from "./shared/RowMenu";
import {
    addSpacer,
    addTileChoices,
    dismissTile,
    dropEmptyRows,
    hideTile,
    isSpacer,
    MAX_COLUMNS,
    MIN_COLUMNS,
    moveTile,
    resizeTile,
    setColumns,
    showTile,
    sizeOptions,
} from "./tileArrange";

/** The arrange mode's state and actions, while it is on. */
export interface Arranging {
    /** The layout being arranged: the saved copy, or the page's default. */
    layout: TileLayout;
    defaults: TileLayout;
    newTiles: readonly string[];
    /** Whether a saved copy exists, which Reset to default deletes. */
    saved: boolean;
    /** The page definition, as the server names it. */
    page: string;
    /** Saves the whole layout. */
    onChange: (layout: TileLayout) => void;
    onReset: () => void;
    onDone: () => void;
}

/** The cells a move or a resize would take while it is dragged, and whether they can be taken. */
interface Ghost {
    x: number;
    y: number;
    width: number;
    height: number;
    ok: boolean;
}

/** A drag in progress: which tile, by which handle, and where in the tile it was taken. */
interface Drag {
    tile: LayoutTile;
    handle: "move" | "size";
    grabX: number;
    grabY: number;
}

const KEY_STEPS: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
};

/** The rows a layout's shown tiles take. */
function rowsTaken(layout: TileLayout): number {
    return Math.max(
        0,
        ...layout.tiles.filter((t) => t.shown).map((t) => t.y + t.height),
    );
}

/**
 * The page's grid while it is arranged: a guide in every cell, one row more than the tiles take so a
 * tile can go below them, every shown tile with its arrange controls, and the cells a drag would
 * take. A tile's content comes from the preview by its id; one just added draws empty until it has.
 */
export function ArrangeGrid({
    arranging,
    tiles,
    renderTile,
}: {
    arranging: Arranging;
    tiles: readonly PreviewTile[];
    /** Draws a tile of the preview at the place given. */
    renderTile: (tile: PreviewTile, place: React.CSSProperties) => ReactNode;
}): React.JSX.Element {
    const { layout, defaults, onChange } = arranging;
    const grid = useRef<HTMLDivElement>(null);
    const drag = useRef<Drag | null>(null);
    const [ghost, setGhost] = useState<Ghost | null>(null);
    const [menu, setMenu] = useState<{
        id: string;
        x: number;
        y: number;
    } | null>(null);
    const rows = rowsTaken(layout) + 1;

    /** The cell under the pointer, from the grid's own measure. */
    const cellAt = (e: React.PointerEvent): { col: number; row: number } => {
        const box = grid.current!.getBoundingClientRect();
        const colWidth =
            (box.width - (layout.columns - 1) * PREVIEW_CELL.gap) /
            layout.columns;
        return {
            col: Math.floor(
                (e.clientX - box.left) / (colWidth + PREVIEW_CELL.gap),
            ),
            row: Math.floor(
                (e.clientY - box.top) /
                    (PREVIEW_CELL.height + PREVIEW_CELL.gap),
            ),
        };
    };

    /** The layout the drag would make, and the cells it would take. */
    const dragged = (
        e: React.PointerEvent,
    ): { next: TileLayout | null; at: Ghost } | null => {
        const d = drag.current;
        if (!d) {
            return null;
        }
        const { col, row } = cellAt(e);
        if (d.handle === "move") {
            const x = col - d.grabX;
            const y = Math.max(0, row - d.grabY);
            const next = moveTile(layout, d.tile.id, x, y);
            return {
                next,
                at: {
                    x,
                    y,
                    width: d.tile.width,
                    height: d.tile.height,
                    ok: next !== null,
                },
            };
        }
        const width = Math.max(1, col - d.tile.x + 1);
        const height = Math.max(1, row - d.tile.y + 1);
        const next = resizeTile(layout, d.tile.id, width, height);
        return {
            next,
            at: { x: d.tile.x, y: d.tile.y, width, height, ok: next !== null },
        };
    };

    const handlers = (tile: LayoutTile, handle: Drag["handle"]) => ({
        onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            const { col, row } = cellAt(e);
            drag.current = {
                tile,
                handle,
                grabX: col - tile.x,
                grabY: row - tile.y,
            };
        },
        onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
            const step = dragged(e);
            if (step) {
                setGhost(step.at);
            }
        },
        onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
            const step = dragged(e);
            drag.current = null;
            setGhost(null);
            if (step?.next) {
                onChange(step.next);
            }
        },
    });

    const chrome = (tile: LayoutTile): PanelChromeParts => {
        const name = isSpacer(tile.id) ? l10n.t("Spacer") : tileLabel(tile.id);
        const removed =
            !isSpacer(tile.id) && !defaults.tiles.some((t) => t.id === tile.id);
        return {
            start: (
                <button
                    type="button"
                    className="arrange-grip"
                    title={l10n.t("Move - {0}", name)}
                    aria-label={l10n.t("Move - {0}", name)}
                    {...handlers(tile, "move")}
                    // The arrows move the tile a cell at a time where the cells are free.
                    onKeyDown={(e) => {
                        const step = KEY_STEPS[e.key];
                        if (!step) {
                            return;
                        }
                        e.preventDefault();
                        const next = moveTile(
                            layout,
                            tile.id,
                            tile.x + step[0],
                            tile.y + step[1],
                        );
                        if (next) {
                            onChange(next);
                        }
                    }}
                >
                    <Icon name="tileGrip" size={14} />
                </button>
            ),
            end: removed ? undefined : isSpacer(tile.id) ? (
                <IconButton
                    icon="close"
                    title={l10n.t("Remove spacer")}
                    onClick={() =>
                        onChange(dropEmptyRows(withoutTile(layout, tile.id)))
                    }
                />
            ) : (
                <>
                    <IconButton
                        icon="tileSize"
                        title={l10n.t("Size - {0}", name)}
                        expanded={menu?.id === tile.id}
                        onClick={(e) => {
                            const box = e.currentTarget.getBoundingClientRect();
                            setMenu({
                                id: tile.id,
                                x: box.left,
                                y: box.bottom,
                            });
                        }}
                    />
                    <IconButton
                        icon="visible"
                        title={l10n.t("Hide tile - {0}", name)}
                        onClick={() => onChange(hideTile(layout, tile.id))}
                    />
                </>
            ),
            // Sized from its corner, in whole cells; the size menu is the way without a pointer.
            overlay: removed ? undefined : (
                <span
                    className="arrange-corner"
                    aria-hidden="true"
                    {...handlers(tile, "size")}
                >
                    <Icon name="tileSize" size={12} />
                </span>
            ),
        };
    };

    const place = (t: {
        x: number;
        y: number;
        width: number;
        height: number;
    }): React.CSSProperties => ({
        gridColumn: `${t.x + 1} / span ${t.width}`,
        gridRow: `${t.y + 1} / span ${t.height}`,
    });

    const guides: ReactNode[] = [];
    for (let row = 0; row < rows; row++) {
        for (let col = 0; col < layout.columns; col++) {
            guides.push(
                <div
                    key={`guide-${col}-${row}`}
                    className="arrange-guide"
                    aria-hidden="true"
                    style={place({ x: col, y: row, width: 1, height: 1 })}
                />,
            );
        }
    }

    return (
        <div
            ref={grid}
            className="layout-grid arranging"
            style={{
                gridTemplateColumns: `repeat(${layout.columns}, minmax(${PREVIEW_CELL.width}px, 1fr))`,
                gridTemplateRows: `repeat(${rows}, ${PREVIEW_CELL.height}px)`,
                gap: `${PREVIEW_CELL.gap}px`,
            }}
        >
            {guides}
            {layout.tiles
                .filter((t) => t.shown)
                .map((t) => {
                    const content = tiles.find((p) => p.id === t.id);
                    return (
                        <PanelChrome.Provider key={t.id} value={chrome(t)}>
                            {isSpacer(t.id) ? (
                                <Panel
                                    title={l10n.t("Spacer")}
                                    className="spacer"
                                    style={place(t)}
                                >
                                    <div className="tile-face">
                                        {l10n.t("Empty space")}
                                    </div>
                                </Panel>
                            ) : content ? (
                                renderTile(
                                    {
                                        ...content,
                                        x: t.x,
                                        y: t.y,
                                        width: t.width,
                                        height: t.height,
                                    },
                                    place(t),
                                )
                            ) : (
                                <Panel title={tileLabel(t.id)} style={place(t)}>
                                    {null}
                                </Panel>
                            )}
                        </PanelChrome.Provider>
                    );
                })}
            {ghost && (
                <div
                    className={`arrange-ghost${ghost.ok ? "" : " refused"}`}
                    aria-hidden="true"
                    style={place(ghost)}
                />
            )}
            {menu && (
                <RowMenuFrame
                    x={menu.x}
                    y={menu.y}
                    anchorKey=""
                    focusFirst
                    onClose={() => setMenu(null)}
                >
                    {sizeOptions(layout, menu.id, defaults).map((o) => (
                        <button
                            key={`${o.width}x${o.height}`}
                            type="button"
                            role="menuitem"
                            aria-current={o.current || undefined}
                            disabled={o.disabledReason !== null}
                            onClick={menuAction(
                                () => {
                                    const next = resizeTile(
                                        layout,
                                        menu.id,
                                        o.width,
                                        o.height,
                                    );
                                    if (next) {
                                        onChange(next);
                                    }
                                },
                                () => setMenu(null),
                            )}
                        >
                            <span className="size-check">
                                {o.current && <Icon name="check" size={14} />}
                            </span>
                            {l10n.t("{0} x {1}", o.width, o.height)}
                            <span className="keys">
                                {o.disabledReason ??
                                    (o.isDefault ? l10n.t("Default") : "")}
                            </span>
                        </button>
                    ))}
                </RowMenuFrame>
            )}
        </div>
    );
}

/**
 * The arrange mode's side panel, where the actions stand otherwise: which page it arranges, the
 * column count, every tile of the page to add, and the two ways out.
 */
export function ArrangePanel({
    arranging,
}: {
    arranging: Arranging;
}): React.JSX.Element {
    const {
        layout,
        defaults,
        newTiles,
        saved,
        page,
        onChange,
        onReset,
        onDone,
    } = arranging;
    return (
        <aside className="arrange-panel" aria-label={l10n.t("Arrange tiles")}>
            <div className="arrange-head">
                <strong>{pageDefinitionLabel(page)}</strong>
                <span className="arrange-note">
                    {l10n.t(
                        "Kept for every entry of the page, in every project",
                    )}
                </span>
            </div>
            <div className="dock-section-title">
                <span className="dock-section-name">{l10n.t("Columns")}</span>
            </div>
            <div className="arrange-columns">
                <IconButton
                    icon="fewer"
                    title={l10n.t("Fewer columns")}
                    disabled={layout.columns <= MIN_COLUMNS}
                    disabledReason={l10n.t(
                        "Fewer columns - One column at least",
                    )}
                    onClick={() =>
                        onChange(setColumns(layout, layout.columns - 1))
                    }
                />
                <span className="arrange-count">{layout.columns}</span>
                <IconButton
                    icon="add"
                    title={l10n.t("More columns")}
                    disabled={layout.columns >= MAX_COLUMNS}
                    disabledReason={l10n.t(
                        "More columns - Twelve columns at most",
                    )}
                    onClick={() =>
                        onChange(setColumns(layout, layout.columns + 1))
                    }
                />
                {layout.columns === defaults.columns && (
                    <span className="arrange-note">{l10n.t("Default")}</span>
                )}
            </div>
            <div className="dock-section-title">
                <span className="dock-section-name">{l10n.t("Add tile")}</span>
            </div>
            <ul className="arrange-add">
                {addTileChoices(layout, defaults, newTiles).map((c) => (
                    <li key={c.id}>
                        <button
                            type="button"
                            className="arrange-add-row"
                            disabled={c.disabledReason !== null}
                            title={
                                c.disabledReason === null
                                    ? undefined
                                    : `${c.label} - ${c.disabledReason}`
                            }
                            onClick={() =>
                                onChange(
                                    c.id === "spacer"
                                        ? addSpacer(layout)
                                        : showTile(layout, c.id, defaults),
                                )
                            }
                        >
                            <Icon name="add" size={14} />
                            <span className="arrange-add-name">{c.label}</span>
                            {c.disabledReason !== null && (
                                <span className="arrange-note">
                                    {c.disabledReason}
                                </span>
                            )}
                            {c.isNew && (
                                <span className="arrange-badge">
                                    {l10n.t("New")}
                                </span>
                            )}
                        </button>
                        {c.isNew && (
                            <IconButton
                                icon="close"
                                title={l10n.t("Dismiss - {0}", c.label)}
                                onClick={() =>
                                    onChange(
                                        dismissTile(layout, c.id, defaults),
                                    )
                                }
                            />
                        )}
                    </li>
                ))}
            </ul>
            <div className="arrange-foot">
                <Button
                    disabled={!saved}
                    disabledReason={l10n.t("Reset to default - Default layout")}
                    onClick={onReset}
                >
                    <Icon name="reset" size={14} />
                    {l10n.t("Reset to default")}
                    {!saved && (
                        <span className="arrange-note">
                            {l10n.t("Default layout")}
                        </span>
                    )}
                </Button>
                <Button className="primary" onClick={onDone}>
                    <Icon name="check" size={14} />
                    {l10n.t("Done")}
                </Button>
            </div>
        </aside>
    );
}

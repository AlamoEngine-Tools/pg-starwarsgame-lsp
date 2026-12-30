// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Every table of rows, read as the editor's own Keyboard Shortcuts table. Its look is .data-table in
// dockChromeCss; the keys follow rovingFocus, a header click cycles tableSort. What a row IS, and
// what it can do, is the owner's: the table draws, selects and moves focus.

import * as l10n from "@vscode/l10n";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ReactNode, useEffect, useRef, useState } from "react";

import {
    type CopyTexts,
    copyTexts,
    keyBelongsToField,
    unsizedWidth,
    virtualSpacers,
} from "./dataTableModel";
import { Icon } from "./Icon";
import { rowStep } from "./rovingFocus";
import type { ColumnLayout } from "./tableColumns";
import { nextSort, SortState } from "./tableSort";
import { matching, useMenuDismiss } from "./useMenuDismiss";

export interface DataColumn<R> {
    key: string;
    label: string;
    cell: (row: R) => ReactNode;
    /** A quieter column - what a row is, beside the name that says which. */
    dim?: boolean;
    /**
     * The cell's value as text: what the row's menu writes when it copies the cell, and the cell's
     * part of a copied row. A column without it is in neither.
     */
    text?: (row: R) => string;
    /**
     * Whether a drag over this column's cells selects their characters, as on a page of text. Asked
     * as the table is drawn. No where a definition has none: a cell is a thing to select, and its
     * characters are to be had only where the table's owner says its reader needs them.
     */
    charactersSelectable?: () => boolean;
    /** The column's part of the table's width while the reader has sized none; 1 when not given. */
    share?: number;
    /**
     * A width in pixels the column keeps while the reader has sized none, whatever the table's own
     * width: the other columns take what it leaves.
     */
    width?: number;
    /**
     * The narrowest the column is drawn while the reader has sized none, in pixels. A table whose
     * columns would be narrower scrolls sideways instead of squeezing them.
     */
    minWidth?: number;
}

export type RowSeverity = "error" | "warning" | "info";

/** How finely the ticks beside the scrollbar place the rows: each tick stands for a share of them. */
const RULER_STEPS = 200;

const RULER_RANK: Record<RowSeverity, number> = {
    error: 3,
    warning: 2,
    info: 1,
};

/**
 * One tick per share of the rows that holds a finding, at that share's place along the scrollbar,
 * in its worst finding's level: where the code editor's overview ruler marks its problems. A file
 * of 19,000 rows shows where its findings are without scrolling through it.
 */
export function rulerTicks<R>(
    rows: readonly R[],
    severity: (row: R) => RowSeverity | undefined,
): { at: number; level: RowSeverity }[] {
    const worst = new Map<number, RowSeverity>();
    rows.forEach((row, index) => {
        const level = severity(row);
        if (level === undefined) {
            return;
        }
        const step = Math.floor((index / rows.length) * RULER_STEPS);
        const held = worst.get(step);
        if (held === undefined || RULER_RANK[level] > RULER_RANK[held]) {
            worst.set(step, level);
        }
    });
    return [...worst].map(([step, level]) => ({
        at: (step / RULER_STEPS) * 100,
        level,
    }));
}

/** How a row came to be selected: clicked, or reached with the keys. */
export type SelectedVia = "click" | "keys";

export interface DataTableProps<R> {
    /** What the table holds, for a screen reader. */
    label: string;
    columns: readonly DataColumn<R>[];
    rows: readonly R[];
    rowKey: (row: R) => string;
    /** The selected row's key; it is also the row the Tab key lands on. */
    selected?: string | null;
    /** Why a row does nothing, for one that does nothing. It stays, greyed, with the reason on it. */
    inert?: (row: R) => string | undefined;
    /** A row's worst finding, drawn as a bar down its leading edge. */
    severity?: (row: R) => RowSeverity | undefined;
    /** The columns a header click sorts by. The owner sorts; the table only says how. */
    sortable?: readonly string[];
    sort?: SortState | null;
    onSort?: (next: SortState | null) => void;
    /**
     * A click, or the keys arriving on a row, and which of the two it was: a click is a choice of
     * that row, the keys only pass over it. Never called for an inert row.
     */
    onSelect?: (row: R, via: SelectedVia) => void;
    /** A double click or Enter. */
    onOpen?: (row: R) => void;
    /**
     * The context menu: a right click, the menu key or Shift+F10, at the given point. `copy` is
     * what the menu can copy: the cell it was opened on, where it was opened on one, and the row.
     */
    onMenu?: (
        x: number,
        y: number,
        row: R,
        index: number,
        copy: CopyTexts,
    ) => void;
    /** The pointer or focus resting on a row, before anything is pressed. */
    onRest?: (row: R) => void;
    /**
     * A row's actions, at its end, on the hovered, focused and selected rows - as the editor's
     * lists. `copy` says what a menu opened from them can copy: the row, and no cell.
     */
    actions?: (row: R, index: number, copy: () => CopyTexts) => ReactNode;
    /** Said in place of the rows when there are none. */
    empty: string;
    foot?: ReactNode;
    /**
     * The reader's arrangement of the columns. Without it the columns keep the table's order and
     * their shares of its width; with widths for every column, they keep those.
     */
    layout?: ColumnLayout;
    /** Every column's width, once one is dragged by its header's edge: the rest keep the width drawn. */
    onResize?: (widths: Record<string, number>) => void;
    /** A column dragged by its header onto another, which it takes the place of. */
    onMove?: (from: string, to: string) => void;
    /** A column's filter, opened from its header; none for a column without one. */
    filter?: (column: string) => ColumnFilter | undefined;
    /**
     * Draws only the rows in view, for a list too long to draw whole (#384). Every row is
     * `rowHeight` pixels tall; the rows stay in the table's own flow, so its columns stay aligned.
     */
    virtual?: { rowHeight: number };
    /** What a row's owner marks it as: classes of its own, beside the table's. */
    rowClass?: (row: R) => string | undefined;
    /** A row's tooltip, for a row that is not inert. */
    rowTitle?: (row: R) => string | undefined;
    /** Focus arriving anywhere inside a row - on a field in one of its cells, too. */
    onFocusWithin?: (row: R) => void;
    /** A cell at the end of the header, for what acts on the table's own columns. */
    headEnd?: ReactNode;
    /** The context menu asked for where there is no row: below the rows, or in a table without any. */
    onEmptyMenu?: (x: number, y: number) => void;
    /**
     * The key of a row to bring into view and put the caret in - one just added. Cleared through
     * {@link onRevealed}.
     */
    reveal?: string | null;
    onRevealed?: () => void;
    /**
     * The key of a row to bring into view without moving the caret: one chosen outside the table, such
     * as in a tree beside it. Cleared through {@link onSighted}.
     */
    sight?: string | null;
    onSighted?: () => void;
    /**
     * What a row shows in place of its cells, across the whole row: a row that marks something
     * rather than holding a record. Undefined for a row drawn cell by cell.
     */
    spanning?: (row: R) => ReactNode | undefined;
    /**
     * Something dragged over the table. The table forwards the events and draws the line; what is
     * dropped, and what it means, is the owner's.
     */
    drop?: TableDrop;
}

/** A table's part in a drag: the events over its rows, and where the line is drawn. */
export interface TableDrop {
    onOver: (event: React.DragEvent) => void;
    onDrop: (event: React.DragEvent) => void;
    onLeave: (event: React.DragEvent) => void;
    /** Viewport Y of the boundary a drop would land on, or null to draw no line. */
    lineY: number | null;
}

/** A column's filter in its header: what it shows when opened, and whether it narrows the rows. */
export interface ColumnFilter {
    /** It holds rows back. */
    active: boolean;
    /** Why the column cannot be filtered, for one that cannot. */
    reason?: string;
    content: ReactNode;
}

/** The narrowest a column is dragged to. */
const MIN_COLUMN_WIDTH = 48;

/** The width of the cell at the header's end, which holds one icon button. */
const HEAD_END_WIDTH = 32;

export function DataTable<R>({
    label,
    columns,
    rows,
    rowKey,
    selected,
    inert,
    severity,
    sortable,
    sort,
    onSort,
    onSelect,
    onOpen,
    onMenu,
    onRest,
    actions,
    empty,
    foot,
    layout,
    onResize,
    onMove,
    filter,
    virtual,
    rowClass,
    rowTitle,
    onFocusWithin,
    headEnd,
    onEmptyMenu,
    reveal,
    onRevealed,
    sight,
    onSighted,
    spanning,
    drop,
}: DataTableProps<R>): React.JSX.Element {
    const body = useRef<HTMLTableSectionElement>(null);
    const head = useRef<HTMLTableRowElement>(null);
    const scroll = useRef<HTMLDivElement>(null);
    const [openFilter, setOpenFilter] = useState<{
        column: string;
        x: number;
        y: number;
    } | null>(null);
    const shown = layout
        ? layout.order.flatMap((key) => columns.filter((c) => c.key === key))
        : [...columns];
    const widths = layout?.widths ?? {};
    const sized = shown.every((c) => widths[c.key] !== undefined);
    // Unsized columns share the table's width, but never below their own least: past that the
    // table is wider than its frame and scrolls sideways.
    const least =
        shown.reduce((sum, c) => sum + (c.width ?? c.minWidth ?? 0), 0) +
        (headEnd !== undefined ? HEAD_END_WIDTH : 0);

    // The rows in view, for a table that draws only those. Asked for always - a hook cannot be
    // conditional - and switched off for a table that draws every row.
    const virtualizer = useVirtualizer({
        count: rows.length,
        getScrollElement: () => scroll.current,
        estimateSize: () => virtual?.rowHeight ?? 0,
        overscan: 12,
        enabled: virtual !== undefined,
    });
    const drawn = virtual ? virtualizer.getVirtualItems() : null;
    const spacers = drawn
        ? virtualSpacers(drawn, virtualizer.getTotalSize())
        : { above: 0, below: 0 };
    const drawnIndices = drawn
        ? drawn.map((item) => item.index)
        : rows.map((_, index) => index);
    /** Every cell of a row, for a spacer that spans them all. */
    const cellCount =
        shown.length + (headEnd !== undefined ? 1 : 0) + (actions ? 1 : 0);

    // Brings a row into view and puts the caret in its first field. Two steps where only the rows
    // in view are drawn: the row has to be scrolled into range before it exists to be focused.
    useEffect(() => {
        if (reveal === null || reveal === undefined) {
            return;
        }
        const position = rows.findIndex((r) => rowKey(r) === reveal);
        if (position < 0) {
            return;
        }
        if (virtual) {
            // The least scroll that shows it: centring would move a row added beside one in view
            // away from the pointer that asked for it.
            virtualizer.scrollToIndex(position, { align: "auto" });
        }
        const timer = window.setTimeout(() => {
            const row = body.current?.querySelector<HTMLTableRowElement>(
                `tr[data-row-index="${position}"]`,
            );
            const field = row?.querySelector<HTMLElement>("input, select");
            if (field) {
                field.focus();
                if (field instanceof HTMLInputElement) {
                    field.select();
                }
            } else {
                row?.scrollIntoView({ block: "nearest" });
                row?.focus();
            }
            onRevealed?.();
        }, 0);
        return () => window.clearTimeout(timer);
        // Looked for again whenever the rows change: the row asked for may only arrive with the
        // next list - a filter that hid it is lifted a moment later. The owner clears the request
        // through onRevealed once the row was found, so it is never brought into view twice.
        // eslint-disable-next-line react-hooks/exhaustive-deps -- The rest is how the table looks and answers, new on every render and no reason to look again.
    }, [reveal, rows]);

    // Brings a row chosen outside the table into view and leaves the caret where it is: the keys
    // walking a tree beside the table stay in the tree. Where only the rows in view are drawn, the
    // row is scrolled into range first, then shown whole below the header.
    useEffect(() => {
        if (sight === null || sight === undefined) {
            return;
        }
        const position = rows.findIndex((r) => rowKey(r) === sight);
        if (position < 0) {
            return;
        }
        if (virtual) {
            virtualizer.scrollToIndex(position, { align: "auto" });
        }
        const timer = window.setTimeout(() => {
            body.current
                ?.querySelector<HTMLTableRowElement>(
                    `tr[data-row-index="${position}"]`,
                )
                ?.scrollIntoView({ block: "nearest" });
            onSighted?.();
        }, 0);
        return () => window.clearTimeout(timer);
        // Looked for again whenever the rows change, as a row to reveal is: the row chosen may be of a
        // list that is still loading.
        // eslint-disable-next-line react-hooks/exhaustive-deps -- The rest is how the table looks and answers, new on every render and no reason to look again.
    }, [sight, rows]);
    // Never sized to the rows: a filter or a sort that changes what is shown must not move the
    // columns. Until the reader drags one, each keeps its share of the table's width.
    const width = (c: DataColumn<R>): string | number | undefined =>
        sized ? widths[c.key] : unsizedWidth(c, shown);

    // A drag by a header's edge: every column's width as drawn is taken when it starts, so the
    // others keep theirs once the table lays out at fixed widths.
    const resizeFrom = (
        column: string,
        e: React.PointerEvent<HTMLSpanElement>,
    ): void => {
        if (!onResize) {
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        const cells = [
            ...(head.current?.querySelectorAll<HTMLElement>(
                "th[data-column]",
            ) ?? []),
        ];
        const start: Record<string, number> = {};
        for (const cell of cells) {
            start[cell.dataset.column ?? ""] = Math.round(cell.offsetWidth);
        }
        const x = e.clientX;
        const grip = e.currentTarget;
        grip.setPointerCapture(e.pointerId);
        const move = (ev: PointerEvent): void =>
            onResize({
                ...start,
                [column]: Math.max(
                    MIN_COLUMN_WIDTH,
                    start[column] + ev.clientX - x,
                ),
            });
        const stop = (): void => {
            grip.removeEventListener("pointermove", move);
            grip.removeEventListener("pointerup", stop);
        };
        grip.addEventListener("pointermove", move);
        grip.addEventListener("pointerup", stop);
    };
    const selectedAt = rows.findIndex((r) => rowKey(r) === selected);
    const tabStop = selectedAt === -1 ? 0 : selectedAt;

    const rowAt = (i: number): HTMLTableRowElement | null =>
        body.current?.querySelector<HTMLTableRowElement>(
            `tr[data-row-index="${i}"]`,
        ) ?? null;

    // A page is the rows the scroller shows, less one so the row moved from stays in sight.
    const page = (from: HTMLTableRowElement): number => {
        const scroller = from.closest(".data-table-scroll");
        const height = from.offsetHeight || 1;
        return Math.max(
            1,
            Math.floor((scroller?.clientHeight ?? 0) / height) - 1,
        );
    };

    const onRowKey = (
        e: React.KeyboardEvent<HTMLTableRowElement>,
        row: R,
        index: number,
    ): void => {
        // A cell edited in place keeps its keys: the arrows move its caret, Enter commits it.
        if (keyBelongsToField(e.target as HTMLElement)) {
            return;
        }
        const to = rowStep(rows.length, index, e.key, page(e.currentTarget));
        if (to !== undefined) {
            e.preventDefault();
            const focusRow = (): void => {
                const target = rowAt(to);
                target?.focus();
                target?.scrollIntoView({ block: "nearest" });
            };
            if (virtual && rowAt(to) === null) {
                // Not drawn yet: scrolled into range first, focused once it is there.
                virtualizer.scrollToIndex(to, { align: "auto" });
                window.setTimeout(focusRow, 0);
            } else {
                focusRow();
            }
            if (inert?.(rows[to]) === undefined) {
                onSelect?.(rows[to], "keys");
            }
        } else if (e.key === "Enter" && onOpen) {
            e.preventDefault();
            onOpen(row);
        } else if (
            onMenu &&
            (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10"))
        ) {
            e.preventDefault();
            const box = e.currentTarget.getBoundingClientRect();
            // Opened by the keys, the menu is on the row and on no cell of it.
            onMenu(
                box.left + 16,
                box.bottom,
                row,
                index,
                copyTexts(shown, row, undefined),
            );
        }
    };

    const ticks = severity === undefined ? [] : rulerTicks(rows, severity);

    return (
        <div className="data-table-frame">
            <div
                className="data-table-scroll"
                ref={scroll}
                onDragOver={drop?.onOver}
                onDrop={drop?.onDrop}
                onDragLeave={drop?.onLeave}
                onContextMenu={(e) => {
                    // Only where the click met no row: a table with nothing in it has no row to
                    // open a menu on, and the menu may be the only way to add one.
                    const target = e.target as HTMLElement;
                    if (
                        onEmptyMenu &&
                        target.closest("tbody tr[data-row-index]") === null &&
                        target.closest("thead") === null
                    ) {
                        e.preventDefault();
                        onEmptyMenu(e.clientX, e.clientY);
                    }
                }}
            >
                <table
                    className="data-table fixed"
                    aria-label={label}
                    // Every row and the header, drawn or not: a table may draw only the rows in view.
                    aria-rowcount={rows.length + 1}
                    style={
                        sized
                            ? {
                                  width: shown.reduce(
                                      (sum, c) => sum + widths[c.key],
                                      0,
                                  ),
                              }
                            : least > 0
                              ? { minWidth: least }
                              : undefined
                    }
                >
                    <colgroup>
                        {shown.map((c) => (
                            <col key={c.key} style={{ width: width(c) }} />
                        ))}
                        {headEnd !== undefined && (
                            <col style={{ width: HEAD_END_WIDTH }} />
                        )}
                        {actions && <col style={{ width: 0 }} />}
                    </colgroup>
                    <thead>
                        <tr ref={head}>
                            {shown.map((c) => (
                                <HeadCell
                                    key={c.key}
                                    column={c}
                                    sortable={
                                        onSort !== undefined &&
                                        (sortable?.includes(c.key) ?? false)
                                    }
                                    sort={sort ?? null}
                                    onSort={onSort}
                                    filter={filter?.(c.key)}
                                    onFilter={(x, y) =>
                                        setOpenFilter((open) =>
                                            open?.column === c.key
                                                ? null
                                                : { column: c.key, x, y },
                                        )
                                    }
                                    onResizeStart={
                                        onResize
                                            ? (e) => resizeFrom(c.key, e)
                                            : undefined
                                    }
                                    onMove={onMove}
                                />
                            ))}
                            {headEnd !== undefined && (
                                <th className="head-end">{headEnd}</th>
                            )}
                            {actions && <th aria-hidden="true" />}
                        </tr>
                    </thead>
                    <tbody ref={body}>
                        {spacers.above > 0 && (
                            <tr className="spacer" aria-hidden="true">
                                <td
                                    colSpan={cellCount}
                                    style={{ height: spacers.above }}
                                />
                            </tr>
                        )}
                        {/* Keeps the stripes on the same rows while they scroll: the rows are striped
                            by their place among the drawn ones, which starts at any row. */}
                        {drawn !== null &&
                            (drawnIndices[0] ?? 0) % 2 ===
                                (spacers.above > 0 ? 0 : 1) && (
                                <tr className="spacer" aria-hidden="true" />
                            )}
                        {drawnIndices.map((index) => {
                            const row = rows[index];
                            const key = rowKey(row);
                            const reason = inert?.(row);
                            const sev = severity?.(row);
                            const whole = spanning?.(row);
                            const className =
                                [
                                    reason === undefined ? null : "inert",
                                    key === selected ? "selected" : null,
                                    sev === undefined ? null : `row-sev-${sev}`,
                                    rowClass?.(row) || null,
                                ]
                                    .filter(Boolean)
                                    .join(" ") || undefined;
                            return (
                                <tr
                                    key={key}
                                    data-row-index={index}
                                    data-row-key={key}
                                    aria-rowindex={index + 2}
                                    tabIndex={index === tabStop ? 0 : -1}
                                    className={className}
                                    title={reason ?? rowTitle?.(row)}
                                    style={
                                        virtual
                                            ? { height: virtual.rowHeight }
                                            : undefined
                                    }
                                    aria-selected={key === selected}
                                    onClick={() =>
                                        reason === undefined &&
                                        onSelect?.(row, "click")
                                    }
                                    onDoubleClick={() =>
                                        reason === undefined && onOpen?.(row)
                                    }
                                    onKeyDown={(e) => onRowKey(e, row, index)}
                                    onMouseEnter={() => onRest?.(row)}
                                    onFocus={() => onRest?.(row)}
                                    onFocusCapture={() => onFocusWithin?.(row)}
                                    onContextMenu={(e) => {
                                        if (onMenu) {
                                            e.preventDefault();
                                            const cell = (
                                                e.target as Element
                                            ).closest("td[data-column]");
                                            onMenu(
                                                e.clientX,
                                                e.clientY,
                                                row,
                                                index,
                                                copyTexts(
                                                    shown,
                                                    row,
                                                    cell?.getAttribute(
                                                        "data-column",
                                                    ) ?? undefined,
                                                ),
                                            );
                                        }
                                    }}
                                >
                                    {whole !== undefined ? (
                                        <td
                                            className="spanning"
                                            colSpan={
                                                shown.length +
                                                (headEnd !== undefined ? 1 : 0)
                                            }
                                        >
                                            {whole}
                                        </td>
                                    ) : (
                                        shown.map((c) => (
                                            <td
                                                key={c.key}
                                                className={cellClass(c)}
                                                data-column={c.key}
                                            >
                                                {c.cell(row)}
                                            </td>
                                        ))
                                    )}
                                    {whole === undefined &&
                                        headEnd !== undefined && (
                                            <td className="head-end" />
                                        )}
                                    {actions && (
                                        <td className="row-actions-cell">
                                            <span className="row-actions">
                                                {actions(row, index, () =>
                                                    copyTexts(
                                                        shown,
                                                        row,
                                                        undefined,
                                                    ),
                                                )}
                                            </span>
                                        </td>
                                    )}
                                </tr>
                            );
                        })}
                        {spacers.below > 0 && (
                            <tr className="spacer" aria-hidden="true">
                                <td
                                    colSpan={cellCount}
                                    style={{ height: spacers.below }}
                                />
                            </tr>
                        )}
                    </tbody>
                </table>
                {rows.length === 0 && (
                    <p className="data-table-empty">{empty}</p>
                )}
            </div>
            {ticks.length > 0 && (
                <div className="data-table-ruler" aria-hidden="true">
                    {ticks.map((tick) => (
                        <span
                            key={tick.at}
                            className={`tick sev-${tick.level}`}
                            style={{ top: `${tick.at}%` }}
                        />
                    ))}
                </div>
            )}
            {/* Pinned to the viewport: the boundary it marks is given in viewport coordinates, and
                the rows under it scroll. */}
            {drop !== undefined && drop.lineY !== null && (
                <div
                    className="data-table-drop-line"
                    style={{ top: drop.lineY }}
                />
            )}
            {openFilter && filter?.(openFilter.column) && (
                <FilterFlyout
                    x={openFilter.x}
                    y={openFilter.y}
                    label={
                        columns.find((c) => c.key === openFilter.column)
                            ?.label ?? ""
                    }
                    onClose={() => setOpenFilter(null)}
                >
                    {filter(openFilter.column)?.content}
                </FilterFlyout>
            )}
            {foot !== undefined && (
                <div className="data-table-foot">{foot}</div>
            )}
        </div>
    );
}

/** A cell's classes by its column's definition, or none at all. */
function cellClass<R>(column: DataColumn<R>): string | undefined {
    const classes = [
        column.dim === true ? "dim" : "",
        column.charactersSelectable?.() === true ? "chars" : "",
    ].filter((name) => name !== "");

    return classes.length > 0 ? classes.join(" ") : undefined;
}

/**
 * A column's header. A click, Enter or Space cycles its sort when the table sorts by it; its filter
 * button opens the column's filter; its right edge is dragged to size it, and the header itself onto
 * another to move it there.
 */
function HeadCell<R>({
    column,
    sortable,
    sort,
    onSort,
    filter,
    onFilter,
    onResizeStart,
    onMove,
}: {
    column: DataColumn<R>;
    sortable: boolean;
    sort: SortState | null;
    onSort?: (next: SortState | null) => void;
    filter?: ColumnFilter;
    onFilter: (x: number, y: number) => void;
    onResizeStart?: (e: React.PointerEvent<HTMLSpanElement>) => void;
    onMove?: (from: string, to: string) => void;
}): React.JSX.Element {
    const [dropping, setDropping] = useState(false);
    const sorts = sortable && onSort !== undefined;
    const active = sorts && sort?.column === column.key ? sort : null;
    const cycle = (): void => {
        if (sorts) {
            onSort(nextSort(sort, column.key));
        }
    };
    return (
        <th
            className={
                [sorts ? "sortable" : null, dropping ? "drop-target" : null]
                    .filter(Boolean)
                    .join(" ") || undefined
            }
            scope="col"
            data-column={column.key}
            tabIndex={sorts ? 0 : undefined}
            aria-sort={
                !sorts
                    ? undefined
                    : active === null
                      ? "none"
                      : active.direction === "asc"
                        ? "ascending"
                        : "descending"
            }
            draggable={onMove !== undefined}
            onDragStart={(e) => {
                e.dataTransfer.setData("text/x-column", column.key);
                e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => {
                if (onMove && e.dataTransfer.types.includes("text/x-column")) {
                    e.preventDefault();
                    setDropping(true);
                }
            }}
            onDragLeave={() => setDropping(false)}
            onDrop={(e) => {
                setDropping(false);
                const from = e.dataTransfer.getData("text/x-column");
                if (onMove && from) {
                    e.preventDefault();
                    onMove(from, column.key);
                }
            }}
            onClick={cycle}
            onKeyDown={(e) => {
                if (sorts && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    cycle();
                }
            }}
        >
            <span className="th-label">
                {column.label}
                {active && (
                    <Icon
                        name={
                            active.direction === "asc"
                                ? "sortAscending"
                                : "sortDescending"
                        }
                        size={12}
                    />
                )}
            </span>
            {filter && (
                <button
                    type="button"
                    className={filter.active ? "th-filter active" : "th-filter"}
                    disabled={filter.reason !== undefined}
                    aria-pressed={filter.active}
                    title={filter.reason ?? l10n.t("Filter {0}", column.label)}
                    onClick={(e) => {
                        e.stopPropagation();
                        const box = e.currentTarget.getBoundingClientRect();
                        onFilter(box.left, box.bottom + 2);
                    }}
                >
                    <Icon name="filter" size={12} />
                </button>
            )}
            {onResizeStart && (
                <span
                    className="th-grip"
                    title={l10n.t("Drag to resize")}
                    draggable={false}
                    onPointerDown={onResizeStart}
                    onClick={(e) => e.stopPropagation()}
                    onDragStart={(e) => e.preventDefault()}
                />
            )}
        </th>
    );
}

/**
 * A column's filter, opened below its header and over the rows, as a flyout rather than a
 * collapsible: the table does not move. Escape or a click outside closes it.
 */
function FilterFlyout({
    x,
    y,
    label,
    onClose,
    children,
}: {
    x: number;
    y: number;
    label: string;
    onClose: () => void;
    children: ReactNode;
}): React.JSX.Element {
    const frame = useRef<HTMLDivElement>(null);
    // A header's filter button toggles it itself.
    useMenuDismiss(
        true,
        () => [frame.current, matching(".th-filter")],
        onClose,
        { press: true },
    );
    return (
        <div
            ref={frame}
            className="column-filter"
            role="dialog"
            aria-label={l10n.t("Filter {0}", label)}
            style={{ left: x, top: y }}
        >
            {children}
        </div>
    );
}

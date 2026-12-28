// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The shared table's rules that need no DOM (#384), so they are unit-tested on their own.

/** A column as far as copying needs it: its key, its heading, and what its cell is as text. */
export interface CopyColumn<R> {
    key: string;
    label: string;
    text?: (row: R) => string;
}

/** What a row's menu can copy: the cell it was opened on, under its column's heading, and the row. */
export interface CopyTexts {
    cell: { label: string; text: string } | null;
    row: string;
}

/**
 * What a row's menu can copy. A value is copied by a menu entry, never by selecting the text a
 * cell shows: the cell of the column the menu was opened on - none for an empty cell, and none for
 * a column that says no text - and the row as its cells in column order, a tab between two, which
 * a spreadsheet takes as one row.
 */
export function copyTexts<R>(
    columns: readonly CopyColumn<R>[],
    row: R,
    column: string | undefined,
): CopyTexts {
    const at = columns.find((c) => c.key === column);
    const text = at?.text?.(row) ?? "";

    return {
        cell:
            at === undefined || text === "" ? null : { label: at.label, text },
        row: columns
            .flatMap((c) => (c.text === undefined ? [] : [c.text(row)]))
            .join("\t"),
    };
}

/** What decides a column's width while the reader has sized none. */
export interface ColumnSize {
    /** The column's part of the table's width; 1 when not given. */
    share?: number;
    /** A width in pixels the column keeps, whatever the table's own width. */
    width?: number;
}

/**
 * A column's width while the reader has sized none: a percentage, a number of pixels, or nothing
 * for a column that takes an even part of what the others leave.
 */
export function unsizedWidth(
    column: ColumnSize,
    all: readonly ColumnSize[],
): string | number | undefined {
    if (column.width !== undefined) {
        return column.width;
    }
    // Beside a column that keeps its width, a percentage would be of the whole table and not of
    // what that column leaves: the others take the rest evenly, as a fixed table lays them out.
    if (all.some((c) => c.width !== undefined)) {
        return undefined;
    }
    const total = all.reduce((sum, c) => sum + (c.share ?? 1), 0);
    return `${((column.share ?? 1) / total) * 100}%`;
}

/** A drawn row of a table that draws only what is in view: its place in the list and its extent. */
export interface VirtualRow {
    index: number;
    start: number;
    end: number;
}

/** The heights that stand in for the rows above and below the ones drawn. */
export function virtualSpacers(
    drawn: readonly VirtualRow[],
    total: number,
): { above: number; below: number } {
    if (drawn.length === 0) {
        return { above: 0, below: total };
    }
    return {
        above: drawn[0].start,
        below: Math.max(0, total - drawn[drawn.length - 1].end),
    };
}

/** Whether a key pressed on this element is the element's own: a field that is being typed into. */
export function keyBelongsToField(
    target: { tagName?: string; isContentEditable?: boolean } | null,
): boolean {
    if (target === null) {
        return false;
    }
    if (target.isContentEditable === true) {
        return true;
    }
    const tag = (target.tagName ?? "").toUpperCase();
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

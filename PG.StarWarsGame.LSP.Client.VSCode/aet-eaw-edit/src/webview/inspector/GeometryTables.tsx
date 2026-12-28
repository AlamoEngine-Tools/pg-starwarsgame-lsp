// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The bulk-geometry tables: which one to read, and the rows themselves.
//
// A TAB STRIP over a box, rather than the mode selector and previous/next pair this used to be.
// That arrangement was built for a 320px flyout, where a hundred rows at a time was all that would
// fit; the inspector is its own editor tab now and has a page's worth of room, so the tables are
// read the way a table is read - one long list you scroll.
//
// Paging did not go away, it stopped being the reader's problem: the server caps a request at 500
// rows and a Star Destroyer sub-mesh is 3814 faces, so the next page is fetched as the scroller
// nears its end. `geometryRows` holds what has arrived and decides when to ask.

import * as l10n from "@vscode/l10n";
import { useEffect, useRef, useState } from "react";

import {
    type GeometryRows,
    geometryTabs,
    nearEnd,
    nextOffset,
    rowCopy,
    tableText,
} from "../preview/geometryRows";
import { type GeometryTable } from "../../protocol/modelPreview";
import type { CopyTexts } from "../shared/dataTableModel";
import { menuAction, RowMenuFrame } from "../shared/RowMenu";

/**
 * Which table is being read.
 *
 * A real tablist: the three are one choice, and the box below is the chosen one's panel. Written as
 * three independent switches first, which told a screen reader the wrong thing.
 */
export function GeometryTabs({
    rows,
    selected,
    disabled,
    onSelect,
}: {
    /** What is in hand, so the open tab can carry its row count. */
    rows: GeometryRows | null;
    /**
     * The open tab. Held apart from the rows: a tab is open from the moment it is chosen, not
     * from the moment its first page lands - deriving it from the rows left nothing selected
     * while the box waited, which is what made it read as a flyout.
     */
    selected: GeometryTable | null;
    /** No mesh index means nothing can be fetched, so the choice is shown but inert. */
    disabled: boolean;
    onSelect: (table: GeometryTable) => void;
}): React.JSX.Element {
    return (
        <div
            className="geometry-tabs"
            role="tablist"
            aria-label={l10n.t("Which table to read")}
        >
            {geometryTabs(rows).map((tab) => {
                const open = selected === tab.id;

                return (
                    <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        className={"geometry-tab" + (open ? " open" : "")}
                        aria-selected={open}
                        disabled={disabled}
                        title={tab.title}
                        onClick={() => onSelect(tab.id)}
                    >
                        {tab.label}
                        {tab.count !== null && (
                            <span className="section-count">
                                {tab.count.toLocaleString()}
                            </span>
                        )}
                    </button>
                );
            })}
        </div>
    );
}

/**
 * The open table, filling its box and scrolling.
 *
 * The scroller owns the fetching. A row count is not something the reader should have to drive, and
 * the previous/next pair that used to sit under this made them drive it forty times to read one
 * Star Destroyer sub-mesh.
 *
 * A value is copied by an entry of a row's menu, never by selecting the text a cell shows: the cell
 * the menu was opened on, the row, or the whole table. What is written is each number as the file
 * has it, where the cells round to be read.
 */
export function GeometryRowsTable({
    rows,
    failed = false,
    onMore,
    onCopy,
}: {
    rows: GeometryRows;
    /** A page could not be read, so a copy waiting for the rest of the table gives up. */
    failed?: boolean;
    /** Asked for the next offset. Called only while there is more to come. */
    onMore: (table: GeometryTable, offset: number) => void;
    /** Text for the clipboard. */
    onCopy: (text: string) => void;
}): React.JSX.Element {
    const box = useRef<HTMLDivElement>(null);
    const [menu, setMenu] = useState<{
        x: number;
        y: number;
        copy: CopyTexts;
    } | null>(null);
    /** The table whose copy waits for the rows that are not in hand yet, or null. */
    const [copying, setCopying] = useState<GeometryTable | null>(null);

    // A copy of the whole table needs every row, and the rows arrive in pages. The rest is asked
    // for a page at a time, as the scroller asks, and the table is written once the last has
    // landed. Another table opened meanwhile, or a page that fails, ends the wait.
    useEffect(() => {
        if (copying === null) {
            return;
        }
        if (copying !== rows.table || failed) {
            setCopying(null);
            return;
        }

        const offset = nextOffset(rows);
        if (offset === null) {
            setCopying(null);
            onCopy(tableText(rows));
            return;
        }

        onMore(rows.table, offset);
    }, [copying, rows, failed, onMore, onCopy]);

    // Asked for at most once per arrival: `rows` changes when a page lands, so the effect runs
    // again with the new length and decides afresh. Without the effect a table shorter than its own
    // box would stall - no scrolling can happen there, so a scroll handler alone never fires.
    useEffect(() => {
        const view = box.current;
        const offset = nextOffset(rows);

        if (view === null || offset === null) {
            return;
        }

        if (nearEnd(view)) {
            onMore(rows.table, offset);
        }
    }, [rows, onMore]);

    const onScroll = (): void => {
        const view = box.current;
        const offset = nextOffset(rows);

        if (view !== null && offset !== null && nearEnd(view)) {
            onMore(rows.table, offset);
        }
    };

    // An empty table that is empty for a REASON says so instead of drawing a bare grid.
    if (rows.rows.length === 0 && rows.note !== undefined) {
        return <div className="field-note">{rows.note}</div>;
    }

    return (
        <div className="geometry-panel" role="tabpanel">
            {/* Scrolls in BOTH directions inside itself: a vertex row is ten columns wide, and the
                list is however long the sub-mesh is. Either one pushing its host out of shape is
                what put this behind a pager in the first place. */}
            <div className="geometry-scroll" ref={box} onScroll={onScroll}>
                <table className="geometry-table">
                    <thead>
                        <tr>
                            {rows.columns.map((column) => (
                                <th key={column}>{column}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.rows.map((row, at) => (
                            <tr
                                key={at}
                                onContextMenu={(e) => {
                                    const cell = (e.target as Element).closest(
                                        "td",
                                    );
                                    const copy = rowCopy(
                                        rows,
                                        at,
                                        cell?.cellIndex,
                                    );

                                    if (copy !== null) {
                                        e.preventDefault();
                                        setMenu({
                                            x: e.clientX,
                                            y: e.clientY,
                                            copy,
                                        });
                                    }
                                }}
                            >
                                {row.map((cell, col) => (
                                    <td key={col}>{cell}</td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {menu !== null && (
                <RowMenuFrame
                    x={menu.x}
                    y={menu.y}
                    anchorKey=""
                    onClose={() => setMenu(null)}
                    focusFirst
                >
                    {menu.copy.cell !== null && (
                        <button
                            type="button"
                            role="menuitem"
                            onClick={menuAction(
                                () => onCopy(menu.copy.cell?.text ?? ""),
                                () => setMenu(null),
                            )}
                        >
                            {l10n.t("Copy {0}", menu.copy.cell.label)}
                        </button>
                    )}
                    <button
                        type="button"
                        role="menuitem"
                        onClick={menuAction(
                            () => onCopy(menu.copy.row),
                            () => setMenu(null),
                        )}
                    >
                        {l10n.t("Copy row")}
                    </button>
                    <button
                        type="button"
                        role="menuitem"
                        onClick={menuAction(
                            () => setCopying(rows.table),
                            () => setMenu(null),
                        )}
                    >
                        {l10n.t("Copy table")}
                    </button>
                </RowMenuFrame>
            )}

            {/* What is in hand out of what there is. The rows arrive in pages either way, and a
                reader several thousand rows down a table wants to know whether the end they are
                looking at is the table's end or merely today's.

                The count and nothing else. A "loading" suffix here said so whenever more rows
                EXISTED rather than whenever one was in flight, which is a different thing and was
                wrong every time the reader stopped scrolling. */}
            <div className="geometry-foot">
                {copying === null
                    ? l10n.t(
                          "{0} of {1}",
                          rows.rows.length.toLocaleString(),
                          rows.total.toLocaleString(),
                      )
                    : l10n.t(
                          "Loading the table for the copy - {0} of {1}",
                          rows.rows.length.toLocaleString(),
                          rows.total.toLocaleString(),
                      )}
            </div>
        </div>
    );
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The parts of a localisation editor that are the same whatever the file holds: the shared table
// drawing only the rows in view, the footer under it, and a resizable right-hand dock.
//
// It deliberately knows nothing about what a row means - not what its key is for, not whether its
// order matters, not whether it can be blank. Everything semantic is supplied by the editor above
// it. That is the whole point: a single component that branched on the kind of file is what put
// credits behaviour into translation files three separate times.
//
// The table itself is the shared one every list in the extension is drawn with (#384). The grid
// used to draw its own, from divs on one grid template, because a table whose rows were placed
// absolutely could not keep its header and its columns aligned. The shared table keeps the rows in
// the table's own flow and stands spacers in for the ones out of view, so that reason is gone.

import * as l10n from "@vscode/l10n";
import { ReactNode } from "react";

import { LocRow } from "../loc/locRow";
import {
    DataColumn,
    DataTable,
    type RowSeverity,
    TableDrop,
} from "../shared/DataTable";
import { Icon } from "../shared/Icon";
import { RightDock } from "../shared/RightDock";
import { SortState } from "../shared/tableSort";
import { Shell } from "./locGridStyles";
import { ReadOnlyContext, useReadOnly } from "./readOnly";

const ROW_HEIGHT = 26;

export interface LocGridShellProps {
    /** What the table holds, for a screen reader. */
    label: string;
    /** The rows to draw, already filtered and ordered by the editor. */
    rows: LocRow[];
    /** The table's columns: what each is called and what a row shows in it. */
    columns: readonly DataColumn<LocRow>[];
    /** What names a row to its editor: its key in a translation file, its position in a credits file. */
    rowKey: (row: LocRow) => string;
    /** The key of the row the editor has selected. */
    selected?: string | null;

    /** The columns a header click sorts by; the editor sorts. None for a list whose order is its meaning. */
    sortable?: readonly string[];
    sort?: SortState | null;
    onSort?: (next: SortState | null) => void;
    /** The cell at the header's end: the picker of the table's own columns. */
    headEnd?: ReactNode;
    /** What a row shows in place of its cells, across the whole row. */
    spanning?: (row: LocRow) => ReactNode | undefined;

    /** Extra classes for a row - problem, and anything the editor marks. */
    rowClassName?: (row: LocRow) => string;
    /** The level of a row's worst finding: the stripe at its leading edge and its tick beside the scrollbar. */
    rowSeverity?: (row: LocRow) => RowSeverity | undefined;
    rowTitle?: (row: LocRow) => string | undefined;
    onRowFocus?: (row: LocRow) => void;
    /** A row's context menu, at a point of the viewport. */
    onRowMenu?: (row: LocRow, x: number, y: number) => void;

    /**
     * Document index of a row to scroll to and focus, or null. Set after an insert: a row the user
     * cannot see is not much of an insert. Cleared through {@link onFocused}.
     */
    focusRowIndex?: number | null;
    onFocused?: () => void;

    /** Menus, dialogs and previews, drawn over the whole editor. */
    overlays?: ReactNode;
    /** A strip under the table describing what it is showing. */
    footer?: ReactNode;
    /** Validation results, between the table and its footer. */
    problemsBar?: ReactNode;
    /** The page's own bar, above the table and the dock alike. */
    toolbar: ReactNode;
    /**
     * What the editor lists beside its table: an inventory to pick from. Left out by an editor that
     * lists nothing there, which then has no dock - what a page does to its file is in its toolbar.
     */
    dockContent?: ReactNode;
    /**
     * The search plate, on the grid's lower right corner. It searches the grid, so it stands on
     * the grid rather than in the dock.
     */
    searchPlate?: ReactNode;
    /** The context menu asked for below the rows, so an empty file is still reachable. */
    onEmptyAreaMenu?: (x: number, y: number) => void;

    /**
     * Something dragged onto the table. The table only forwards the events and draws the line -
     * what is being dropped, and what it means, is the editor's business.
     */
    drop?: TableDrop;

    /**
     * Why the file is shown and not edited, or null when it is edited. Every control in the shell
     * that would change the file reads it and disables itself with it - see ./readOnly.
     */
    readOnlyReason?: string | null;
}

export function LocGridShell(props: LocGridShellProps): React.JSX.Element {
    return (
        <ReadOnlyContext.Provider value={props.readOnlyReason ?? null}>
            <LocGridShellBody {...props} />
        </ReadOnlyContext.Provider>
    );
}

function LocGridShellBody(props: LocGridShellProps): React.JSX.Element {
    const { focusRowIndex, rows, rowKey } = props;
    const readOnly = useReadOnly();

    // The editors name the row to take the user to by its place in the document; the table by the
    // key it draws the row under.
    const revealed =
        focusRowIndex === null || focusRowIndex === undefined
            ? undefined
            : rows.find((row) => row.index === focusRowIndex);

    return (
        <Shell>
            {props.overlays}
            {props.toolbar}
            <div className="body">
                {/* The table and its footer share a column so the footer stays put while the grid
                    scrolls under it. */}
                <div className="grid-column">
                    {/* The grid and the plate on its corner. A frame of their own, because the grid
                        scrolls and a plate inside it would scroll away with the rows. */}
                    <div className="grid-frame">
                        <DataTable<LocRow>
                            label={props.label}
                            columns={props.columns}
                            rows={rows}
                            rowKey={rowKey}
                            selected={props.selected}
                            sortable={props.sortable}
                            sort={props.sort}
                            onSort={props.onSort}
                            headEnd={props.headEnd}
                            spanning={props.spanning}
                            // 19,000 rows in a master text file: only the ones in view are drawn.
                            virtual={{ rowHeight: ROW_HEIGHT }}
                            rowClass={props.rowClassName}
                            severity={props.rowSeverity}
                            rowTitle={props.rowTitle}
                            onSelect={props.onRowFocus}
                            onFocusWithin={props.onRowFocus}
                            onMenu={(x, y, row) => props.onRowMenu?.(row, x, y)}
                            onEmptyMenu={props.onEmptyAreaMenu}
                            reveal={
                                revealed === undefined ? null : rowKey(revealed)
                            }
                            onRevealed={props.onFocused}
                            drop={props.drop}
                            empty={l10n.t("No rows")}
                        />
                        {props.searchPlate}
                    </div>
                    {props.problemsBar}
                    {/* What the table is showing, and - in full, once - why its file cannot be
                        changed: every control that is held back says it too, in less room. */}
                    {(props.footer || readOnly !== null) && (
                        <div className="grid-footer">
                            {props.footer}
                            {readOnly !== null && (
                                <span
                                    className="read-only-note"
                                    title={readOnly}
                                >
                                    <Icon name="readOnly" />
                                    {readOnly}
                                </span>
                            )}
                        </div>
                    )}
                </div>

                {props.dockContent !== undefined && (
                    <RightDock
                        memoKey="localisation.dock"
                        initialWidth={300}
                        minWidth={210}
                        maxWidth={520}
                        content={props.dockContent}
                    />
                )}
            </div>
        </Shell>
    );
}

/** A message in place of the grid - an error, or the moment before the first rows arrive. */
export function LocGridMessage(props: {
    children: ReactNode;
}): React.JSX.Element {
    return (
        <Shell>
            <p className="message">{props.children}</p>
        </Shell>
    );
}

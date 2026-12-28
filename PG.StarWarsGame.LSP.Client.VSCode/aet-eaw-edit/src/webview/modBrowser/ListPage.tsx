// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A list's rows as the Mod Browser's table: the page, the actions a row offers, and the filters in
// its header.

import * as l10n from "@vscode/l10n";
import { useEffect, useRef, useState } from "react";
import {
    GetSymbolNodeResult,
    GetSymbolOutlineResult,
    SymbolFactionCount,
    SymbolKindCount,
    SymbolRow,
} from "../../protocol/modBrowser";
import {
    ColumnFilter,
    DataColumn,
    DataTable,
    SelectedVia,
} from "../shared/DataTable";
import {
    actionItems,
    ColumnFilters,
    factionChoices,
    footLabel,
    kindChoices,
    loadedFactionCounts,
    loadedKindCounts,
    originChoices,
    originLabel,
    rowInertReason,
    rowTypeLabel,
} from "../modBrowserModel";
import { ACTION_ICONS } from "../modBrowserPreview";
import { Button, IconButton } from "../shared/Button";
import type { CopyTexts } from "../shared/dataTableModel";
import type { ColumnLayout } from "../shared/tableColumns";
import type { SortState } from "../shared/tableSort";
import { toggled } from "./railModel";

/** How long the pointer rests on a row before its actions are asked for. */
const HOVER_DELAY_MS = 250;

/**
 * The height of every row, which the table draws only those in view of: the rail's own, and VS Code's
 * tables'. A row's text and an outlined tag fit with room to spare.
 */
const ROW_HEIGHT = 24;

/** The name column's filter: what to match, applied on Enter or its button, cleared by its other. */
function NameFilter({
    value,
    onApply,
}: {
    value: string;
    onApply: (query: string) => void;
}): React.JSX.Element {
    const [typed, setTyped] = useState(value);
    return (
        <form
            className="name-filter"
            onSubmit={(event) => {
                event.preventDefault();
                onApply(typed.trim());
            }}
        >
            <input
                autoFocus
                aria-label={l10n.t("Name")}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
            />
            <Button
                compact
                disabled={value === ""}
                disabledReason={l10n.t("No name filter")}
                onClick={() => {
                    setTyped("");
                    onApply("");
                }}
            >
                {l10n.t("Clear")}
            </Button>
            <Button compact submit className="primary">
                {l10n.t("Filter")}
            </Button>
        </form>
    );
}

/**
 * A column's filter in the table's header: over the loaded rows, applied at once and without
 * asking the server (#387). The type has none: a list holds one type, or its entries' types are
 * what the relation is.
 */
export function columnFilterOf(
    column: string,
    applied: ColumnFilters,
    apply: (next: ColumnFilters) => void,
    loaded: {
        /** The rows loaded, before the column filters narrow them. */
        rows: SymbolRow[];
        kinds: SymbolKindCount[];
        factions: SymbolFactionCount[];
        layers: GetSymbolOutlineResult["layers"];
    },
): ColumnFilter | undefined {
    const { rows, kinds, factions, layers } = loaded;
    switch (column) {
        case "name":
            return {
                active: applied.name !== "",
                content: (
                    <NameFilter
                        value={applied.name}
                        onApply={(name) => apply({ ...applied, name })}
                    />
                ),
            };
        case "kinds": {
            const choices = kindChoices(
                loadedKindCounts(rows, kinds),
                applied.kinds,
            );
            return {
                active: applied.kinds.length > 0,
                reason:
                    choices.length === 0
                        ? l10n.t("Only a game object behaves like a kind")
                        : undefined,
                content: (
                    <span className="tag-row">
                        {choices.map((k) => (
                            <button
                                key={k.kind}
                                type="button"
                                className="tag"
                                aria-pressed={applied.kinds.includes(k.kind)}
                                disabled={k.disabled}
                                title={
                                    k.disabled
                                        ? l10n.t("None loaded")
                                        : undefined
                                }
                                onClick={() =>
                                    apply({
                                        ...applied,
                                        kinds: toggled(applied.kinds, k.kind),
                                    })
                                }
                            >
                                {k.label}
                            </button>
                        ))}
                    </span>
                ),
            };
        }
        case "factions": {
            const choices = factionChoices(
                loadedFactionCounts(rows, factions),
                applied.factions,
            );
            return {
                active: applied.factions.length > 0,
                reason:
                    choices.length === 0
                        ? l10n.t("No affiliations loaded")
                        : undefined,
                content: (
                    <span className="tag-row">
                        {choices.map((f) => (
                            <button
                                key={f.faction}
                                type="button"
                                className="tag"
                                aria-pressed={applied.factions.includes(
                                    f.faction,
                                )}
                                disabled={f.disabled}
                                title={
                                    f.disabled
                                        ? l10n.t("None loaded")
                                        : undefined
                                }
                                onClick={() =>
                                    apply({
                                        ...applied,
                                        factions: toggled(
                                            applied.factions,
                                            f.faction,
                                        ),
                                    })
                                }
                            >
                                {f.label}
                            </button>
                        ))}
                    </span>
                ),
            };
        }
        case "origin":
            return {
                active: applied.origins.length > 0,
                content: (
                    <span className="tag-row">
                        {originChoices(layers).map((o) => (
                            <button
                                key={o}
                                type="button"
                                className="tag"
                                aria-pressed={applied.origins.includes(o)}
                                onClick={() =>
                                    apply({
                                        ...applied,
                                        origins: toggled(applied.origins, o),
                                    })
                                }
                            >
                                {originLabel(o, null, layers)}
                            </button>
                        ))}
                    </span>
                ),
            };
        case "type":
            return {
                active: false,
                reason: l10n.t("No filter for the type"),
                content: null,
            };
        case "value":
            return {
                active: false,
                reason: l10n.t("No filter for the value"),
                content: null,
            };
        default:
            return undefined;
    }
}

/** A list's rows as the shared table: a click selects, a double click or Enter opens. */
export function ListPage({
    label,
    rows,
    total,
    loading,
    layers,
    selectedId,
    sightId,
    onSighted,
    nodeOf,
    onHover,
    onSelect,
    onAct,
    onMenu,
    onMore,
    onAll,
    whole,
    sort,
    onSort,
    layout,
    onResize,
    onMove,
    filter,
    filtered,
    onClearFilters,
    search,
    loaded,
    columnKeys,
    valueLabel,
    groupLabel,
    valueOf,
}: {
    label: string;
    /** The rows shown: the loaded ones the column filters leave. */
    rows: SymbolRow[];
    /** How many rows are loaded, and how many the search lists. */
    loaded: number;
    total: number;
    loading: boolean;
    layers: GetSymbolOutlineResult["layers"];
    /** The selected row's id, when the selection is one of this list's rows. */
    selectedId: string | null;
    /** A row chosen in the tree, to bring into sight in the table until {@link onSighted} clears it. */
    sightId: string | null;
    onSighted: () => void;
    /** The row's entry as the server opened it, once it has. */
    nodeOf: (row: SymbolRow) => GetSymbolNodeResult | undefined;
    onHover: (row: SymbolRow) => void;
    onSelect: (row: SymbolRow, via: SelectedVia) => void;
    onAct: (action: string, row: SymbolRow) => void;
    /** A row's menu, and what it can copy: the cell it was opened on, if any, and the row. */
    onMenu: (
        x: number,
        y: number,
        row: SymbolRow,
        index: number,
        copy: CopyTexts,
    ) => void;
    onMore: () => void;
    /** Loads what is left of the list (#378). */
    onAll: () => void;
    /** Whether every list is loaded whole, which leaves nothing to load more of. */
    whole: boolean;
    /** The column the server sorts the list by, as its header was last clicked. */
    sort: SortState | null;
    onSort: (next: SortState | null) => void;
    /** The list's columns as the reader arranged them, and the drags that arrange them. */
    layout: ColumnLayout;
    onResize: (widths: Record<string, number>) => void;
    onMove: (from: string, to: string) => void;
    filter: (column: string) => ColumnFilter | undefined;
    /** A column filter is set, so the foot's clear control has something to do. */
    filtered: boolean;
    onClearFilters: () => void;
    /** The list's search plate, on the table's lower right corner. */
    search: React.ReactNode;
    /** The columns this list shows, in its own order. */
    columnKeys: string[];
    /** What the value column is called: a key's coverage, or an enum value's value. */
    valueLabel: string;
    /** What the rows are grouped by, as the column that names it is headed: a set, a faction. */
    groupLabel: string;
    /** A row's value as the column shows it: a role in words, anything else as it is. */
    valueOf: (row: SymbolRow) => string;
}): React.JSX.Element {
    const hover = useRef<number | undefined>(undefined);
    const rest = (row: SymbolRow) => {
        window.clearTimeout(hover.current);
        if (row.page) {
            hover.current = window.setTimeout(
                () => onHover(row),
                HOVER_DELAY_MS,
            );
        }
    };
    useEffect(() => () => window.clearTimeout(hover.current), []);

    return (
        <DataTable<SymbolRow>
            label={label}
            columns={(
                [
                    // Shares of the width: the name and the origin run longest.
                    {
                        key: "name",
                        label: l10n.t("Name"),
                        cell: (r) => r.name,
                        text: (r) => r.name,
                        share: 3,
                    },
                    {
                        key: "group",
                        label: groupLabel,
                        cell: (r) => r.group ?? "",
                        text: (r) => r.group ?? "",
                        dim: true,
                        share: 2,
                    },
                    {
                        key: "value",
                        label: valueLabel,
                        cell: (r) => valueOf(r),
                        text: (r) => valueOf(r),
                        share: 2,
                    },
                    {
                        key: "type",
                        label: l10n.t("Type"),
                        cell: (r) => rowTypeLabel(r),
                        text: (r) => rowTypeLabel(r),
                        dim: true,
                        share: 2,
                    },
                    {
                        key: "kinds",
                        label: l10n.t("Behaves like"),
                        cell: (r) => r.kinds.join(", "),
                        text: (r) => r.kinds.join(", "),
                        dim: true,
                        share: 2,
                    },
                    {
                        key: "factions",
                        label: l10n.t("Affiliation"),
                        cell: (r) => (r.factions ?? []).join(", "),
                        text: (r) => (r.factions ?? []).join(", "),
                        dim: true,
                        share: 2,
                    },
                    {
                        key: "origin",
                        label: l10n.t("Origin"),
                        share: 3,
                        text: (r) =>
                            originLabel(r.origin, r.originName, layers),
                        cell: (r) => (
                            <>
                                {originLabel(r.origin, r.originName, layers)}
                                {r.overrides.length > 0 && (
                                    <span className="tag outline">
                                        {l10n.t(
                                            "Overrides - {0}",
                                            originLabel(
                                                r.overrides[0],
                                                null,
                                                layers,
                                            ),
                                        )}
                                    </span>
                                )}
                            </>
                        ),
                    },
                ] satisfies DataColumn<SymbolRow>[]
            )
                .filter((c) => columnKeys.includes(c.key))
                .sort(
                    (a, b) =>
                        columnKeys.indexOf(a.key) - columnKeys.indexOf(b.key),
                )}
            rows={rows}
            rowKey={(r) => r.id}
            virtual={{ rowHeight: ROW_HEIGHT }}
            selected={selectedId}
            sight={sightId}
            onSighted={onSighted}
            sortable={columnKeys}
            sort={sort}
            onSort={onSort}
            layout={layout}
            onResize={onResize}
            onMove={onMove}
            filter={filter}
            inert={rowInertReason}
            onSelect={onSelect}
            onOpen={(r) => onAct("open", r)}
            onMenu={onMenu}
            onRest={rest}
            actions={(r, index, copy) => (
                <RowActions
                    row={r}
                    result={nodeOf(r)}
                    onAct={(action) => onAct(action, r)}
                    onMore={(x, y) => onMenu(x, y, r, index, copy())}
                />
            )}
            empty={loading ? l10n.t("Loading...") : l10n.t("Nothing matches")}
            foot={
                <>
                    <span>
                        {footLabel(rows.length, loaded, total, filtered)}
                    </span>
                    <span className="foot-tools">
                        <IconButton
                            icon="clearFilter"
                            title={l10n.t("Clear the column filters")}
                            disabled={!filtered}
                            disabledReason={l10n.t(
                                "Clear the column filters - no column filters are set",
                            )}
                            onClick={onClearFilters}
                        />
                        {/* Hidden, not disabled: by the setting, loading in steps is off altogether. */}
                        {!whole && (
                            <>
                                <Button
                                    compact
                                    disabled={loaded >= total || loading}
                                    disabledReason={
                                        loading
                                            ? l10n.t("Loading...")
                                            : l10n.t("Everything is loaded")
                                    }
                                    onClick={onMore}
                                >
                                    {l10n.t("Load more")}
                                </Button>
                                <Button
                                    compact
                                    disabled={loaded >= total || loading}
                                    disabledReason={
                                        loading
                                            ? l10n.t("Loading...")
                                            : l10n.t("Everything is loaded")
                                    }
                                    onClick={onAll}
                                >
                                    {l10n.t("Load all")}
                                </Button>
                            </>
                        )}
                    </span>
                    {search}
                </>
            }
        />
    );
}

/**
 * A row's icons: go to definition and what the entry offers, disabled ones saying why, then the
 * whole menu. Drawn once the server has opened the entry, which resting on the row asks for.
 */
function RowActions({
    row,
    result,
    onAct,
    onMore,
}: {
    row: SymbolRow;
    result: GetSymbolNodeResult | undefined;
    onAct: (action: string) => void;
    onMore: (x: number, y: number) => void;
}): React.JSX.Element | null {
    if (!row.page || !result) {
        return null;
    }
    return (
        <>
            {actionItems(result.actions)
                .filter((c) => c.action !== "copyName")
                .map((c) => (
                    <IconButton
                        key={c.action}
                        icon={ACTION_ICONS[c.action] ?? "open"}
                        title={c.label}
                        disabled={c.disabled}
                        disabledReason={`${c.label} - ${c.reason ?? ""}`}
                        onClick={(e) => {
                            e.stopPropagation();
                            onAct(c.action);
                        }}
                    />
                ))}
            <IconButton
                icon="moreActions"
                title={l10n.t("More actions")}
                onClick={(e) => {
                    e.stopPropagation();
                    const box = e.currentTarget.getBoundingClientRect();
                    onMore(box.left, box.bottom);
                }}
            />
        </>
    );
}

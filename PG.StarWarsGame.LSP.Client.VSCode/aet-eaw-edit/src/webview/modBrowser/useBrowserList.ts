// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The Mod Browser's lists: the one the table shows, every list's loaded rows - the rail draws a
// list's children from them - and each list's search, sort and column filters.

import { useCallback, useEffect, useRef, useState } from "react";
import {
    GET_SYMBOL_PAGE,
    GetSymbolOutlineResult,
    GetSymbolPageParams,
    SymbolFactionCount,
    SymbolKindCount,
    SymbolRow,
} from "../../protocol/modBrowser";
import {
    ColumnFilters,
    filterActive,
    nextOffset,
    NO_COLUMN_FILTERS,
    NO_FILTER,
    ORIGIN_PIN_PATH,
    KINDS_PIN_PATH,
    FACTIONS_PIN_PATH,
    originsOfPin,
    pinnedOrigins,
    restingFilter,
    restsAt,
    sameId,
    SearchFilter,
} from "../modBrowserModel";
import { DEFAULT_MAX_ROWS } from "../../shared/modBrowserRows";
import { LIST_SEARCH_DEBOUNCE_MS } from "../shared/useDebounced";
import type { SortState } from "../shared/tableSort";
import type { ViewPins } from "../shared/viewPins";
import { request } from "./host";
import {
    type ListNode,
    type Loaded,
    pageRequest,
    pathOfList,
} from "./railModel";

export function useBrowserList({
    pins,
    layers,
    refreshed,
}: {
    /**
     * The pills' pins, as the project's view state keeps them (#381): the Origin pill's projects by
     * name, the Behaves like pill's kinds, the Affiliation pill's factions (#286). Every list without
     * a pick of its own starts at them.
     */
    pins: ViewPins;
    layers: GetSymbolOutlineResult["layers"];
    /** Bumped when the index or the setting changed: the table's list is loaded again. */
    refreshed: number;
}) {
    const originPin = pins.at(ORIGIN_PIN_PATH);
    const kindsPin = pins.at(KINDS_PIN_PATH);
    const factionsPin = pins.at(FACTIONS_PIN_PATH);
    /** The list the table's tab shows. */
    const [list, setList] = useState<ListNode | null>(null);
    /**
     * Every list's loaded rows, the table's among them. The rail draws a list's children from here,
     * so a list keeps its rows - searched and paged as the table left them - after the table moves
     * on to one of its entries or their relations.
     */
    const [loaded, setLoaded] = useState<Record<string, Loaded>>({});
    const [kinds, setKinds] = useState<SymbolKindCount[]>([]);
    const [factions, setFactions] = useState<SymbolFactionCount[]>([]);
    const [loading, setLoading] = useState(false);
    /**
     * Each list's search, by its key: going back to a list finds it as it was left, with the same
     * rows the rail draws for it.
     */
    const [filters, setFilters] = useState<Record<string, SearchFilter>>({});
    /** A list's pattern as typed, by its key, until the typing settles and it is the search's. */
    const [drafts, setDrafts] = useState<Record<string, string>>({});
    const typing = useRef(new Map<string, number>());
    /** Each table's column filters, by its list's key: over the rows it has loaded (#387). */
    const [columnFilters, setColumnFilters] = useState<
        Record<string, ColumnFilters>
    >({});
    const [searchOpen, setSearchOpen] = useState(false);
    /** The last request for each list's rows, by its key: an answer overtaken by another is dropped. */
    const asked = useRef(new Map<string, number>());
    /** The list the table shows, by its key: what another list's answer must not touch. */
    const shownList = useRef<string | null>(null);
    /**
     * How many rows a list opens with and one request asks for, as the setting says; null loads every
     * list whole (#378).
     */
    const [maxRows, setMaxRows] = useState<number | null>(DEFAULT_MAX_ROWS);
    /** It as a request's limit, which a list loaded whole goes without. */
    const limit = useRef<number>(undefined);
    limit.current = maxRows ?? undefined;
    /**
     * The most rows each list has had loaded, by its key: a search that holds fewer takes rows away, and
     * once it is cleared they are loaded again (#379).
     */
    const mostRows = useRef(new Map<string, number>());
    /** Set by a changed setting: the next load starts over at the new number instead of keeping the rows (#379). */
    const startOver = useRef(false);
    /** Each list's sort, by its key, as its header was last clicked; sorted on the server. */
    const [sorts, setSorts] = useState<Record<string, SortState>>({});
    /** Bumped when a table's columns are sized or moved: the layout is read from the size store. */
    const [, setColumnsMoved] = useState(0);

    shownList.current = list?.key ?? null;

    /** The pinned origins, as the pill's values; null while nothing is pinned. */
    const originsPinned = originsOfPin(originPin, layers);
    /** The search a list without one of its own is at, and the plate's reset goes back to. */
    const restingOf = (node: ListNode | null): SearchFilter =>
        restsAt(
            restingFilter(originsPinned, kindsPin, factionsPin),
            node?.parent !== undefined,
        );
    const resting = restingOf(list);
    const filter = (list && filters[list.key]) ?? resting;
    const sort = list ? sorts[list.key] : undefined;
    const columnFilter = (list && columnFilters[list.key]) ?? NO_COLUMN_FILTERS;
    // What the search asks the server for; the mode is no part of it without a pattern.
    const searched = JSON.stringify([
        filter.query,
        filter.query === "" ? "" : filter.mode,
        filter.kinds,
        filter.factions,
        filter.origins,
    ]);

    const load = useCallback(
        /** Loads a page from `offset`, and on page by page until `upTo` rows are there: no end for Load all. */
        async (
            node: ListNode,
            applied: SearchFilter,
            sorted: SortState | undefined,
            offset: number,
            upTo = 0,
        ) => {
            setLoading(true);
            const turn = (asked.current.get(node.key) ?? 0) + 1;
            asked.current.set(node.key, turn);
            let at: number | null = offset;
            while (at !== null) {
                const from: number = at;
                const result = await request(
                    GET_SYMBOL_PAGE,
                    pageRequest(node, applied, sorted, limit.current, from),
                );
                // The search, the sort or the index has moved on while this was on its way.
                if (asked.current.get(node.key) !== turn) {
                    return;
                }
                const rows = result?.rows ?? [];
                const total = result?.total ?? 0;
                mostRows.current.set(
                    node.key,
                    Math.max(
                        mostRows.current.get(node.key) ?? 0,
                        from + rows.length,
                    ),
                );
                setLoaded((known) => ({
                    ...known,
                    [node.key]: {
                        rows:
                            from === 0
                                ? rows
                                : [...(known[node.key]?.rows ?? []), ...rows],
                        total,
                    },
                }));
                // Another list is on the table: the kinds, the factions and the waiting are its own,
                // and what is left of this one is not asked for.
                if (shownList.current !== node.key) {
                    return;
                }
                setKinds(result?.kinds ?? []);
                setFactions(result?.factions ?? []);
                at = nextOffset(from, rows.length, total, upTo);
            }
            setLoading(false);
        },
        [],
    );

    useEffect(() => {
        if (list !== null) {
            // As many rows as the list ever had come back, those Load more added included, unless the
            // setting changed (#379).
            if (startOver.current) {
                mostRows.current.clear();
                startOver.current = false;
            }
            const keep = mostRows.current.get(list.key) ?? 0;
            void load(list, filter, sort, 0, keep);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- The list by its key and the filter by what it asks the server for: a new object for the same list must not reload it.
    }, [list?.key, searched, sort, refreshed, load]);

    const shownOf = (node: ListNode): Loaded =>
        loaded[node.key] ?? { rows: [], total: 0 };
    const { rows, total } = list ? shownOf(list) : { rows: [], total: 0 };

    const moreOf = (node: ListNode): number => {
        const shown = shownOf(node);
        return Math.max(0, shown.total - shown.rows.length);
    };

    /** A list's pattern as typed is dropped: what is shown is its search's. */
    const dropDraft = (key: string): void => {
        window.clearTimeout(typing.current.get(key));
        typing.current.delete(key);
        setDrafts((known) => {
            const rest = { ...known };
            delete rest[key];
            return rest;
        });
    };

    const fetchList = async (node: ListNode, again = false): Promise<void> => {
        if (loaded[node.key] && !again) {
            return;
        }
        const result = await request(
            GET_SYMBOL_PAGE,
            pageRequest(
                node,
                filters[node.key] ?? restingOf(node),
                sorts[node.key],
                limit.current,
            ),
        );
        setLoaded((known) => ({
            ...known,
            [node.key]: {
                rows: result?.rows ?? [],
                total: result?.total ?? 0,
            },
        }));
    };

    /**
     * A row of a list by its id, with the rows it was found among loaded as the list's (#386). A long
     * list at the top is searched for it by name, as a reader would, and keeps that search.
     */
    const rowOf = async (
        node: ListNode,
        id: string,
    ): Promise<SymbolRow | undefined> => {
        const asked: GetSymbolPageParams = {
            page: node.page,
            parent: node.parent,
            path: pathOfList(node),
            limit: limit.current,
        };
        let result = await request(GET_SYMBOL_PAGE, asked);
        let row = result?.rows.find((r) => sameId(r.id, id));
        if (row === undefined && result !== null && node.parent === undefined) {
            const searched: SearchFilter = { ...NO_FILTER, query: id };
            result = await request(GET_SYMBOL_PAGE, { ...asked, query: id });
            row = result?.rows.find((r) => sameId(r.id, id));
            if (row !== undefined) {
                setFilters((known) => ({ ...known, [node.key]: searched }));
                dropDraft(node.key);
            }
        } else if (
            row !== undefined &&
            filterActive(filters[node.key] ?? restingOf(node))
        ) {
            // Found among all the rows: a search left on the list, or the pin, would list others.
            setFilters((known) => ({ ...known, [node.key]: NO_FILTER }));
            dropDraft(node.key);
        }
        if (row !== undefined && result) {
            const found = result;
            // A column filter would hide the entry gone to.
            setColumnFilters((known) => ({
                ...known,
                [node.key]: NO_COLUMN_FILTERS,
            }));
            setLoaded((known) => ({
                ...known,
                [node.key]: { rows: found.rows, total: found.total },
            }));
        }
        return row;
    };

    // The table's search and columns: drawn only once a list is on the table.

    /** The list's search, changed: the server is asked again. */
    const applySearch = (key: string, patch: Partial<SearchFilter>): void =>
        setFilters((known) => ({
            ...known,
            [key]: { ...(known[key] ?? resting), ...patch },
        }));

    /** The pattern as typed, and the search's once the typing settles. */
    const typePattern = (query: string): void => {
        if (list === null) {
            return;
        }
        const { key } = list;
        dropDraft(key);
        setDrafts((known) => ({ ...known, [key]: query }));
        typing.current.set(
            key,
            window.setTimeout(() => {
                applySearch(key, { query });
                dropDraft(key);
            }, LIST_SEARCH_DEBOUNCE_MS),
        );
    };

    /** The list's search back to where it rests: nothing, or the pin. The mode stays: it narrows nothing by itself. */
    const resetSearch = (): void => {
        if (list === null) {
            return;
        }
        dropDraft(list.key);
        applySearch(list.key, { ...resting, mode: filter.mode });
    };

    /** Keeps the list's origins as the project's pin, or lets the pin go and the list with it (#381). */
    const setPin = (origins: readonly string[] | null): void => {
        const values = origins === null ? null : pinnedOrigins(origins, layers);
        if (origins === null && list !== null) {
            applySearch(list.key, { origins: [] });
        }
        pins.set(ORIGIN_PIN_PATH, values);
    };

    /** Keeps the list's kinds as the project's pin, or lets the pin go and the list with it (#381). */
    const setKindsPin = (picked: readonly string[] | null): void => {
        if (picked === null && list !== null) {
            applySearch(list.key, { kinds: [] });
        }
        pins.set(KINDS_PIN_PATH, picked);
    };

    /** Keeps the list's factions as the project's pin, or lets the pin go and the list with it (#286). */
    const setFactionsPin = (picked: readonly string[] | null): void => {
        if (picked === null && list !== null) {
            applySearch(list.key, { factions: [] });
        }
        pins.set(FACTIONS_PIN_PATH, picked);
    };

    const applyColumnFilters = (next: ColumnFilters): void => {
        if (list !== null) {
            const { key } = list;
            setColumnFilters((known) => ({ ...known, [key]: next }));
        }
    };

    /** The column the list is sorted by, as its header was clicked; none takes the sort away. */
    const sortBy = (next: SortState | null): void => {
        if (list === null) {
            return;
        }
        const { key } = list;
        setSorts((known) => {
            const rest = { ...known };
            delete rest[key];
            return next ? { ...rest, [key]: next } : rest;
        });
    };

    /** A table's columns were sized or moved: the layout is read again from the size store. */
    const columnsMoved = (): void => setColumnsMoved((n) => n + 1);

    /** The setting changed: what is loaded next starts over at the new number (#379). */
    const restartRows = (): void => {
        startOver.current = true;
    };

    /** Another outline: no list is shown, and every list's rows and search are let go. */
    const reset = (): void => {
        setList(null);
        setLoaded({});
        setFilters({});
        setColumnFilters({});
        setSorts({});
        setDrafts({});
        typing.current.forEach((timer) => window.clearTimeout(timer));
        typing.current.clear();
        mostRows.current.clear();
    };

    return {
        list,
        setList,
        loaded,
        setLoaded,
        shownOf,
        moreOf,
        rows,
        total,
        kinds,
        factions,
        loading,
        filter,
        resting,
        sort,
        columnFilter,
        drafts,
        searchOpen,
        setSearchOpen,
        maxRows,
        setMaxRows,
        restartRows,
        originsPinned,
        kindsPin,
        factionsPin,
        load,
        fetchList,
        rowOf,
        applySearch,
        typePattern,
        resetSearch,
        setPin,
        setKindsPin,
        setFactionsPin,
        applyColumnFilters,
        sortBy,
        columnsMoved,
        reset,
    };
}

/** The Mod Browser's lists, as the page reads them. */
export type BrowserLists = ReturnType<typeof useBrowserList>;

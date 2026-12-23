// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The Mod Browser's rail, as VS Code's tree: the recursive tree of lists and entries, what of it is
// unfolded and selected, the row the keys are on and the levels it pins, and the entries the server
// opened for it.

import * as l10n from "@vscode/l10n";
import { useEffect, useRef, useState } from "react";
import {
    GET_SYMBOL_NODE,
    GetSymbolNodeResult,
    SymbolRelation,
    SymbolRow,
} from "../../protocol/modBrowser";
import {
    arrangeGroups,
    groupIcon,
    groupSummary,
    isGenericRelation,
    listedInPlace,
    pinnedLevels,
    pinnedTop,
    RAIL_ROOM,
    railRelations,
    railStarts,
    rowInertReason,
    sameId,
    ungroupedLabel,
    walkRail,
} from "../modBrowserModel";
import { readPanelSize, writePanelSize } from "../../shared/panelLayout";
import { treeStep } from "../shared/rovingFocus";
import { useEdgeResize } from "../shared/useEdgeResize";
import { request } from "./host";
import {
    entryOf,
    type EntryNode,
    foldKey,
    type FoldNode,
    groupKey,
    type GroupNode,
    type ListNode,
    onlyFolds,
    pathOf,
    type RailItem,
    type RailNode,
    type RailRow,
    railRowSpan,
    relationOf,
    ungroupedKey,
} from "./railModel";
import type { BrowserLists } from "./useBrowserList";

/** The rail's remembered width, as every panel keeps its own. */
const RAIL_WIDTH_KEY = "modBrowser.rail";

/** What the page does when the rail chooses a row: the rail selects and opens through it. */
export interface RailMoves {
    select: (node: RailNode) => void;
    openEntry: (node: EntryNode) => Promise<void>;
    /** The table's tab shows a list, with the search that list was left with. */
    showList: (list: ListNode) => void;
}

export function useBrowserRail({
    tops,
    listed,
    lists,
    later,
}: {
    /** The outline's lists, the rail's top level. */
    tops: ListNode[];
    /** Whether something is listed: the rail is drawn from then on. */
    listed: boolean;
    lists: BrowserLists;
    /** The page's moves, declared after the rail and read when a row is chosen. */
    later: () => RailMoves;
}) {
    /** What is selected - in the rail and, when it is one of its rows, in the table. */
    const [current, setCurrent] = useState<RailNode | null>(null);
    const [expanded, setExpanded] = useState<Set<string>>(new Set());
    const [nodes, setNodes] = useState<Record<string, GetSymbolNodeResult>>({});
    /** The entries being asked for, by key: a second ask for one waits on the first. */
    const asking = useRef(
        new Map<string, Promise<GetSymbolNodeResult | null>>(),
    );
    /** The rail row the keys act on, as VS Code's tree focuses one; the selection follows it. */
    const [focusKey, setFocusKey] = useState<string | null>(null);
    const railRef = useRef<HTMLElement>(null);
    /** How many levels of the topmost row's path the rail pins, by its height. */
    const [pinned, setPinned] = useState(0);
    /** The node to be brought into sight once the rail lists it, by its key. */
    const [revealing, setRevealing] = useState<string | null>(null);
    /** The rail's visible rows, as they were last drawn. */
    const shownRows = useRef<RailRow[]>([]);
    // The rail is dragged by its right edge, and its width is kept.
    const railWidth = useEdgeResize(
        readPanelSize(RAIL_WIDTH_KEY, 260),
        160,
        640,
        "e",
        (width) => writePanelSize(RAIL_WIDTH_KEY, width),
    );
    const { shownOf, moreOf } = lists;

    /**
     * Scrolls the rail until a row stands in its own place in sight, below what is pinned above it. From
     * under the pinned rows (`above`), from past either edge (`nearest`), or into the middle where it is
     * past one (`centre`). By where the rail's styles place the row: it need not be drawn.
     */
    const bringIntoSight = (
        index: number,
        depth: number,
        from: "above" | "nearest" | "centre",
    ): void => {
        const rail = railRef.current;
        const shown = shownRows.current;
        if (!rail || index < 0 || index >= shown.length) {
            return;
        }
        const spans = shown.map(railRowSpan);
        // Its own place, not where it is pinned.
        const top = railStarts(spans, RAIL_ROOM)[index] - rail.scrollTop;
        const first = pinnedTop(Math.min(depth, pinned));
        const last = rail.clientHeight - spans[index].height;
        if (top >= first && (top <= last || from === "above")) {
            return;
        }
        rail.scrollTop +=
            top - (from === "centre" ? last / 2 : top < first ? first : last);
    };

    // The rail is there once something is listed, and pins as many levels as its height has room for.
    useEffect(() => {
        const rail = railRef.current;
        if (!rail || typeof ResizeObserver === "undefined") {
            return;
        }
        const observer = new ResizeObserver(() =>
            setPinned(pinnedLevels(rail.clientHeight)),
        );
        observer.observe(rail);
        return () => observer.disconnect();
    }, [listed]);

    // What led to the node is loaded as it unfolds, so the row may come some renders later.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Looked for after every render until the row is there; finding it ends the search, so it cannot chain.
    useEffect(() => {
        const index = shownRows.current.findIndex((r) => r.key === revealing);
        if (revealing === null || index < 0) {
            return;
        }
        setRevealing(null);
        bringIntoSight(index, shownRows.current[index].depth, "centre");
    });

    /**
     * A part of an entry in its relation's place: its one entry, named for what it is to its owner,
     * once it is loaded. Until then, and for a part with nothing in it, the relation itself.
     */
    const partOr = (relation: ListNode): RailNode => {
        const row = relation.part ? shownOf(relation).rows[0] : undefined;
        return row
            ? { ...entryOf(relation, row), as: relation.label }
            : relation;
    };

    const childrenOf = (node: RailItem): RailItem[] => {
        if (node.kind === "group") {
            return node.rows.map((row) => entryOf(node.list, row));
        }
        // What a relation listed in place holds is the entry's own: its rows come first, with no
        // node of the relation between. Until they are loaded, and for what is left once more rows
        // exist than the rail holds, the relation's own node stands.
        const held = (entry: EntryNode, relations: SymbolRelation[]) =>
            relations.flatMap((r): RailItem[] => {
                const relation = relationOf(entry, r);
                if (!listedInPlace(r) || !lists.loaded[relation.key]) {
                    return [partOr(relation)];
                }
                const rows = shownOf(relation).rows.map((row) =>
                    entryOf(relation, row),
                );
                return moreOf(relation) > 0 ? [...rows, relation] : rows;
            });
        if (node.kind === "fold") {
            return held(node.entry, node.relations);
        }
        if (node.kind === "entry") {
            // The entry's dossier first; what every entry has, folded into Relations, last.
            const { dossier, relations, count } = railRelations(
                nodes[node.key]?.relations ?? [],
            );
            const fold: FoldNode[] =
                relations.length > 0
                    ? [
                          {
                              kind: "fold",
                              key: foldKey(node),
                              label: l10n.t("Relations"),
                              count,
                              entry: node,
                              relations,
                          },
                      ]
                    : [];
            return [...held(node, dossier), ...fold];
        }
        // A list whose rows come in groups lists the groups, each with its rows beneath it. The
        // rows of no group stay at the list's own level, unless the list gives them a node of
        // their own - the campaigns of no campaign set.
        const shown = shownOf(node).rows;
        const groups = arrangeGroups(node.page, node.parent?.relation, shown);
        const ungrouped = ungroupedLabel(node.page, node.parent?.relation);
        const groupOf = (
            key: string,
            label: string,
            members: SymbolRow[],
            /** Whether the group is a named one; false for the rows of no group. */
            named: boolean,
        ): GroupNode => ({
            kind: "group",
            key,
            label,
            count: members.length,
            summary: groupSummary(
                node.page,
                node.parent?.relation,
                members,
                named,
            ),
            title: named ? undefined : l10n.t("No Campaign_Set"),
            named,
            icon: groupIcon(node.page, node.parent?.relation, named),
            list: node,
            rows: members,
        });
        return groups.length === 0
            ? shown.map((row) => entryOf(node, row))
            : groups.flatMap((group): RailItem[] =>
                  group.name !== null
                      ? [
                            groupOf(
                                groupKey(node, group.name),
                                group.name,
                                group.rows,
                                true,
                            ),
                        ]
                      : ungrouped === undefined
                        ? group.rows.map((row) => entryOf(node, row))
                        : [
                              groupOf(
                                  ungroupedKey(node),
                                  ungrouped,
                                  group.rows,
                                  false,
                              ),
                          ],
              );
    };

    /** The entry opened on the server - its relations and actions - asked for once per path. */
    const fetchNode = async (
        node: EntryNode,
        again = false,
    ): Promise<GetSymbolNodeResult | null> => {
        if (!node.row.page) {
            return null;
        }
        const known = nodes[node.key];
        if (known && !again) {
            return known;
        }
        const flying = asking.current.get(node.key);
        if (flying && !again) {
            return flying;
        }
        const asked = (async () => {
            const result = await request(GET_SYMBOL_NODE, {
                page: node.page,
                id: node.row.id,
                path: pathOf(node),
            });
            if (result) {
                setNodes((known) => ({ ...known, [node.key]: result }));
                // A part stands in its relation's place, and so do the rows of a relation listed in
                // place: both are asked for with their owner.
                for (const relation of result.relations) {
                    if (
                        (relation.part && relation.count) ||
                        listedInPlace(relation)
                    ) {
                        void lists.fetchList(relationOf(node, relation), again);
                    }
                }
            }
            return result;
        })();
        asking.current.set(node.key, asked);
        const answered = () => {
            if (asking.current.get(node.key) === asked) {
                asking.current.delete(node.key);
            }
        };
        asked.then(answered, answered);
        return asked;
    };

    const expand = (node: { key: string }, open: boolean) =>
        setExpanded((keys) => {
            const next = new Set(keys);
            if (open) {
                next.add(node.key);
            } else {
                next.delete(node.key);
            }
            return next;
        });

    const toggle = (node: RailItem) => {
        const open = !expanded.has(node.key);
        expand(node, open);
        if (open && node.kind === "entry") {
            void fetchNode(node);
        } else if (open && node.kind === "list") {
            void lists.fetchList(node);
        }
    };

    /**
     * Goes to a node in the rail: what led to it unfolds, and it is selected and brought into sight.
     * The page keeps what it shows.
     */
    const revealInTree = async (node: RailNode): Promise<void> => {
        for (const [at, step] of node.trail.entries()) {
            const next = node.trail[at + 1] ?? node;
            if (step.kind === "entry") {
                await fetchNode(step);
                if (
                    next.kind === "list" &&
                    next.parent &&
                    isGenericRelation(next.parent.relation)
                ) {
                    expand({ key: foldKey(step) }, true);
                }
            } else if (next.kind === "entry") {
                const { row } = next;
                if (!shownOf(step).rows.some((r) => sameId(r.id, row.id))) {
                    await lists.rowOf(step, row.id);
                }
                expand(
                    {
                        key: row.group
                            ? groupKey(step, row.group)
                            : ungroupedKey(step),
                    },
                    true,
                );
            }
            expand(step, true);
        }
        setCurrent(node);
        setFocusKey(node.key);
        setRevealing(node.key);
    };

    // Its visible rows in order, one of them focused, keys moving the focus and the selection with
    // it. It stops at its depth limit: the tree is recursive.
    const rows: RailRow[] = walkRail<RailItem>(tops, {
        isOpen: (node) => expanded.has(node.key),
        // A group is never without rows: it is there because rows are listed under it.
        isInert: (node) =>
            node.kind === "entry"
                ? rowInertReason(node.row) !== undefined
                : node.kind === "list" && node.count === 0,
        children: childrenOf,
        more: (node) => (node.kind === "list" ? moreOf(node) : 0),
    }).map((row) => ({
        ...row,
        key: row.more === undefined ? row.node.key : `${row.node.key}\nmore`,
    }));
    // As drawn: nothing is, until something is listed.
    if (listed) {
        shownRows.current = rows;
    }
    const expandable = (row: RailRow): boolean =>
        row.more === undefined && !row.inert && !row.atLimit;
    const focused =
        rows.find((row) => row.key === focusKey) ??
        rows.find((row) => row.key === current?.key) ??
        rows[0];

    /** A pinned row, gone to its own place: what folds beneath it leaves the rail there. */
    const unpin = (row: RailRow): void => {
        if (row.open && row.depth < pinned) {
            bringIntoSight(rows.indexOf(row), row.depth, "above");
        }
    };

    /** A row chosen: a list shows in the table - the more row its own list - and an entry is selected. */
    const chooseRow = (row: RailRow): void => {
        setFocusKey(row.key);
        setRevealing(null);
        unpin(row);
        if (onlyFolds(row.node)) {
            // A group and the Relations fold have no page to show: choosing one folds or unfolds it.
            toggle(row.node);
        } else if (!row.inert) {
            later().select(row.node);
        }
    };

    /**
     * A row the keys moved to: the selection follows, as in VS Code's tree, but walking past a list
     * shows it without unfolding it, and the more row waits for Enter.
     */
    const focusRow = (row: RailRow): void => {
        setFocusKey(row.key);
        if (row.inert || row.more !== undefined || onlyFolds(row.node)) {
            return;
        }
        if (row.node.kind === "list") {
            later().showList(row.node);
            setCurrent(row.node);
        } else {
            later().select(row.node);
        }
    };

    const onRailKey = (e: React.KeyboardEvent): void => {
        const at = rows.indexOf(focused);
        if (at < 0) {
            return;
        }
        const node = focused.node;
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (e.key === "Enter" && node.kind === "entry" && !focused.more) {
                // Enter opens; a click and the space bar only select.
                void later().openEntry(node);
            } else {
                chooseRow(focused);
            }
            return;
        }
        const page = Math.max(
            1,
            Math.floor((railRef.current?.clientHeight ?? 240) / 24) - 1,
        );
        const step = treeStep(
            rows.map((row) => ({
                depth: row.depth,
                expandable: expandable(row),
                expanded: row.open,
            })),
            at,
            e.key,
            page,
        );
        if (step === undefined) {
            return;
        }
        e.preventDefault();
        if ("to" in step) {
            focusRow(rows[step.to]);
            bringIntoSight(step.to, rows[step.to].depth, "nearest");
            // A row out of view is drawn once it is the one the keys are on.
            const focus = (): boolean => {
                const row = railRef.current?.querySelector<HTMLElement>(
                    `[data-index="${step.to}"]`,
                );
                row?.focus({ preventScroll: true });
                return row !== null && row !== undefined;
            };
            if (!focus()) {
                window.setTimeout(focus, 0);
            }
        } else {
            unpin(focused);
            toggle(node);
        }
    };

    /** Another outline: nothing is selected, unfolded or opened. */
    const reset = (): void => {
        setCurrent(null);
        setExpanded(new Set());
        setNodes({});
        asking.current.clear();
    };

    return {
        current,
        setCurrent,
        setExpanded,
        nodes,
        setNodes,
        railRef,
        railWidth,
        pinned,
        rows,
        shownRows,
        focused,
        setFocusKey,
        expandable,
        fetchNode,
        expand,
        toggle,
        revealInTree,
        unpin,
        chooseRow,
        onRailKey,
        reset,
    };
}

/** The Mod Browser's rail, as the page reads it. */
export type BrowserRail = ReturnType<typeof useBrowserRail>;

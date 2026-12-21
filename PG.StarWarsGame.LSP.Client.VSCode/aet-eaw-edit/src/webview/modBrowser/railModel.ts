// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The Mod Browser's rail as data: its lists, entries, groups and folds, the keys and names they go by,
// the paths they stand for, and what a list's rows are asked for with.

import {
    GetSymbolPageParams,
    SymbolParent,
    SymbolRelation,
    SymbolRow,
    SymbolStep,
} from "../../protocol/modBrowser";
import {
    listKind,
    pageIcon,
    pathAbove,
    railEntryName,
    railEntryTitle,
    railSpan,
    type RailSpan,
    relationIcon,
    relationLabel,
    roleIcon,
    SearchFilter,
    storyEntryIcon,
} from "../modBrowserModel";
import { IconName } from "../shared/Icon";
import type { SortState } from "../shared/tableSort";

// ── the tree ───────────────────────────────────────────────────────────────

/** A list: one of the outline's, or one relation of an entry. */
export interface ListNode {
    kind: "list";
    /** The node's path in the rail, unique even when one entry is reached by two paths. */
    key: string;
    page: string;
    parent?: SymbolParent;
    label: string;
    count?: number | null;
    reason?: string | null;
    /**
     * A relation's role (#497): a page of its entry's dossier, or a reference, whose rows are each
     * the root of a dossier of their own. None for a list of an outline.
     */
    role?: string | null;
    /** The list a relation's rows are rows of (#497); none for rows of several kinds or an outline's list. */
    lists?: string | null;
    /** A relation that is a part of its entry: its one row stands in its place in the rail. */
    part?: boolean;
    trail: RailNode[];
}

/** An entry of a list. */
export interface EntryNode {
    kind: "entry";
    key: string;
    page: string;
    row: SymbolRow;
    /** What the rail names a part of an entry by: what it is to that entry - its story - not its own name. */
    as?: string;
    trail: RailNode[];
}

export type RailNode = ListNode | EntryNode;

/**
 * A group of a list's rows (#497): a campaign set. It folds and nothing else - it has no page of
 * its own, and is no step of a path or of the breadcrumb.
 */
export interface GroupNode {
    kind: "group";
    key: string;
    label: string;
    count: number;
    /** What the group says in place of its count: a campaign set by what it holds. */
    summary?: string;
    /** What the group hints at: why the campaigns of no set are listed together. */
    title?: string;
    /** Whether the group is a named one; false for the rows of no group. */
    named: boolean;
    /** The group's picture: a campaign set is a folder, any other a grouping of rows. */
    icon: IconName;
    list: ListNode;
    rows: SymbolRow[];
}

/**
 * An entry's generic relations (#497) - what refers to it, loads it or is replaced by it - folded
 * into one node after its dossier. Like a group it folds and nothing else, and is no step of a path.
 */
export interface FoldNode {
    kind: "fold";
    key: string;
    label: string;
    /** The entries its relations hold; null while one of them is not counted yet. */
    count: number | null;
    entry: EntryNode;
    relations: SymbolRelation[];
}

/** Anything the rail draws a row for. */
export type RailItem = RailNode | GroupNode | FoldNode;

/** A node that only folds: it has no page, and choosing it folds or unfolds it. */
export function onlyFolds(node: RailItem): node is GroupNode | FoldNode {
    return node.kind === "group" || node.kind === "fold";
}

export function groupKey(list: ListNode, group: string): string {
    return `${list.key}\ngroup:${group}`;
}

/** The node of the rows of no group, for a list that gives them one. */
export function ungroupedKey(list: ListNode): string {
    return `${list.key}\nungrouped`;
}

export function foldKey(entry: EntryNode): string {
    return `${entry.key}\nrelations`;
}

/** One list's loaded rows, as the rail shows them. */
export interface Loaded {
    rows: SymbolRow[];
    total: number;
}

export function entryOf(list: ListNode, row: SymbolRow): EntryNode {
    return {
        kind: "entry",
        key: `${list.key}\n${row.id}`,
        page: row.page ?? list.page,
        row,
        trail: [...list.trail, list],
    };
}

export function relationOf(
    entry: EntryNode,
    relation: SymbolRelation,
): ListNode {
    return {
        kind: "list",
        key: `${entry.key}\n${relation.relation}`,
        page: entry.page,
        parent: {
            page: entry.page,
            id: entry.row.id,
            relation: relation.relation,
        },
        label: relationLabel(relation.relation),
        count: relation.count,
        reason: relation.reason,
        role: relation.role,
        lists: relation.lists,
        part: relation.part ?? false,
        trail: [...entry.trail, entry],
    };
}

export function nodeName(node: RailNode): string {
    return node.kind === "entry" ? node.row.name : node.label;
}

/**
 * A row's name in the rail, and what stands beside it: a part by what it is to its entry, a
 * campaign under its set by the faction it is played as, anything else by its own name.
 */
export function railName(node: RailItem): { label: string; aside?: string } {
    if (node.kind !== "entry") {
        return { label: node.label };
    }
    return node.as
        ? { label: node.as }
        : railEntryName(node.row, relationOfEntry(node));
}

/** The relation an entry is a row of; none for a row of an outline's list. */
export function relationOfEntry(node: EntryNode): string | undefined {
    const home = node.trail[node.trail.length - 1];
    return home?.kind === "list" ? home.parent?.relation : undefined;
}

/** What a rail row hints at beyond what it shows: who plays a story's faction, and its manifest. */
export function railTitle(node: RailItem): string | undefined {
    if (node.kind === "group") {
        return node.title;
    }
    if (node.kind !== "entry") {
        return undefined;
    }
    return railEntryTitle(node.row, relationOfEntry(node));
}

/** The entries above an entry in its dossier, as it is asked for with; none for a root. */
export function pathOf(node: EntryNode): SymbolStep[] | undefined {
    const path = pathAbove(node.trail);
    return path.length > 0 ? path : undefined;
}

/** The entries above the entry a relation is of; none for a list of an outline or a root's relation. */
export function pathOfList(node: ListNode): SymbolStep[] | undefined {
    const path = node.parent ? pathAbove(node.trail.slice(0, -1)) : [];
    return path.length > 0 ? path : undefined;
}

/** The kind a list's rows are of (#497): what its columns and their arrangement are kept by. */
export function kindOf(list: ListNode): string {
    return listKind(list.page, list.parent?.relation, list.lists);
}

/** Any number of picks, with one put in or taken out. */
export function toggled(values: readonly string[], value: string): string[] {
    return values.includes(value)
        ? values.filter((v) => v !== value)
        : [...values, value];
}

/** What a list's rows are asked for with: where it is, its search and its sort. */
export function pageRequest(
    node: ListNode,
    search: SearchFilter,
    sort: SortState | undefined,
    limit: number | undefined,
    offset?: number,
): GetSymbolPageParams {
    return {
        page: node.page,
        parent: node.parent,
        path: pathOfList(node),
        query: search.query || undefined,
        queryMode: search.query ? search.mode : undefined,
        kinds: search.kinds.length ? search.kinds : undefined,
        factions: search.factions.length ? search.factions : undefined,
        origins: search.origins.length ? search.origins : undefined,
        sort: sort?.column,
        descending: sort?.direction === "desc" || undefined,
        offset,
        limit,
    };
}

/** A node's picture: an entry and an outline list by their type, a relation by what it holds. */
export function nodeIcon(node: RailItem): IconName {
    if (node.kind === "group") {
        return node.icon;
    }
    if (node.kind === "fold") {
        return "references";
    }
    // A faction beneath a campaign is pictured by who plays it there.
    const role =
        node.kind === "entry" && relationOfEntry(node) === "factions"
            ? roleIcon(node.row.value)
            : undefined;
    if (role) {
        return role;
    }
    // An entry of a story is pictured by what it is, which the list it is a row of says.
    const held =
        node.kind === "entry" && node.page.startsWith("story:")
            ? storyEntryIcon(relationOfEntry(node), node.row.value)
            : undefined;
    if (held) {
        return held;
    }
    return node.kind === "list" && node.parent
        ? relationIcon(node.parent.relation)
        : pageIcon(node.page);
}

/**
 * One visible row of the rail, top to bottom - what the tree's keys walk. A list with more rows
 * than it has loaded ends in a row that opens it in the table.
 */
export interface RailRow {
    key: string;
    node: RailItem;
    depth: number;
    open: boolean;
    /** It has nothing to open: a list of none, or an entry the index cannot open. */
    inert: boolean;
    /** It is on the last level the rail shows: it stays, and does not unfold. */
    atLimit: boolean;
    /** The rows of the list not loaded, on its last row. */
    more?: number;
}

/**
 * A list of an outline: a band of its own in the rail. The row of what is left of a list carries the
 * list as its node and is none.
 */
export function isOutlineList(row: RailRow): boolean {
    return (
        row.more === undefined &&
        row.node.kind === "list" &&
        row.node.parent === undefined
    );
}

/**
 * Whether a row draws no picture of its own. An entry right under an outline's list draws none: the
 * list's picture is its type's and covers every entry beneath it, and the row of what is left of
 * such a list goes with them. Below an entry the rows are of several types, and each says which by
 * its own.
 */
export function unpictured(row: RailRow): boolean {
    const { node } = row;
    if (row.more !== undefined) {
        return node.kind === "list" && node.parent === undefined;
    }
    if (node.kind !== "entry") {
        return false;
    }
    const home = node.trail[node.trail.length - 1];
    return home?.kind === "list" && home.parent === undefined;
}

/** A row of the rail as its styles draw it, at its place in the rail. */
export function railRowSpan(row: RailRow, index: number): RailSpan {
    return railSpan(
        { top: isOutlineList(row), fold: row.node.kind === "fold" },
        index,
    );
}

/** An entry's tab: one per entry, however many paths in the rail lead to it. */
export function tabKey(node: EntryNode): string {
    return `${node.page}\n${node.row.id}`;
}

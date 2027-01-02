// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The Effect groups section as a tree: a row per group, and below an unfolded group a row per effect.
//
// Derived, as the groups are. The model tree is where an effect's state lives: a group's row reads
// how many of its effects play out of their tree rows, and an effect's row here IS its tree row, drawn
// a second time under the group that switches it. Nothing is kept beside the tree, so the two cannot
// come to disagree.

import {
    groupState,
    type GroupState,
    type ParticleGroup,
} from "./particleScene";
import type { TreeItem, TreeRow } from "./previewTree";

/** A group's row. */
export interface EffectGroupEntry {
    kind: "group";
    group: ParticleGroup;
    /** How many of its effects play, and how many it has. */
    shown: number;
    total: number;
    state: GroupState;
    open: boolean;
}

/** One effect of an unfolded group. */
export interface EffectEntry {
    kind: "effect";
    /** Unique in the list: an effect of two groups is a row in both. */
    key: string;
    item: TreeItem;
    /** The name of the row the effect's row stands under in the model tree. */
    bone: string;
}

export type EffectTreeEntry = EffectGroupEntry | EffectEntry;

/**
 * The rows the tree draws: every group, and under each group of `open` its effects in the group's
 * order.
 *
 * An effect is found by the system its tree row carries, never by a row id made up from the system's:
 * a proxy's row is anchored on its bone. One whose row is not there yet - its part has not arrived -
 * counts towards the group and is listed once it is. An effect of two groups is a row in both.
 *
 * Under a search - `finds` says whether a text holds the pattern - a group is listed for the effects
 * found in it, by their name or by the bone they stand under, and a group whose own label is found
 * is listed with all of its effects: its label is its name for them. Every group listed is unfolded
 * then, whatever `open` says, as a filter of the model tree never folds the rows that lead to a
 * match: folded, a group would hide what was asked for. A group's count stays that of all its
 * effects, since its eye still switches all of them.
 */
export function effectGroupTree(
    groups: readonly ParticleGroup[],
    items: readonly TreeItem[],
    open: ReadonlySet<string>,
    finds?: (text: string) => boolean,
): EffectTreeEntry[] {
    const byId = new Map(items.map((item) => [item.id, item]));
    const bySystem = new Map<string, TreeItem>();
    const shown = new Set<string>();

    for (const item of items) {
        if (item.systemId === undefined) {
            continue;
        }

        bySystem.set(item.systemId, item);

        if (item.visible) {
            shown.add(item.systemId);
        }
    }

    const entries: EffectTreeEntry[] = [];

    for (const group of groups) {
        const effects = group.ids.flatMap((id) => {
            const item = bySystem.get(id);

            return item === undefined
                ? []
                : [
                      {
                          item,
                          bone:
                              item.parentId === null
                                  ? ""
                                  : (byId.get(item.parentId)?.name ?? ""),
                      },
                  ];
        });
        const byLabel = finds === undefined || finds(group.label);
        const listed = byLabel
            ? effects
            : effects.filter(
                  (effect) => finds(effect.item.name) || finds(effect.bone),
              );

        if (!byLabel && listed.length === 0) {
            continue;
        }

        const isOpen = finds !== undefined || open.has(group.id);

        entries.push({
            kind: "group",
            group,
            shown: group.ids.filter((id) => shown.has(id)).length,
            total: group.ids.length,
            state: groupState(group, shown),
            open: isOpen,
        });

        if (!isOpen) {
            continue;
        }

        for (const { item, bone } of listed) {
            entries.push({
                kind: "effect",
                key: `${group.id}/${item.id}`,
                item,
                bone,
            });
        }
    }

    return entries;
}

/**
 * The effects drawn, as the rows a selection runs over: a click with Shift takes the run between
 * two of them in this tree's order, as it does in the model tree's.
 */
export function effectSelectionRows(
    entries: readonly EffectTreeEntry[],
): TreeRow[] {
    return entries
        .filter((entry) => entry.kind === "effect")
        .map((entry) => ({
            node: { ...entry.item, children: [], depth: 1 },
            expandable: false,
            expanded: false,
        }));
}

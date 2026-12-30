// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The model's particle systems by the group that switches them, as a tree: a group is a row with
// one eye for all of its effects, and unfolded it lists them, each its row of the model tree a
// second time. See `effectGroupTree`.

import * as l10n from "@vscode/l10n";
import { type Dispatch, type SetStateAction, useMemo, useState } from "react";

import { IconButton } from "../../shared/Button";
import { DockSection } from "../../shared/DockSection";
import { TreeRow } from "../../shared/TreeRow";
import { effectGroupTree, effectSelectionRows } from "../effectGroupTree";
import { type ParticleGroup } from "../particleScene";
import { EYE_ICONS, GROUP_EYES, GROUP_STATE_TITLES } from "../previewLabels";
import {
    namesToCopy,
    selectionAfterClick,
    type TreeItem,
} from "../previewTree";
import { rowEye } from "../rowEye";
import type { ModelTree } from "../useModelTree";
import { becauseText } from "../visibility";
import { NamesMenu, type NamesMenuState } from "./NamesMenu";

export interface EffectGroupsSectionProps {
    anchor: string | null;
    detailsRow: string | null;
    groups: ParticleGroup[];
    openInspector: (rowId: string) => void;
    selected: ReadonlySet<string>;
    setAnchor: Dispatch<SetStateAction<string | null>>;
    setSelected: Dispatch<SetStateAction<ReadonlySet<string>>>;
    toggleGroup: (group: ParticleGroup, visible: boolean) => void;
    tree: ModelTree;
    treeItems: readonly TreeItem[];
}

export function EffectGroupsSection({
    anchor,
    detailsRow,
    groups,
    openInspector,
    selected,
    setAnchor,
    setSelected,
    toggleGroup,
    tree,
    treeItems,
}: EffectGroupsSectionProps): React.JSX.Element {
    const entries = useMemo(
        () => effectGroupTree(groups, treeItems, tree.openEffectGroups),
        [groups, treeItems, tree.openEffectGroups],
    );
    // The effects drawn, as what a click with Shift runs over and a row's menu copies from.
    const rows = useMemo(() => effectSelectionRows(entries), [entries]);
    const [menu, setMenu] = useState<NamesMenuState | null>(null);

    return (
        <DockSection title={l10n.t("Effect groups")} count={groups.length}>
            <ul className="effect-tree">
                {entries.map((entry) => {
                    if (entry.kind === "group") {
                        const { group, state } = entry;
                        const eye = GROUP_EYES[state];

                        return (
                            <TreeRow
                                key={group.id}
                                id={group.id}
                                // No kind's picture: a group is no part of the model, and a
                                // narrow dock needs the room for its label.
                                kind={null}
                                name={group.label}
                                depth={0}
                                expandable
                                expanded={entry.open}
                                onToggle={() => tree.toggleGroupOpen(group.id)}
                                className={
                                    "effect-group" + (entry.open ? " open" : "")
                                }
                                // A group is not a thing to select: a press anywhere on
                                // its row folds it, as its twisty does.
                                onClick={() => tree.toggleGroupOpen(group.id)}
                            >
                                {/* How many it has, and how many of them play while that
                                    is neither all nor none - which the eye alone says, and
                                    a number says better across a group of two hundred. */}
                                <span className="section-count">
                                    {state === "some"
                                        ? l10n.t(
                                              "{0} of {1}",
                                              entry.shown,
                                              entry.total,
                                          )
                                        : l10n.t("x{0}", entry.total)}
                                </span>
                                <IconButton
                                    icon={eye.icon}
                                    className={`row-eye eye-${eye.state}`}
                                    size={13}
                                    pressed={state === "all"}
                                    title={GROUP_STATE_TITLES[state]}
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        // Off when all of it plays; otherwise the rest on.
                                        toggleGroup(group, state !== "all");
                                    }}
                                />
                            </TreeRow>
                        );
                    }

                    const { item } = entry;
                    const eye = rowEye({
                        visible: item.visible,
                        decidedBy: item.decidedBy ?? "file",
                        authored: !item.gatedOff,
                    });

                    return (
                        <TreeRow
                            key={entry.key}
                            id={item.id}
                            kind="particle"
                            name={item.name}
                            depth={1}
                            expandable={false}
                            expanded={false}
                            onToggle={() => undefined}
                            className={
                                "effect-row" +
                                (selected.has(item.id) ? " selected" : "") +
                                (item.gatedOff ? " hidden-bone" : "")
                            }
                            // The whole of the row, since a narrow dock cuts the name
                            // and has no room for the bone beside it at all.
                            title={[
                                item.name,
                                entry.bone === ""
                                    ? null
                                    : l10n.t("Bone - {0}", entry.bone),
                                item.because === undefined
                                    ? null
                                    : becauseText(item.because),
                            ]
                                .filter((line) => line !== null)
                                .join("\n")}
                            onContextMenu={(event) => {
                                event.preventDefault();
                                setMenu({
                                    x: event.clientX,
                                    y: event.clientY,
                                    ...namesToCopy(rows, selected, item.id),
                                });
                            }}
                            onClick={(event) => {
                                // The model tree's own selection: the row there, the box
                                // on the stage and this row are one state.
                                const after = selectionAfterClick(
                                    rows,
                                    selected,
                                    anchor,
                                    item.id,
                                    {
                                        ctrl: event.ctrlKey || event.metaKey,
                                        shift: event.shiftKey,
                                    },
                                );
                                setSelected(after.selected);
                                setAnchor(after.anchor);
                            }}
                        >
                            <span className="tree-detail">{entry.bone}</span>
                            {/* The eye of the effect's row in the model tree, and the
                                same press: on a row that is part of the selection it
                                switches the selection. */}
                            <IconButton
                                icon={EYE_ICONS[eye.state]}
                                className={`row-eye eye-${eye.state}`}
                                size={13}
                                pressed={eye.state === "shown"}
                                title={eye.title}
                                disabled={!eye.canAct}
                                disabledReason={eye.title}
                                onClick={(event) => {
                                    event.stopPropagation();
                                    tree.setRowsVisible(item.id, !item.visible);
                                }}
                            />
                            <IconButton
                                icon="details"
                                className={
                                    "row-details" +
                                    (detailsRow === item.id ? " active" : "")
                                }
                                size={13}
                                pressed={detailsRow === item.id}
                                title={l10n.t("Inspect {0}", item.name)}
                                onClick={(event) => {
                                    event.stopPropagation();
                                    openInspector(item.id);
                                }}
                            />
                        </TreeRow>
                    );
                })}
            </ul>
            <NamesMenu menu={menu} onClose={() => setMenu(null)} />
        </DockSection>
    );
}

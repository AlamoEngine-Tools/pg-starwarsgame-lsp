// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// One row of a model's tree - a bone, a mesh or an effect - as the model preview and the Mod
// Browser draw it: the twisty that folds its subtree, a picture of its kind, its name, and whatever
// controls the owner puts at its end (the preview's eye and details button). Its look is .tree-row
// in dockChromeCss; what a row is, and what clicking it does, is the owner's.

import * as l10n from "@vscode/l10n";
import { ReactNode } from "react";

import type { TreeKind } from "../preview/previewTree";
import { Icon, IconName } from "./Icon";

/** A kind's picture: a letter needed a legend to decode on every row of a hundred-row tree. */
export const TREE_KIND_ICONS: Record<TreeKind, IconName> = {
    bone: "skeleton",
    mesh: "mesh",
    particle: "effects",
};

/** What a kind is called - the row's tooltip and the filter chips. */
export const TREE_KIND_LABELS: Record<TreeKind, string> = {
    bone: l10n.t("Bones"),
    mesh: l10n.t("Meshes"),
    particle: l10n.t("Effects"),
};

/** What a row can be drawn as: a part of the model, or a group of its effects. */
export type TreeRowKind = TreeKind | "group";

const ROW_ICONS: Record<TreeRowKind, IconName> = {
    ...TREE_KIND_ICONS,
    group: "rowGroup",
};

const ROW_LABELS: Record<TreeRowKind, string> = {
    ...TREE_KIND_LABELS,
    group: l10n.t("Effect groups"),
};

/** How far one level of the tree indents its rows, and the indent of the top level. */
const INDENT = 10;
const INSET = 6;

export function TreeRow({
    id,
    kind,
    name,
    depth,
    expandable,
    expanded,
    onToggle,
    className,
    title,
    onClick,
    onPointerDown,
    onPointerEnter,
    onContextMenu,
    children,
}: {
    id: string;
    /** What the row is, or null for a row with no picture. */
    kind: TreeRowKind | null;
    name: string;
    depth: number;
    /** It has rows below it; a leaf keeps its twisty's place unseen, so the names line up. */
    expandable: boolean;
    expanded: boolean;
    onToggle: () => void;
    /** The owner's own classes on the row: its selection, its gating. */
    className?: string;
    /** The row's tooltip; its name by default. */
    title?: string;
    onClick?: (event: React.MouseEvent<HTMLLIElement>) => void;
    /** A press on the row and the pointer coming onto it: what an owner that selects by a drag needs. */
    onPointerDown?: (event: React.PointerEvent<HTMLLIElement>) => void;
    onPointerEnter?: (event: React.PointerEvent<HTMLLIElement>) => void;
    /** A right click on the row, for an owner whose rows have a menu. */
    onContextMenu?: (event: React.MouseEvent<HTMLLIElement>) => void;
    /** Controls at the row's end. */
    children?: ReactNode;
}): React.JSX.Element {
    return (
        <li
            className={className ? `tree-row ${className}` : "tree-row"}
            data-row={id}
            style={{ paddingLeft: INSET + depth * INDENT }}
            title={title ?? name}
            onClick={onClick}
            onPointerDown={onPointerDown}
            onPointerEnter={onPointerEnter}
            onContextMenu={onContextMenu}
        >
            <span
                className={expandable ? "twisty" : "twisty leaf"}
                onClick={(event) => {
                    event.stopPropagation();
                    onToggle();
                }}
            >
                <Icon name={expanded ? "expanded" : "collapsed"} size={13} />
            </span>
            {kind !== null && (
                <span
                    className={`row-kind kind-${kind}`}
                    title={ROW_LABELS[kind]}
                >
                    <Icon name={ROW_ICONS[kind]} size={13} />
                </span>
            )}
            <span className="tree-name">{name}</span>
            {children}
        </li>
    );
}

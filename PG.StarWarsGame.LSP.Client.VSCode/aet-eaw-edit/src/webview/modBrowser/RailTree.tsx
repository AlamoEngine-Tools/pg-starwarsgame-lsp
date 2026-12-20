// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The Mod Browser's rail as drawn: each row with the rows beneath it, the guides, the twisty, the
// icon, the name and the count, and the handle that sizes it.

import * as l10n from "@vscode/l10n";
import {
    branchesOf,
    isReference,
    MAX_TREE_DEPTH,
    pinnedTop,
    RailBranch,
    reasonLabel,
    rowInertReason,
    ungroupedLabel,
} from "../modBrowserModel";
import { Icon } from "../shared/Icon";
import {
    type EntryNode,
    type GroupNode,
    nodeIcon,
    onlyFolds,
    railName,
    type RailNode,
    type RailRow,
    railTitle,
} from "./railModel";
import type { BrowserRail } from "./useBrowserRail";

/** The rail and the handle on its right edge. */
export function RailTree({
    rail,
    onOpen,
    onMenu,
    onSetMenu,
}: {
    rail: BrowserRail;
    onOpen: (node: EntryNode) => void;
    /** Opens an entry's context menu; the rail has no table row for it to follow. */
    onMenu: (x: number, y: number, node: EntryNode) => void;
    /** Opens a campaign set's context menu (#386). */
    onSetMenu: (x: number, y: number, node: GroupNode) => void;
}): React.JSX.Element {
    /** A row of the rail with those beneath it: an open row stays in view as long as its branch does. */
    const renderBranch = (branch: RailBranch<RailRow>): React.JSX.Element => (
        <div key={branch.row.key} role="none" className="branch">
            {railItem({
                row: branch.row,
                index: branch.index,
                rail,
                onOpen,
                onMenu,
                onSetMenu,
            })}
            {branch.children.map(renderBranch)}
        </div>
    );
    return (
        <div className="rail-frame">
            <nav
                ref={rail.railRef}
                className="rail"
                role="tree"
                aria-label={l10n.t("Lists")}
                onKeyDown={rail.onRailKey}
            >
                {branchesOf(rail.rows).map(renderBranch)}
            </nav>
            <div
                className="resize-handle-e"
                title={l10n.t("Drag to resize")}
                {...rail.railWidth.handleProps}
            />
        </div>
    );
}

/**
 * One row of the rail. A function the branch calls, not a component: the rail draws every row again
 * on each change, and a component for each row doubled the time a press took with a story's 882
 * events unfolded - long enough that the two presses of a double-click no longer made one.
 */
function railItem({
    row,
    index,
    rail,
    onOpen,
    onMenu,
    onSetMenu,
}: {
    row: RailRow;
    index: number;
    rail: BrowserRail;
    onOpen: (node: EntryNode) => void;
    onMenu: (x: number, y: number, node: EntryNode) => void;
    onSetMenu: (x: number, y: number, node: GroupNode) => void;
}): React.JSX.Element {
    const { node } = row;
    const { pinned } = rail;
    const canOpen = rail.expandable(row);
    // On the last level the rail shows, the twisty stays, disabled, and says why.
    const stopped = row.atLimit && row.more === undefined && !row.inert;
    const named = railName(node);
    const selected =
        row.more === undefined &&
        !onlyFolds(node) &&
        rail.current?.key === node.key;
    const reference =
        node.kind === "list" &&
        node.parent !== undefined &&
        isReference(node.role);
    // A list of an outline is a band of its own. The row of what is left of a list carries the
    // list as its node and is none.
    const top =
        row.more === undefined &&
        node.kind === "list" &&
        node.parent === undefined;
    return (
        <div
            role="treeitem"
            data-index={index}
            className={
                "node" +
                (selected ? " selected" : "") +
                (row.open && row.depth < pinned ? " pins" : "") +
                (row.more !== undefined ? " more" : "") +
                (row.inert ? " inert" : "") +
                (node.kind === "group" ? " group" : "") +
                (top ? " top" : "") +
                (node.kind === "fold" ? " fold" : "")
            }
            style={
                {
                    "--depth": row.depth,
                    "--pinned-top": `${pinnedTop(row.depth)}px`,
                } as React.CSSProperties
            }
            tabIndex={row === rail.focused ? 0 : -1}
            aria-level={row.depth + 1}
            aria-expanded={canOpen ? row.open : undefined}
            aria-selected={selected}
            aria-disabled={row.inert || undefined}
            title={
                row.inert && !onlyFolds(node)
                    ? inertReason(node)
                    : railTitle(node)
            }
            onFocus={() => rail.setFocusKey(row.key)}
            onClick={() => rail.chooseRow(row)}
            onDoubleClick={() =>
                node.kind === "entry" && row.more === undefined && onOpen(node)
            }
            onContextMenu={(e) => {
                if (node.kind === "entry" && row.more === undefined) {
                    e.preventDefault();
                    onMenu(e.clientX, e.clientY, node);
                } else if (
                    node.kind === "group" &&
                    ungroupedLabel(
                        node.list.page,
                        node.list.parent?.relation,
                    ) !== undefined
                ) {
                    e.preventDefault();
                    onSetMenu(e.clientX, e.clientY, node);
                }
            }}
        >
            {Array.from({ length: row.depth }, (_, level) => (
                <span
                    key={level}
                    className="guide"
                    style={{ "--level": level } as React.CSSProperties}
                />
            ))}
            <span
                className={"twisty" + (stopped ? " at-limit" : "")}
                title={
                    canOpen
                        ? row.open
                            ? l10n.t("Collapse")
                            : l10n.t("Expand")
                        : stopped
                          ? l10n.t(
                                "Depth limit of {0} levels reached",
                                MAX_TREE_DEPTH.toLocaleString(),
                            )
                          : undefined
                }
                aria-disabled={stopped || undefined}
                onClick={(e) => {
                    // The twisty only folds; the row around it selects.
                    e.stopPropagation();
                    if (canOpen) {
                        rail.unpin(row);
                        rail.toggle(node);
                    }
                }}
            >
                {(canOpen || stopped) && (
                    <Icon
                        name={row.open ? "expanded" : "collapsed"}
                        size={16}
                    />
                )}
            </span>
            {row.more === undefined ? (
                <span className="node-icon">
                    <Icon name={nodeIcon(node)} size={16} />
                </span>
            ) : (
                <span />
            )}
            {row.more !== undefined ? (
                <span className="label">
                    {l10n.t("{0} more", row.more.toLocaleString())}
                </span>
            ) : named.aside ? (
                <span className="named">
                    <span className="label">{named.label}</span>
                    <span className="aside">{named.aside}</span>
                </span>
            ) : (
                <span className="label">{named.label}</span>
            )}
            {node.kind !== "entry" && row.more === undefined ? (
                <span className="count">
                    {reference && (
                        <span
                            className="reference-mark"
                            title={l10n.t("Reference")}
                        >
                            <Icon name="references" size={12} />
                        </span>
                    )}
                    {(node.kind === "group" ? node.summary : undefined) ??
                        node.count?.toLocaleString() ??
                        ""}
                </span>
            ) : (
                <span />
            )}
        </div>
    );
}

/**
 * Why a node opens nothing: an empty list's reason, or the row's own - the table's rule, so a packed
 * definition reads the same in the rail as in the table.
 */
function inertReason(node: RailNode): string {
    if (node.kind === "list") {
        return reasonLabel(node.reason);
    }
    return rowInertReason(node.row) ?? "";
}

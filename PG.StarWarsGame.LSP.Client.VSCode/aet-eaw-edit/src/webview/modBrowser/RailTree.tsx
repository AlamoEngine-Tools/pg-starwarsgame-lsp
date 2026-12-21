// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The Mod Browser's rail as drawn: each row with the rows beneath it, the guides, the twisty, the
// icon, the name and the count, and the handle that sizes it. Only the rows in view are drawn.

import * as l10n from "@vscode/l10n";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
    branchesOf,
    isReference,
    MAX_TREE_DEPTH,
    pinnedTop,
    RAIL_ROOM,
    RailPart,
    railPlaces,
    reasonLabel,
    rowInertReason,
    ungroupedLabel,
    withPaths,
} from "../modBrowserModel";
import { Icon } from "../shared/Icon";
import {
    type EntryNode,
    type GroupNode,
    isOutlineList,
    nodeIcon,
    unpictured,
    onlyFolds,
    railName,
    type RailNode,
    type RailRow,
    railRowSpan,
    railTitle,
} from "./railModel";
import type { BrowserRail } from "./useBrowserRail";

/** Rows drawn past either edge of the rail, so a short scroll finds them there. */
const OVERSCAN = 12;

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
    const { rows } = rail;
    const spans = rows.map(railRowSpan);
    const places = railPlaces(rows);
    // Only the rows in view are drawn, with the path above each and the row the keys are on: an
    // unfolded list of 5,000 rows drew every one of them again on each press.
    const virtualizer = useVirtualizer({
        count: rows.length,
        getScrollElement: () => rail.railRef.current,
        estimateSize: (index) => spans[index].gap + spans[index].height,
        getItemKey: (index) => rows[index].key,
        paddingStart: RAIL_ROOM,
        paddingEnd: RAIL_ROOM,
        overscan: OVERSCAN,
    });
    const focusedAt = rows.indexOf(rail.focused);
    const drawn = withPaths(rows, [
        ...virtualizer.getVirtualItems().map((item) => item.index),
        ...(focusedAt < 0 ? [] : [focusedAt]),
    ]);
    /**
     * A row of the rail with those beneath it: an open row stays in view as long as its branch does.
     * The room of the rows not drawn keeps the branch as tall as all of its rows.
     */
    const renderPart = (
        part: RailPart<RailRow>,
        at: number,
    ): React.JSX.Element =>
        "gap" in part ? (
            <div
                key={`gap ${at}`}
                role="none"
                className="rail-gap"
                style={{ height: part.gap }}
            />
        ) : (
            <div key={part.row.key} role="none" className="branch">
                {railItem({
                    row: part.row,
                    index: part.index,
                    setOff: spans[part.index].gap > 0,
                    place: places[part.index],
                    rail,
                    onOpen,
                    onMenu,
                    onSetMenu,
                })}
                {part.children.map(renderPart)}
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
                {branchesOf(rows, drawn, spans).map(renderPart)}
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
    setOff,
    place,
    rail,
    onOpen,
    onMenu,
    onSetMenu,
}: {
    row: RailRow;
    index: number;
    /** The room its styles leave above it: a list of an outline below another, and the Relations fold. */
    setOff: boolean;
    /** Where it stands among the rows beside it, drawn or not. */
    place: { position: number; size: number };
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
    const top = isOutlineList(row);
    const bare = unpictured(row);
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
                (node.kind === "fold" ? " fold" : "") +
                (setOff ? " set-off" : "") +
                (bare ? " no-icon" : "")
            }
            style={
                {
                    "--depth": row.depth,
                    "--pinned-top": `${pinnedTop(row.depth)}px`,
                } as React.CSSProperties
            }
            tabIndex={row === rail.focused ? 0 : -1}
            aria-level={row.depth + 1}
            aria-posinset={place.position}
            aria-setsize={place.size}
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
            {bare ? null : row.more === undefined ? (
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

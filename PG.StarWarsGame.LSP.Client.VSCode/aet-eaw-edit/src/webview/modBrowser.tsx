// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The Mod Browser (#270): everything a project indexes, by what it is. Modelled on Eclipse Scout's
// outline - a rail on the left that is the recursive tree of lists and entries, and the open list or
// entry on the right. A list's children are its loaded rows, an entry's are its relations, and a
// relation is a list again; the path to the open node is the breadcrumb. A list carries its search
// plate on the table's corner, which asks the server, and its column filters, which narrow the rows
// loaded; an entry shows its header and, for a game object, its encyclopedia card.
//
// A click selects a row, in the table and the rail alike; a double click or Enter opens the entry
// in a tab beside the table's own, which keeps the table as it was left. One preview tab is reused
// until it is pinned, as VS Code's italic preview tab. The editor's Go to Definition command goes to
// the definition of the row the keys are on - the host passes it on, and no key is read for it here -
// and the twisty only expands. What else an entry offers - the code lens set - is on its context
// menu, which lists only what can be done, on the row's hover icons and on its page.
//
// Every request goes through the host, which sends it to this panel's own project's server.

import "./shared/l10nSetup";
import * as l10n from "@vscode/l10n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { PartBoundary } from "./shared/PartBoundary";

import {
    GET_SYMBOL_NODE,
    GET_SYMBOL_OUTLINE,
    GetSymbolNodeResult,
    GetSymbolOutlineResult,
    SymbolOutline,
    SymbolPageSummary,
    SymbolRow,
} from "../protocol/modBrowser";
import { TabStrip } from "./shared/TabStrip";
import {
    actionChoices,
    campaignSetMenu,
    columnFiltersActive,
    columnTable,
    filteredRows,
    groupColumnLabel,
    keptOnRefresh,
    listColumns,
    isLocalisationList,
    isTextList,
    LANGUAGE_FILES,
    languageAbove,
    listedInPlace,
    menuChoices,
    NO_COLUMN_FILTERS,
    openLocationMessage,
    opensOutline,
    pageLabel,
    rowInertReason,
    rowValueLabel,
    valueColumnLabel,
    pageDefinitionLabel,
    withCopies,
} from "./modBrowserModel";
import { LocalisationPage } from "./loc/LocalisationPage";
import { closeTab, openPreview, pinTab, showTable } from "./shared/editorTabs";
import { IconButton } from "./shared/Button";
import type { CopyTexts } from "./shared/dataTableModel";
import { Icon } from "./shared/Icon";
import { initPanelLayout } from "./shared/panelLayoutBridge";
import {
    moveColumn,
    readColumnLayout,
    writeColumnOrder,
    writeColumnWidth,
} from "./shared/tableColumns";
import { whenCurrent } from "./shared/whenCurrent";
import { useViewPinStore, ViewPinsProvider } from "./shared/viewPins";
import { useHostMessages, vscodeApi } from "./shared/vscodeApi";
import { Shell } from "./modBrowser/shell";
import { ListSearch } from "./modBrowser/ListSearch";
import { columnFilterOf, ListPage } from "./modBrowser/ListPage";
import { EntryMenu, TabContent } from "./modBrowser/EntryPage";
import { post, readings, request } from "./modBrowser/host";
import { RailTree } from "./modBrowser/RailTree";
import { useBrowserList } from "./modBrowser/useBrowserList";
import { useBrowserRail } from "./modBrowser/useBrowserRail";
import { useEntryTabs } from "./modBrowser/useEntryTabs";
import {
    entryOf,
    type EntryNode,
    groupKey,
    type GroupNode,
    kindOf,
    type ListNode,
    nodeName,
    onlyFolds,
    type RailNode,
    relationOf,
    tabKey,
} from "./modBrowser/railModel";
import type {
    ModBrowserToWebview,
    ModBrowserEntryTarget,
    ModBrowserPath,
    ModBrowserTarget,
} from "../protocol/panels/modBrowser";
initPanelLayout(vscodeApi);

/** An open context menu of a campaign set (#386). */
interface SetMenu {
    x: number;
    y: number;
    node: GroupNode;
}

/** An entry's actions that are run on its file rather than on its name: a localisation file's (#386). */
const FILE_ACTIONS: ReadonlySet<string> = new Set([
    "openAsText",
    "exportDat",
    "convertFormat",
]);

/** An open context menu: where, on which entry, and what it can copy of a list's row. */
interface Menu {
    x: number;
    y: number;
    node: EntryNode;
    /** The table row it was opened on, followed so the menu closes when it scrolls away; -1 in the rail. */
    anchor: number;
    /** The cell the menu was opened on and the row, as text; none for a menu opened in the tree. */
    copy?: CopyTexts;
}

// ── state ──────────────────────────────────────────────────────────────────

function App(): React.JSX.Element {
    const [outline, setOutline] = useState<SymbolOutline | null>(null);
    /** The outline shown, for the message handler, which outlives every render. */
    const shownOutline = useRef<SymbolOutline | null>(null);
    const [summary, setSummary] = useState<GetSymbolOutlineResult | null>(null);
    /** The pills' pins, as the project's view state keeps them (#381). */
    const pins = useViewPinStore(request);
    /** The outline the summary is of: a target waits for its own outline's (#386). */
    const [summaryOf, setSummaryOf] = useState<SymbolOutline | null>(null);
    /** An entry a command asked the browser to go to, until the outline it is in is listed. */
    const [target, setTarget] = useState<ModBrowserTarget | null>(null);
    const [refreshed, setRefreshed] = useState(0);
    const [menu, setMenu] = useState<Menu | null>(null);
    /** The row of an entry chosen in the tree, until the table has brought it into sight. */
    const [sight, setSight] = useState<string | null>(null);
    const closeMenu = useCallback(() => setMenu(null), []);
    const [setMenuAt, setSetMenuAt] = useState<SetMenu | null>(null);
    const closeSetMenu = useCallback(() => setSetMenuAt(null), []);
    // What the editor's Go to Definition command does here, as the browser stands at the last draw.
    const definitionAtKeys = useRef<() => void>(() => undefined);
    const layers = summary?.layers ?? [];
    const lists = useBrowserList({ pins, layers, refreshed });
    const list = lists.list;
    const tops = useMemo<ListNode[]>(
        () =>
            (summary?.pages ?? []).map((p) => ({
                kind: "list",
                key: p.page,
                page: p.page,
                label: pageLabel(p.page),
                count: p.count,
                reason: p.count === 0 ? "none" : null,
                trail: [],
            })),
        [summary],
    );
    // The rail is there once something is listed.
    const rail = useBrowserRail({
        tops,
        listed: outline !== null && summary !== null && list !== null,
        lists,
        later: () => ({ select: chooseInTree, openEntry, showList }),
    });
    const {
        tabs,
        setTabs,
        gridLanguage,
        setGridLanguage,
        previews,
        setPreviews,
        arranging,
        setArranging,
        fetchPreview,
        removeTile,
        activeTab,
        activePreview,
        newTiles,
        arrangement,
        reset: closeTabs,
    } = useEntryTabs();

    const { setCurrent, setExpanded } = rail;
    const { setList } = lists;

    useHostMessages<ModBrowserToWebview>((msg) => {
        if (
            msg.type === "outline" &&
            msg.outline &&
            opensOutline(shownOutline.current, msg.outline)
        ) {
            shownOutline.current = msg.outline;
            setOutline(msg.outline);
            lists.reset();
            rail.reset();
            closeTabs();
        }
        // The index changed: what was loaded may be stale, so it is asked again.
        if (msg.type === "refresh") {
            readings.forget();
            setRefreshed((n) => n + 1);
        }
        // The setting changed: what was loaded is asked for again by its new number. The first
        // one comes before the outline, with nothing loaded.
        if (msg.type === "maxRows") {
            lists.setMaxRows(msg.maxRows);
            if (shownOutline.current !== null) {
                lists.restartRows();
                setRefreshed((n) => n + 1);
            }
        }
        if (msg.type === "goTo" && msg.target) {
            setTarget(msg.target);
        }
        if (msg.type === "definition") {
            definitionAtKeys.current();
        }
    });
    useEffect(() => {
        post({ type: "ready" });
    }, []);

    useEffect(() => {
        if (outline === null) {
            return;
        }
        // Withdrawn once another outline is picked or this one is asked for again. An answer about
        // the outline shown before used to arrive late and put that outline's first list on the
        // page of the one picked since.
        return whenCurrent(
            request(GET_SYMBOL_OUTLINE, {
                outline,
            }),
            (result) => {
                setSummary(result);
                setSummaryOf(outline);
                const first = result?.pages[0];
                if (first) {
                    const firstList: ListNode = {
                        kind: "list",
                        key: first.page,
                        page: first.page,
                        label: pageLabel(first.page),
                        count: first.count,
                        trail: [],
                    };
                    setCurrent((open) => open ?? firstList);
                    setList((open) => open ?? firstList);
                    setExpanded((open) => new Set(open).add(first.page));
                }
            },
        );
        // The hooks hand out their state setters, which never change.
    }, [outline, refreshed, setCurrent, setList, setExpanded]);

    /** The table's tab shows a list, with the search that list was left with. */
    const showList = (list: ListNode) => {
        lists.setList(list);
        setTabs((open) => showTable(open));
    };

    const select = (node: RailNode) => {
        if (node.kind === "list") {
            showList(node);
            rail.expand(node, true);
        } else {
            // The file of the grid that is open, picked beneath another of its languages: the grid is
            // re-aimed where it stands, with what is staged in it, instead of being left (#386).
            const open = tabs.previews.find((t) => t.key === tabs.active)?.item;
            if (
                open !== undefined &&
                tabKey(open) === tabKey(node) &&
                rail.nodes[open.key]?.grid
            ) {
                void openEntry(node);
                return;
            }
            // An entry is selected in the list it is a row of: selecting it again after one of its
            // own relations brings that list back, the entry's row selected.
            const home = node.trail[node.trail.length - 1];
            if (home?.kind === "list") {
                showList(home);
                // A row of a group is under its group in the rail, which opens to show it.
                if (node.row.group) {
                    rail.expand({ key: groupKey(home, node.row.group) }, true);
                }
            }
            void rail.fetchNode(node);
        }
        rail.setCurrent(node);
    };

    /** An entry chosen in the tree: selected, and its row brought into sight in the table beside it. */
    const chooseInTree = (node: RailNode) => {
        select(node);
        if (node.kind === "entry") {
            setSight(node.row.id);
        }
    };

    /** Goes to where a row's definition is, for one that names a place rather than a page. */
    const goToRow = (row: SymbolRow): void => {
        if (row.location) {
            post(openLocationMessage(row.location));
        }
    };

    /**
     * Opens an entry in the foreground, in its own tab or the one unpinned preview tab. An entry
     * whose type has no preview is only selected: a tab with its header alone would show nothing.
     */
    const openEntry = async (node: EntryNode, whole = false): Promise<void> => {
        if (!node.row.page) {
            goToRow(node.row);
            return;
        }
        const opened = await rail.fetchNode(node);
        if (opened?.open?.reason) {
            select(node);
            return;
        }
        if (opened?.opens) {
            const held = await heldBy(node, opened, opened.opens.id);
            if (held) {
                rail.expand(node, true);
                await openEntry(held);
            }
            return;
        }
        rail.expand(node, true);
        rail.setCurrent(node);
        setTabs((known) => openPreview(known, tabKey(node), node));
        // A localisation file's tab is the grid, which reads the file itself.
        if (opened?.grid) {
            // Beneath a language the grid shows that language alone; opened as the file itself, all.
            const language = whole ? null : languageAbove(node.trail);
            setGridLanguage((known) => ({
                ...known,
                [tabKey(node)]: language,
            }));
        } else {
            void fetchPreview(node);
        }
    };

    /** An entry one of a node's relations holds, by its id: the file a language opens as. */
    const heldBy = async (
        node: EntryNode,
        opened: GetSymbolNodeResult,
        id: string,
    ): Promise<EntryNode | undefined> => {
        for (const relation of opened.relations.filter(listedInPlace)) {
            const list = relationOf(node, relation);
            const row = await lists.rowOf(list, id);
            if (row) {
                return entryOf(list, row);
            }
        }
        return undefined;
    };

    /**
     * The way down to an entry of no list of its own - a localisation file - from where the server lists
     * it; undefined for one the project does not have.
     */
    const pathTo = async (
        target: ModBrowserEntryTarget,
    ): Promise<ModBrowserPath | undefined> => {
        const found = await request(GET_SYMBOL_NODE, target.entry);
        const under = found?.listedUnder;
        if (!found?.entry || !under) {
            return undefined;
        }
        return {
            outline: target.outline,
            list: under.page,
            steps: [
                { id: under.id },
                { relation: LANGUAGE_FILES, id: found.entry.id },
            ],
        };
    };

    /**
     * Goes to an entry a command named (#386): its list, then each row down to it, unfolded in the
     * rail, the last one opened. A step that finds nothing leaves the browser on what was found.
     */
    const goTo = async (
        target: ModBrowserTarget,
        pages: readonly SymbolPageSummary[],
    ): Promise<void> => {
        const to = "entry" in target ? await pathTo(target) : target;
        const top = pages.find((p) => p.page === to?.list);
        if (to === undefined || top === undefined) {
            return;
        }
        let list: ListNode = {
            kind: "list",
            key: top.page,
            page: top.page,
            label: pageLabel(top.page),
            count: top.count,
            trail: [],
        };
        let entry: EntryNode | undefined;
        for (const [at, step] of to.steps.entries()) {
            if (entry !== undefined) {
                const held = (await rail.fetchNode(entry))?.relations.find(
                    (r) => r.relation === step.relation,
                );
                if (held === undefined) {
                    break;
                }
                rail.expand(entry, true);
                list = relationOf(entry, held);
            }
            const row = await lists.rowOf(list, step.id);
            if (row === undefined) {
                break;
            }
            rail.expand(list, true);
            if (row.group) {
                rail.expand({ key: groupKey(list, row.group) }, true);
            }
            entry = entryOf(list, row);
            if (at === to.steps.length - 1) {
                // A file a command named is opened as itself, not as one of its languages.
                await openEntry(entry, "entry" in target);
                return;
            }
        }
        select(entry ?? list);
    };

    useEffect(() => {
        if (
            target !== null &&
            summary !== null &&
            summaryOf === target.outline
        ) {
            setTarget(null);
            void goTo(target, summary.pages);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- goTo reads the browser as it is when the target's outline is listed; it is no trigger.
    }, [target, summary, summaryOf]);

    /** Does one item of an entry's menu. */
    const act = async (action: string, node: EntryNode): Promise<void> => {
        if (action === "copyName") {
            post({ type: "copy", text: node.row.name });
            return;
        }
        if (!node.row.page) {
            // An overridden definition has no page; opening it, or going to it, is its place.
            if (action === "open" || action === "definition") {
                goToRow(node.row);
            }
            return;
        }
        if (action === "open") {
            await openEntry(node);
        } else if (action === "reveal") {
            const file = (await rail.fetchNode(node))?.file;
            if (file) {
                post({ type: "reveal", path: file });
            }
        } else if (action === "definition") {
            const location = (await rail.fetchNode(node))?.location;
            if (location) {
                post(openLocationMessage(location));
            }
        } else if (FILE_ACTIONS.has(action)) {
            // Of a set of language files, the one in the language the entry is listed under.
            const path = node.row.file ?? (await rail.fetchNode(node))?.file;
            if (path) {
                post({ type: "runFile", action, path });
            }
        } else {
            post({
                type: "run",
                action,
                id: node.row.id,
                name: node.row.name,
                objectType: node.row.type,
                // A story's graph is opened for the story the entry is, which its node says.
                story: (await rail.fetchNode(node))?.story,
            });
        }
    };

    const openMenu = (
        x: number,
        y: number,
        node: EntryNode,
        anchor: number,
        copy?: CopyTexts,
    ) => {
        // The name has its own entry: a menu opened on the name's cell offers it once.
        setMenu({
            x,
            y,
            node,
            anchor,
            copy:
                copy?.cell?.text === node.row.name
                    ? { ...copy, cell: null }
                    : copy,
        });
        void rail.fetchNode(node);
    };

    // The index changed: what the rail shows is asked for again in its place, so the tree keeps
    // the state it was drilled down to - it used to be dropped and never asked for again, which
    // folded the tree whenever a file was opened from it. What is folded away is let go.
    useEffect(() => {
        if (refreshed === 0) {
            return;
        }
        const open = rail.shownRows.current.filter(
            (row) => row.open && row.more === undefined && !onlyFolds(row.node),
        );
        const shown = open.flatMap((row) =>
            row.node.kind === "entry"
                ? [
                      row.node.key,
                      // What stands in a relation's place is loaded under the relation's own key.
                      ...(rail.nodes[row.node.key]?.relations ?? []).map(
                          (r) => relationOf(row.node as EntryNode, r).key,
                      ),
                  ]
                : [row.node.key],
        );
        if (list) {
            shown.push(list.key);
        }
        // An entry open in a tab keeps what it shows, and is asked for again in its place: its
        // preview used to be dropped here and never asked for again, which left the tab on
        // "Loading..." after any change of the index - opening a file is one.
        const opened = tabs.previews.map((tab) => tab.item);
        shown.push(...opened.map((entry) => entry.key));
        // The entry whose context menu is open keeps its actions the same way: an action that writes a
        // file changes the index, and the next menu used to lose its items under the pointer.
        if (menu) {
            shown.push(menu.node.key);
            void rail.fetchNode(menu.node, true);
        }
        lists.setLoaded((known) => keptOnRefresh(known, shown));
        rail.setNodes((known) => keptOnRefresh(known, shown));
        setPreviews((known) => keptOnRefresh(known, opened.map(tabKey)));
        for (const { node } of open) {
            if (node.kind === "entry") {
                void rail.fetchNode(node, true);
            } else if (node.kind === "list") {
                void lists.fetchList(node, true);
            }
        }
        for (const entry of opened) {
            void rail.fetchNode(entry, true);
            if (!rail.nodes[entry.key]?.grid) {
                void fetchPreview(entry, true);
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- Only a change of the index asks again: the rows are read as they are at that moment.
    }, [refreshed]);

    // The open menu's entry is asked for while it is not loaded. Asked for only as the menu opened, a
    // change of the index landing between the press and the drawing let it go, and the menu stood
    // without the entry's actions until it was opened again.
    useEffect(() => {
        if (menu && !rail.nodes[menu.node.key]) {
            void rail.fetchNode(menu.node);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- The rail's functions are new each time it draws; what decides is the menu and what is loaded.
    }, [menu, rail.nodes]);

    if (outline === null || summary === null || list === null) {
        return (
            <Shell>
                <p className="empty">{l10n.t("Loading...")}</p>
            </Shell>
        );
    }

    const { rows, total, filter, sort, resting, columnFilter } = lists;

    const shown: RailNode = activeTab ?? list;
    // A part's relation is the entry that stands in its place: it is no step of its own.
    const crumbs = [...shown.trail, shown].filter(
        (node) => !(node.kind === "list" && node.part),
    );
    // A localisation file's page is the grid (#384, #386).
    const grid = activeTab ? rail.nodes[activeTab.key]?.grid : undefined;
    const selectedRow =
        rail.current?.kind === "entry" &&
        rail.current.key.startsWith(`${list.key}\n`)
            ? rail.current.row.id
            : null;

    // The command is for the row the keys are on: the rail's focused entry, or a row of the list's
    // table that is an entry of its own. Anywhere else on the page, and with the keys outside the
    // panel, it is for nothing here.
    definitionAtKeys.current = () => {
        const at = document.hasFocus() ? document.activeElement : null;
        if (at === null) {
            return;
        }
        if (rail.railRef.current?.contains(at)) {
            const { focused } = rail;
            if (
                rail.rows.includes(focused) &&
                focused.node.kind === "entry" &&
                !focused.more
            ) {
                void act("definition", focused.node);
            }
            return;
        }
        const key = at.closest<HTMLElement>("[data-row-key]")?.dataset.rowKey;
        const row = activeTab ? undefined : rows.find((r) => r.id === key);
        if (row && rowInertReason(row) === undefined) {
            void act("definition", entryOf(list, row));
        }
    };

    return (
        <ViewPinsProvider pins={pins}>
            <Shell
                style={
                    {
                        "--rail-width": `${rail.railWidth.size}px`,
                    } as React.CSSProperties
                }
            >
                <RailTree
                    rail={rail}
                    onOpen={(node) => void openEntry(node)}
                    onMenu={(x, y, node) => openMenu(x, y, node, -1)}
                    onSetMenu={(x, y, node) => setSetMenuAt({ x, y, node })}
                />
                <main className="page">
                    <TabStrip
                        label={l10n.t("Open entries")}
                        home={list.label}
                        tabs={tabs.previews.map((t) => ({
                            key: t.key,
                            label: t.item.row.name,
                            pinned: t.pinned,
                        }))}
                        active={tabs.active}
                        onHome={() => setTabs((known) => showTable(known))}
                        onSelect={(key) =>
                            setTabs((known) => ({ ...known, active: key }))
                        }
                        onPin={(key) => setTabs((known) => pinTab(known, key))}
                        onClose={(key) =>
                            setTabs((known) => closeTab(known, key))
                        }
                    />
                    <header className="crumbs">
                        <IconButton
                            icon="revealInTree"
                            title={l10n.t("Reveal in tree")}
                            onClick={() =>
                                void rail.revealInTree(
                                    activeTab ??
                                        (selectedRow !== null && rail.current
                                            ? rail.current
                                            : list),
                                )
                            }
                        />
                        {crumbs.map((node, i) => (
                            <span key={node.key} className="crumb-step">
                                {i > 0 && <Separator />}
                                {i < crumbs.length - 1 ? (
                                    <button
                                        type="button"
                                        className="crumb"
                                        onClick={() =>
                                            node.kind === "list"
                                                ? select(node)
                                                : void openEntry(node)
                                        }
                                    >
                                        {nodeName(node)}
                                    </button>
                                ) : (
                                    <b>{nodeName(node)}</b>
                                )}
                            </span>
                        ))}
                        {!activeTab && (
                            <span className="end crumb-tools">
                                {l10n.t(
                                    "{0} of {1}",
                                    rows.length.toLocaleString(),
                                    total.toLocaleString(),
                                )}
                                {/* The project's localisation itself, which no entry stands for (#386). */}
                                {isLocalisationList(list.page) && (
                                    <>
                                        <IconButton
                                            icon="open"
                                            title={l10n.t("Open file")}
                                            disabled={
                                                !isTextList(list.page) ||
                                                total === 0
                                            }
                                            disabledReason={
                                                isTextList(list.page)
                                                    ? l10n.t(
                                                          "No text file in this project",
                                                      )
                                                    : l10n.t(
                                                          "A credits file opens beneath its language",
                                                      )
                                            }
                                            onClick={() =>
                                                post({
                                                    type: "runProject",
                                                    action: "openTextFile",
                                                })
                                            }
                                        />
                                        <IconButton
                                            icon="add"
                                            title={l10n.t(
                                                "New localisation project",
                                            )}
                                            onClick={() =>
                                                post({
                                                    type: "runProject",
                                                    action: "newLocalisationProject",
                                                })
                                            }
                                        />
                                        <IconButton
                                            icon="convertFormat"
                                            title={l10n.t(
                                                "Set localisation project format",
                                            )}
                                            onClick={() =>
                                                post({
                                                    type: "runProject",
                                                    action: "setLocalisationFormat",
                                                })
                                            }
                                        />
                                    </>
                                )}
                            </span>
                        )}
                        {/* The grid is no page of tiles: its tools are its own. */}
                        {activeTab && !grid && (
                            <span className="end crumb-tools">
                                {/* The tiles the page gained since its layout was saved: reported, never placed (#347). */}
                                {newTiles !== null && (
                                    <span className="new-tiles">
                                        <Icon name="warning" size={14} />
                                        {newTiles}
                                    </span>
                                )}
                                {arranging && activePreview?.page && (
                                    <span className="arranging-note">
                                        {l10n.t(
                                            "Arranging - {0}",
                                            pageDefinitionLabel(
                                                activePreview.page,
                                            ),
                                        )}
                                    </span>
                                )}
                                {/* A page action: the page becomes its own editor until Done (#347). */}
                                <IconButton
                                    icon="arrangeTiles"
                                    title={l10n.t("Arrange tiles")}
                                    pressed={arranging}
                                    disabled={!activePreview?.layout}
                                    disabledReason={l10n.t(
                                        "Arrange tiles - No preview page",
                                    )}
                                    onClick={() => setArranging((on) => !on)}
                                />
                            </span>
                        )}
                    </header>
                    {grid ? (
                        <div className="loc-page">
                            <LocalisationPage
                                page={grid.page}
                                files={grid.files}
                                label={grid.label}
                                language={
                                    activeTab
                                        ? (gridLanguage[tabKey(activeTab)] ??
                                          null)
                                        : null
                                }
                            />
                        </div>
                    ) : activeTab ? (
                        <TabContent
                            node={activeTab}
                            preview={previews[tabKey(activeTab)]}
                            result={rail.nodes[activeTab.key] ?? null}
                            layers={layers}
                            onOpen={(entry) => void openEntry(entry)}
                            onAct={(action) => void act(action, activeTab)}
                            onRemoveTile={(preview, id) =>
                                void removeTile(activeTab, preview, id)
                            }
                            arranging={arrangement}
                        />
                    ) : (
                        <ListPage
                            label={list.label}
                            rows={filteredRows(rows, columnFilter)}
                            loaded={rows.length}
                            total={total}
                            loading={lists.loading}
                            layers={layers}
                            selectedId={selectedRow}
                            sightId={sight}
                            onSighted={() => setSight(null)}
                            nodeOf={(row) => rail.nodes[entryOf(list, row).key]}
                            onHover={(row) =>
                                void rail.fetchNode(entryOf(list, row))
                            }
                            onSelect={(row, via) => {
                                const entry = entryOf(list, row);
                                // Chosen in the table itself, which keeps it in sight as it is chosen.
                                setSight(null);
                                select(entry);
                                // A click is a choice of that entry, so its relations open beneath it in
                                // the rail; the keys only pass over rows, and opening every one they pass
                                // would unfold the whole list.
                                if (via === "click") {
                                    rail.expand(entry, true);
                                }
                            }}
                            onAct={(action, row) =>
                                void act(action, entryOf(list, row))
                            }
                            onMenu={(x, y, row, index, copy) =>
                                openMenu(x, y, entryOf(list, row), index, copy)
                            }
                            onMore={() =>
                                void lists.load(list, filter, sort, rows.length)
                            }
                            onAll={() =>
                                void lists.load(
                                    list,
                                    filter,
                                    sort,
                                    rows.length,
                                    Infinity,
                                )
                            }
                            whole={lists.maxRows === null}
                            sort={sort ?? null}
                            onSort={lists.sortBy}
                            columnKeys={listColumns(
                                kindOf(list),
                                list.parent?.relation,
                                list.role,
                            )}
                            valueLabel={valueColumnLabel(
                                kindOf(list),
                                list.parent?.relation,
                            )}
                            groupLabel={groupColumnLabel(list.parent?.relation)}
                            valueOf={(row) =>
                                rowValueLabel(list.parent?.relation, row)
                            }
                            layout={readColumnLayout(
                                columnTable(kindOf(list)),
                                listColumns(
                                    kindOf(list),
                                    list.parent?.relation,
                                    list.role,
                                ),
                            )}
                            onResize={(widths) => {
                                for (const [key, width] of Object.entries(
                                    widths,
                                )) {
                                    writeColumnWidth(
                                        columnTable(kindOf(list)),
                                        key,
                                        width,
                                    );
                                }
                                lists.columnsMoved();
                            }}
                            onMove={(from, to) => {
                                const table = columnTable(kindOf(list));
                                writeColumnOrder(
                                    table,
                                    moveColumn(
                                        readColumnLayout(
                                            table,
                                            listColumns(
                                                kindOf(list),
                                                list.parent?.relation,
                                                list.role,
                                            ),
                                        ).order,
                                        from,
                                        to,
                                    ),
                                );
                                lists.columnsMoved();
                            }}
                            filter={(column) =>
                                columnFilterOf(
                                    column,
                                    columnFilter,
                                    lists.applyColumnFilters,
                                    {
                                        rows,
                                        kinds: lists.kinds,
                                        factions: lists.factions,
                                        layers,
                                    },
                                )
                            }
                            filtered={columnFiltersActive(columnFilter)}
                            onClearFilters={() =>
                                lists.applyColumnFilters(NO_COLUMN_FILTERS)
                            }
                            search={
                                <ListSearch
                                    open={lists.searchOpen}
                                    onOpen={lists.setSearchOpen}
                                    pattern={
                                        lists.drafts[list.key] ?? filter.query
                                    }
                                    search={filter}
                                    resting={resting}
                                    pinReason={
                                        list.parent
                                            ? l10n.t(
                                                  "Pins apply to the lists at the top",
                                              )
                                            : undefined
                                    }
                                    pinned={
                                        list.parent ? null : lists.originsPinned
                                    }
                                    kindsPinned={
                                        list.parent ? null : lists.kindsPin
                                    }
                                    kinds={lists.kinds}
                                    factionsPinned={
                                        list.parent ? null : lists.factionsPin
                                    }
                                    factions={lists.factions}
                                    layers={layers}
                                    onPattern={lists.typePattern}
                                    onChange={(patch) =>
                                        lists.applySearch(list.key, patch)
                                    }
                                    onPin={() => lists.setPin(filter.origins)}
                                    onUnpin={() => lists.setPin(null)}
                                    onPinKinds={() =>
                                        lists.setKindsPin(filter.kinds)
                                    }
                                    onUnpinKinds={() => lists.setKindsPin(null)}
                                    onPinFactions={() =>
                                        lists.setFactionsPin(filter.factions)
                                    }
                                    onUnpinFactions={() =>
                                        lists.setFactionsPin(null)
                                    }
                                    onReset={lists.resetSearch}
                                />
                            }
                        />
                    )}
                </main>
                {setMenuAt && (
                    <EntryMenu
                        x={setMenuAt.x}
                        y={setMenuAt.y}
                        choices={[
                            [
                                campaignSetMenu(
                                    setMenuAt.node.rows,
                                    setMenuAt.node.named,
                                ).choice,
                            ],
                        ]}
                        onAct={() => {
                            const { label, rows, named } = setMenuAt.node;
                            const { setAt } = campaignSetMenu(rows, named);
                            if (setAt) {
                                post({
                                    type: "renameSet",
                                    set: label,
                                    at: setAt,
                                });
                            }
                        }}
                        onClose={closeSetMenu}
                    />
                )}
                {menu && (
                    <EntryMenu
                        x={menu.x}
                        y={menu.y}
                        // The table names its rows by their id; a menu opened in the rail has no row
                        // to follow.
                        anchorKey={
                            menu.anchor === -1 ? undefined : menu.node.row.id
                        }
                        choices={withCopies(
                            menuChoices(
                                actionChoices(
                                    !!menu.node.row.page,
                                    rail.nodes[menu.node.key]?.actions,
                                    rail.nodes[menu.node.key]?.open,
                                ),
                            ),
                            menu.copy,
                        )}
                        onAct={(action) => {
                            if (action === "copyCell") {
                                post({
                                    type: "copy",
                                    text: menu.copy?.cell?.text ?? "",
                                });
                            } else if (action === "copyRow") {
                                post({
                                    type: "copy",
                                    text: menu.copy?.row ?? "",
                                });
                            } else {
                                void act(action, menu.node);
                            }
                        }}
                        onClose={closeMenu}
                    />
                )}
            </Shell>
        </ViewPinsProvider>
    );
}

function Separator(): React.JSX.Element {
    return (
        <span className="sep" aria-hidden="true">
            <Icon name="collapsed" size={12} />
        </span>
    );
}

createRoot(document.getElementById("root")!).render(
    <PartBoundary part="page">
        <App />
    </PartBoundary>,
);

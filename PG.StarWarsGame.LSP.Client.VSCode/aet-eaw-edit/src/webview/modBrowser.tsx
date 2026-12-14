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
import styled from "styled-components";

import { GET_ENCYCLOPEDIA_ENTRY } from "../protocol/encyclopedia";
import type { GetEncyclopediaEntryResult } from "../protocol/encyclopedia";
import { GET_MODEL_DETAIL } from "../protocol/modelPreview";
import type { GetModelDetailResult } from "../protocol/modelPreview";
import {
    GET_SYMBOL_NODE,
    GET_SYMBOL_OUTLINE,
    GET_SYMBOL_PAGE,
    GET_SYMBOL_PREVIEW,
    SET_TILE_LAYOUT,
    GetSymbolNodeResult,
    GetSymbolOutlineResult,
    GetSymbolPageParams,
    GetSymbolPreviewResult,
    SymbolFactionCount,
    SymbolKindCount,
    SymbolOutline,
    SymbolPageSummary,
    SymbolParent,
    SymbolRelation,
    SymbolRow,
    SymbolStep,
    TileLayout,
} from "../protocol/modBrowser";
import { pickShipName } from "../shipNamePick";
import { EncyclopediaCard } from "./encyclopediaCard";
import { factionModes, factionSlotOf } from "./encyclopediaModes";
import {
    ColumnFilter,
    DataColumn,
    DataTable,
    SelectedVia,
} from "./shared/DataTable";
import { menuAction, RowMenuFrame } from "./shared/RowMenu";
import { TabStrip } from "./shared/TabStrip";
import {
    ActionChoice,
    actionChoices,
    actionItems,
    arrangeGroups,
    campaignSetMenu,
    branchesOf,
    ColumnFilters,
    columnFiltersActive,
    columnTable,
    awayFromRest,
    filterActive,
    filteredRows,
    footLabel,
    groupColumnLabel,
    groupIcon,
    groupSummary,
    isGenericRelation,
    isReference,
    keptOnRefresh,
    kindChoices,
    factionChoices,
    listColumns,
    listKind,
    isLocalisationList,
    isTextList,
    LANGUAGE_FILES,
    languageAbove,
    listedInPlace,
    loadedKindCounts,
    loadedFactionCounts,
    MAX_TREE_DEPTH,
    menuChoices,
    nextOffset,
    NO_COLUMN_FILTERS,
    NO_FILTER,
    ORIGIN_PIN_PATH,
    KINDS_PIN_PATH,
    FACTIONS_PIN_PATH,
    samePick,
    originsOfPin,
    pinnedOrigins,
    restingFilter,
    restsAt,
    opensOutline,
    originChoices,
    originLabel,
    pageIcon,
    pageLabel,
    pathAbove,
    pinnedLevels,
    pinnedTop,
    RailBranch,
    railRelations,
    railEntryName,
    railEntryTitle,
    reasonLabel,
    relationIcon,
    relationLabel,
    roleIcon,
    rowInertReason,
    rowTypeLabel,
    rowValueLabel,
    sameId,
    SearchFilter,
    storyEntryIcon,
    ungroupedLabel,
    valueColumnLabel,
    walkRail,
    newTilesNotice,
    pageDefinitionLabel,
    withoutTile,
} from "./modBrowserModel";
import type { Arranging } from "./modBrowserArrange";
import { ACTION_ICONS, PreviewPage } from "./modBrowserPreview";
import { LocalisationPage } from "./loc/LocalisationPage";
import {
    closeTab,
    NO_TABS,
    openPreview,
    pinTab,
    showTable,
    Tabs,
} from "./shared/editorTabs";
import { Button } from "./shared/Button";
import { IconButton } from "./shared/Button";
import {
    dockChromeCss,
    dockHeaderCss,
    pillSelectCss,
    problemsPanelCss,
    searchPlateCss,
} from "./shared/dockChrome";
import { Field } from "./shared/Field";
import { hoverGround, onSelected, onWash } from "./shared/grounds";
import { Icon, IconName } from "./shared/Icon";
import { ModeSelector } from "./shared/ModeSelector";
import { PillMultiSelect } from "./shared/PillMultiSelect";
import { SearchPlate } from "./shared/SearchPlate";
import { compileMatcher } from "./shared/searchPattern";
import { LIST_SEARCH_DEBOUNCE_MS } from "./shared/useDebounced";
import { readPanelSize, writePanelSize } from "../shared/panelLayout";
import { DEFAULT_MAX_ROWS } from "../shared/modBrowserRows";
import { initPanelLayout } from "./shared/panelLayoutBridge";
import { treeStep } from "./shared/rovingFocus";
import {
    moveColumn,
    readColumnLayout,
    writeColumnOrder,
    writeColumnWidth,
} from "./shared/tableColumns";
import type { ColumnLayout } from "./shared/tableColumns";
import { whenCurrent } from "./shared/whenCurrent";
import type { SortState } from "./shared/tableSort";
import { useEdgeResize } from "./shared/useEdgeResize";
import { createRequester } from "./shared/hostRequest";
import { useViewPinStore, ViewPinsProvider } from "./shared/viewPins";
import {
    hostAnswer,
    poster,
    transport,
    useHostMessages,
    vscodeApi,
} from "./shared/vscodeApi";
import { readTexture, type TextureReading } from "./texture/textureReading";
import { readSound, type SoundReading } from "./sound/soundReading";
import { textureCanvasCss } from "./texture/textureCanvasCss";
import { soundCanvasCss } from "./sound/soundCanvasCss";
import type {
    ModBrowserToHost,
    ModBrowserToWebview,
    ModBrowserEntryTarget,
    ModBrowserPath,
    ModBrowserTarget,
} from "../protocol/panels/modBrowser";
import { pathKey } from "../pathKey";
const post = poster<ModBrowserToHost>();
initPanelLayout(vscodeApi);

/** The rail's remembered width, as every panel keeps its own. */
const RAIL_WIDTH_KEY = "modBrowser.rail";

/** The card at twice the game's size: legible, and still small enough to sit beside the header. */
const CARD_ZOOM = 2;
/** How long the pointer rests on a row before its actions are asked for. */
const HOVER_DELAY_MS = 250;

/**
 * One request to this panel's project's server, relayed by the panel; null when the server answered
 * nothing, or did not answer in time - the relay used to wait for ever on a lost reply.
 */
const request = createRequester(transport);

/** A model's detail for its preview's tree: one function, so the tile asks once per model. */
function loadModelDetail(model: string): Promise<GetModelDetailResult | null> {
    return request(GET_MODEL_DETAIL, {
        modelReference: model,
    });
}

/** How many texture readings are kept: a texture's two tiles share one, and a few tabs' stay at hand. */
const TEXTURE_READINGS_KEPT = 8;
const textureReadings = new Map<string, Promise<TextureReading>>();
let textureRequests = 0;

/**
 * A texture's reading for its Picture and Texture tiles (#498): its bytes from the host, decoded once
 * for both. The newest few are kept, so a tab opened again does not ask again; a refresh lets them go.
 */
function loadTexture(name: string): Promise<TextureReading> {
    const key = name.toLowerCase();
    const held = textureReadings.get(key);
    if (held !== undefined) {
        return held;
    }

    const request = ++textureRequests;
    const reading = hostAnswer<ModBrowserToWebview, TextureReading>((msg) =>
        msg.type !== "texture" || msg.request !== request
            ? undefined
            : msg.data
              ? readTexture(msg.data)
              : {
                    texture: null,
                    facts: null,
                    reason: msg.error ?? l10n.t("No file found"),
                },
    );
    post({ type: "requestTexture", name, request });

    textureReadings.set(key, reading);
    while (textureReadings.size > TEXTURE_READINGS_KEPT) {
        textureReadings.delete(textureReadings.keys().next().value!);
    }
    return reading;
}

const SOUND_READINGS_KEPT = 8;
const soundReadings = new Map<string, Promise<SoundReading>>();
let soundRequests = 0;

/**
 * A sound's reading for its Waveform and Sound tiles (#499): its bytes from the host, decoded once for
 * both. The newest few are kept, as textures' are.
 */
function loadSound(path: string): Promise<SoundReading> {
    const key = pathKey(path);
    const held = soundReadings.get(key);
    if (held !== undefined) {
        return held;
    }

    const request = ++soundRequests;
    const reading = hostAnswer<ModBrowserToWebview, SoundReading>((msg) =>
        msg.type !== "sound" || msg.request !== request
            ? undefined
            : msg.data
              ? readSound(msg.data)
              : {
                    audio: null,
                    facts: null,
                    reason: msg.error ?? l10n.t("No file found"),
                },
    );
    post({ type: "requestSound", path, request });

    soundReadings.set(key, reading);
    while (soundReadings.size > SOUND_READINGS_KEPT) {
        soundReadings.delete(soundReadings.keys().next().value!);
    }
    return reading;
}

// ── the tree ───────────────────────────────────────────────────────────────

/** A list: one of the outline's, or one relation of an entry. */
interface ListNode {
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
interface EntryNode {
    kind: "entry";
    key: string;
    page: string;
    row: SymbolRow;
    /** What the rail names a part of an entry by: what it is to that entry - its story - not its own name. */
    as?: string;
    trail: RailNode[];
}

type RailNode = ListNode | EntryNode;

/**
 * A group of a list's rows (#497): a campaign set. It folds and nothing else - it has no page of
 * its own, and is no step of a path or of the breadcrumb.
 */
interface GroupNode {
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
interface FoldNode {
    kind: "fold";
    key: string;
    label: string;
    /** The entries its relations hold; null while one of them is not counted yet. */
    count: number | null;
    entry: EntryNode;
    relations: SymbolRelation[];
}

/** Anything the rail draws a row for. */
type RailItem = RailNode | GroupNode | FoldNode;

/** A node that only folds: it has no page, and choosing it folds or unfolds it. */
function onlyFolds(node: RailItem): node is GroupNode | FoldNode {
    return node.kind === "group" || node.kind === "fold";
}

function groupKey(list: ListNode, group: string): string {
    return `${list.key}\ngroup:${group}`;
}

/** The node of the rows of no group, for a list that gives them one. */
function ungroupedKey(list: ListNode): string {
    return `${list.key}\nungrouped`;
}

function foldKey(entry: EntryNode): string {
    return `${entry.key}\nrelations`;
}

/** One list's loaded rows, as the rail shows them. */
interface Loaded {
    rows: SymbolRow[];
    total: number;
}

function entryOf(list: ListNode, row: SymbolRow): EntryNode {
    return {
        kind: "entry",
        key: `${list.key}\n${row.id}`,
        page: row.page ?? list.page,
        row,
        trail: [...list.trail, list],
    };
}

function relationOf(entry: EntryNode, relation: SymbolRelation): ListNode {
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

function nodeName(node: RailNode): string {
    return node.kind === "entry" ? node.row.name : node.label;
}

/**
 * A row's name in the rail, and what stands beside it: a part by what it is to its entry, a
 * campaign under its set by the faction it is played as, anything else by its own name.
 */
function railName(node: RailItem): { label: string; aside?: string } {
    if (node.kind !== "entry") {
        return { label: node.label };
    }
    return node.as
        ? { label: node.as }
        : railEntryName(node.row, relationOfEntry(node));
}

/** The relation an entry is a row of; none for a row of an outline's list. */
function relationOfEntry(node: EntryNode): string | undefined {
    const home = node.trail[node.trail.length - 1];
    return home?.kind === "list" ? home.parent?.relation : undefined;
}

/** What a rail row hints at beyond what it shows: who plays a story's faction, and its manifest. */
function railTitle(node: RailItem): string | undefined {
    if (node.kind === "group") {
        return node.title;
    }
    if (node.kind !== "entry") {
        return undefined;
    }
    return railEntryTitle(node.row, relationOfEntry(node));
}

/** The entries above an entry in its dossier, as it is asked for with; none for a root. */
function pathOf(node: EntryNode): SymbolStep[] | undefined {
    const path = pathAbove(node.trail);
    return path.length > 0 ? path : undefined;
}

/** The entries above the entry a relation is of; none for a list of an outline or a root's relation. */
function pathOfList(node: ListNode): SymbolStep[] | undefined {
    const path = node.parent ? pathAbove(node.trail.slice(0, -1)) : [];
    return path.length > 0 ? path : undefined;
}

/** The kind a list's rows are of (#497): what its columns and their arrangement are kept by. */
function kindOf(list: ListNode): string {
    return listKind(list.page, list.parent?.relation, list.lists);
}

/** Any number of picks, with one put in or taken out. */
function toggled(values: readonly string[], value: string): string[] {
    return values.includes(value)
        ? values.filter((v) => v !== value)
        : [...values, value];
}

/** What a list's rows are asked for with: where it is, its search and its sort. */
function pageRequest(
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

/** A node's picture: an entry and an outline list by their type, a relation by what it holds. */
function nodeIcon(node: RailItem): IconName {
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
interface RailRow {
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

/** An entry's tab: one per entry, however many paths in the rail lead to it. */
function tabKey(node: EntryNode): string {
    return `${node.page}\n${node.row.id}`;
}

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

/** An open context menu: where, and on which entry. */
interface Menu {
    x: number;
    y: number;
    node: EntryNode;
    /** The table row it was opened on, followed so the menu closes when it scrolls away; -1 in the rail. */
    anchor: number;
}

// ── state ──────────────────────────────────────────────────────────────────

type Filter = SearchFilter;

/**
 * The ship name drawn for each object, kept for the panel's life - the encyclopedia panel's rule:
 * the engine picks at random, and re-picking on every open would reshuffle the card.
 */
const shipNames = new Map<string, string | null>();

function App(): React.JSX.Element {
    const [outline, setOutline] = useState<SymbolOutline | null>(null);
    /** The outline shown, for the message handler, which outlives every render. */
    const shownOutline = useRef<SymbolOutline | null>(null);
    const [summary, setSummary] = useState<GetSymbolOutlineResult | null>(null);
    /**
     * The pills' pins, as the project's view state keeps them (#381): the Origin pill's projects by
     * name, the Behaves like pill's kinds, the Affiliation pill's factions (#286). Every list without
     * a pick of its own starts at them.
     */
    const pins = useViewPinStore(request);
    const originPin = pins.at(ORIGIN_PIN_PATH);
    const kindsPin = pins.at(KINDS_PIN_PATH);
    const factionsPin = pins.at(FACTIONS_PIN_PATH);
    /** The outline the summary is of: a target waits for its own outline's (#386). */
    const [summaryOf, setSummaryOf] = useState<SymbolOutline | null>(null);
    /** An entry a command asked the browser to go to, until the outline it is in is listed. */
    const [target, setTarget] = useState<ModBrowserTarget | null>(null);
    /** What is selected - in the rail and, when it is one of its rows, in the table. */
    const [current, setCurrent] = useState<RailNode | null>(null);
    /** The list the table's tab shows. */
    const [tableList, setTableList] = useState<ListNode | null>(null);
    const [tabs, setTabs] = useState<Tabs<EntryNode>>(NO_TABS);
    /** The language each open grid shows alone (#386): the one its file was opened beneath, or none. */
    const [gridLanguage, setGridLanguage] = useState<
        Record<string, string | null>
    >({});
    const [expanded, setExpanded] = useState<Set<string>>(new Set());
    /**
     * Every list's loaded rows, the table's among them. The rail draws a list's children from here,
     * so a list keeps its rows - searched and paged as the table left them - after the table moves
     * on to one of its entries or their relations.
     */
    const [loaded, setLoaded] = useState<Record<string, Loaded>>({});
    const [nodes, setNodes] = useState<Record<string, GetSymbolNodeResult>>({});
    /** Each opened entry's preview, by its tab. */
    const [previews, setPreviews] = useState<
        Record<string, GetSymbolPreviewResult>
    >({});
    /** Whether the open entry's page is being arranged (#347); left when another tab opens. */
    const [arranging, setArranging] = useState(false);
    /** The latest layout save: an answer to an older one never overwrites what was changed since. */
    const layoutSaves = useRef(0);
    // Arranging is of the entry on screen: another tab leaves it.
    useEffect(() => setArranging(false), [tabs.active]);
    const [kinds, setKinds] = useState<SymbolKindCount[]>([]);
    const [factions, setFactions] = useState<SymbolFactionCount[]>([]);
    const [loading, setLoading] = useState(false);
    /**
     * Each list's search, by its key: going back to a list finds it as it was left, with the same
     * rows the rail draws for it.
     */
    const [filters, setFilters] = useState<Record<string, Filter>>({});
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
    const [refreshed, setRefreshed] = useState(0);
    const [menu, setMenu] = useState<Menu | null>(null);
    const closeMenu = useCallback(() => setMenu(null), []);
    const [setMenuAt, setSetMenuAt] = useState<SetMenu | null>(null);
    const closeSetMenu = useCallback(() => setSetMenuAt(null), []);
    /** The rail row the keys act on, as VS Code's tree focuses one; the selection follows it. */
    const [focusKey, setFocusKey] = useState<string | null>(null);
    const railRef = useRef<HTMLElement>(null);
    // What the editor's Go to Definition command does here, as the browser stands at the last draw.
    const definitionAtKeys = useRef<() => void>(() => undefined);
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

    useHostMessages<ModBrowserToWebview>((msg) => {
        if (
            msg.type === "outline" &&
            msg.outline &&
            opensOutline(shownOutline.current, msg.outline)
        ) {
            shownOutline.current = msg.outline;
            setOutline(msg.outline);
            setCurrent(null);
            setTableList(null);
            setTabs(NO_TABS);
            setExpanded(new Set());
            setLoaded({});
            setNodes({});
            setPreviews({});
            setFilters({});
            setColumnFilters({});
            setSorts({});
            setDrafts({});
            typing.current.forEach((timer) => window.clearTimeout(timer));
            typing.current.clear();
            mostRows.current.clear();
        }
        // The index changed: what was loaded may be stale, so it is asked again.
        if (msg.type === "refresh") {
            textureReadings.clear();
            soundReadings.clear();
            setRefreshed((n) => n + 1);
        }
        // The setting changed: what was loaded is asked for again by its new number. The first
        // one comes before the outline, with nothing loaded.
        if (msg.type === "maxRows") {
            setMaxRows(msg.maxRows);
            if (shownOutline.current !== null) {
                startOver.current = true;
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
                    setTableList((open) => open ?? firstList);
                    setExpanded((open) => new Set(open).add(first.page));
                }
            },
        );
    }, [outline, refreshed]);

    const list = tableList;
    shownList.current = list?.key ?? null;

    /**
     * Scrolls the rail until a row stands in its own place in sight, below what is pinned above it. From
     * under the pinned rows (`above`), from past either edge (`nearest`), or into the middle where it is
     * past one (`centre`).
     */
    const bringIntoSight = (
        index: number,
        depth: number,
        from: "above" | "nearest" | "centre",
    ): void => {
        const rail = railRef.current;
        const row = rail?.querySelector<HTMLElement>(`[data-index="${index}"]`);
        if (!rail || !row?.parentElement) {
            return;
        }
        // Its branch's place: the row's own is where it is pinned.
        const top =
            row.parentElement.getBoundingClientRect().top -
            rail.getBoundingClientRect().top;
        const first = pinnedTop(Math.min(depth, pinned));
        const last = rail.clientHeight - row.offsetHeight;
        if (top >= first && (top <= last || from === "above")) {
            return;
        }
        rail.scrollTop +=
            top - (from === "centre" ? last / 2 : top < first ? first : last);
    };

    // The rail is there once something is listed, and pins as many levels as its height has room for.
    const listed = outline !== null && summary !== null && list !== null;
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
    /** The pinned origins, as the pill's values; null while nothing is pinned. */
    const originsPinned = originsOfPin(originPin, summary?.layers ?? []);
    /** The search a list without one of its own is at, and the plate's reset goes back to. */
    const restingOf = (node: ListNode | null): Filter =>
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
            applied: Filter,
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
                if (!listedInPlace(r) || !loaded[relation.key]) {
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
                    void fetchList(relationOf(node, relation), again);
                }
            }
        }
        return result;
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
            void fetchList(node);
        }
    };

    /** The table's tab shows a list, with the search that list was left with. */
    const showList = (list: ListNode) => {
        setTableList(list);
        setTabs((open) => showTable(open));
    };

    const select = (node: RailNode) => {
        if (node.kind === "list") {
            showList(node);
            expand(node, true);
        } else {
            // The file of the grid that is open, picked beneath another of its languages: the grid is
            // re-aimed where it stands, with what is staged in it, instead of being left (#386).
            const open = tabs.previews.find((t) => t.key === tabs.active)?.item;
            if (
                open !== undefined &&
                tabKey(open) === tabKey(node) &&
                nodes[open.key]?.grid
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
                    expand({ key: groupKey(home, node.row.group) }, true);
                }
            }
            void fetchNode(node);
        }
        setCurrent(node);
    };

    /** Goes to where a row's definition is, for one that names a place rather than a page. */
    const goToRow = (row: SymbolRow): void => {
        if (row.location) {
            post({
                type: "openLocation",
                uri: row.location.uri,
                line: row.location.line,
            });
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
        const opened = await fetchNode(node);
        if (opened?.open?.reason) {
            select(node);
            return;
        }
        if (opened?.opens) {
            const held = await heldBy(node, opened, opened.opens.id);
            if (held) {
                expand(node, true);
                await openEntry(held);
            }
            return;
        }
        expand(node, true);
        setCurrent(node);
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
            const row = await rowOf(list, id);
            if (row) {
                return entryOf(list, row);
            }
        }
        return undefined;
    };

    /** The entry's preview, asked for once per entry, and again when the index has changed (`again`). */
    const fetchPreview = async (
        node: EntryNode,
        again = false,
    ): Promise<void> => {
        const key = tabKey(node);
        if (previews[key] && !again) {
            return;
        }
        const result = await request(GET_SYMBOL_PREVIEW, {
            page: node.page,
            id: node.row.id,
        });
        setPreviews((known) => ({
            ...known,
            [key]: result ?? { adapter: null, tiles: [] },
        }));
    };

    /**
     * Takes a removed tile out of the page's saved layout (#347). The layout is the page's, so every
     * open entry of that page is asked for again; the one on screen first.
     */
    /**
     * Keeps a layout as the page's, or resets the page with none (#347). The open preview takes it
     * at once; the layout is the page's, so every open entry of that page is then asked for again,
     * the one on screen first.
     */
    const saveLayout = async (
        node: EntryNode,
        preview: GetSymbolPreviewResult,
        layout: TileLayout | null,
    ): Promise<void> => {
        if (!preview.page) {
            return;
        }
        const key = tabKey(node);
        const save = ++layoutSaves.current;
        if (layout) {
            setPreviews((known) => ({
                ...known,
                [key]: {
                    ...(known[key] ?? preview),
                    layout,
                    columns: layout.columns,
                    saved: true,
                },
            }));
        }
        await request(SET_TILE_LAYOUT, { page: preview.page, layout });
        if (save !== layoutSaves.current) {
            return;
        }
        setPreviews((known) =>
            Object.fromEntries(
                Object.entries(known).filter(
                    ([k, p]) => k === key || p.page !== preview.page,
                ),
            ),
        );
        await fetchPreview(node, true);
    };

    /** Takes a removed tile out of the page's saved layout (#347). */
    const removeTile = (
        node: EntryNode,
        preview: GetSymbolPreviewResult,
        id: string,
    ): Promise<void> =>
        preview.layout
            ? saveLayout(node, preview, withoutTile(preview.layout, id))
            : Promise.resolve();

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
            const searched: Filter = { ...NO_FILTER, query: id };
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
                const held = (await fetchNode(entry))?.relations.find(
                    (r) => r.relation === step.relation,
                );
                if (held === undefined) {
                    break;
                }
                expand(entry, true);
                list = relationOf(entry, held);
            }
            const row = await rowOf(list, step.id);
            if (row === undefined) {
                break;
            }
            expand(list, true);
            if (row.group) {
                expand({ key: groupKey(list, row.group) }, true);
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
                    await rowOf(step, row.id);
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
            const file = (await fetchNode(node))?.file;
            if (file) {
                post({ type: "reveal", path: file });
            }
        } else if (action === "definition") {
            const location = (await fetchNode(node))?.location;
            if (location) {
                post({
                    type: "openLocation",
                    uri: location.uri,
                    line: location.line,
                });
            }
        } else if (FILE_ACTIONS.has(action)) {
            // Of a set of language files, the one in the language the entry is listed under.
            const path = node.row.file ?? (await fetchNode(node))?.file;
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
                story: (await fetchNode(node))?.story,
            });
        }
    };

    const openMenu = (
        x: number,
        y: number,
        node: EntryNode,
        anchor: number,
    ) => {
        setMenu({ x, y, node, anchor });
        void fetchNode(node);
    };

    const layers = summary?.layers ?? [];

    /**
     * A column's filter in the table's header: over the loaded rows, applied at once and without
     * asking the server (#387). The type has none: a list holds one type, or its entries' types are
     * what the relation is.
     */
    const filterOfColumn = (
        column: string,
        applied: ColumnFilters,
        apply: (next: ColumnFilters) => void,
    ): ColumnFilter | undefined => {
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
                                    aria-pressed={applied.kinds.includes(
                                        k.kind,
                                    )}
                                    disabled={k.disabled}
                                    title={
                                        k.disabled
                                            ? l10n.t("None loaded")
                                            : undefined
                                    }
                                    onClick={() =>
                                        apply({
                                            ...applied,
                                            kinds: toggled(
                                                applied.kinds,
                                                k.kind,
                                            ),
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
                                            origins: toggled(
                                                applied.origins,
                                                o,
                                            ),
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
    };

    // The index changed: what the rail shows is asked for again in its place, so the tree keeps
    // the state it was drilled down to - it used to be dropped and never asked for again, which
    // folded the tree whenever a file was opened from it. What is folded away is let go.
    useEffect(() => {
        if (refreshed === 0) {
            return;
        }
        const open = shownRows.current.filter(
            (row) => row.open && row.more === undefined && !onlyFolds(row.node),
        );
        const shown = open.flatMap((row) =>
            row.node.kind === "entry"
                ? [
                      row.node.key,
                      // What stands in a relation's place is loaded under the relation's own key.
                      ...(nodes[row.node.key]?.relations ?? []).map(
                          (r) => relationOf(row.node as EntryNode, r).key,
                      ),
                  ]
                : [row.node.key],
        );
        if (tableList) {
            shown.push(tableList.key);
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
            void fetchNode(menu.node, true);
        }
        setLoaded((known) => keptOnRefresh(known, shown));
        setNodes((known) => keptOnRefresh(known, shown));
        setPreviews((known) => keptOnRefresh(known, opened.map(tabKey)));
        for (const { node } of open) {
            if (node.kind === "entry") {
                void fetchNode(node, true);
            } else if (node.kind === "list") {
                void fetchList(node, true);
            }
        }
        for (const entry of opened) {
            void fetchNode(entry, true);
            if (!nodes[entry.key]?.grid) {
                void fetchPreview(entry, true);
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- Only a change of the index asks again: the rows are read as they are at that moment.
    }, [refreshed]);

    if (outline === null || summary === null || list === null) {
        return (
            <Shell>
                <p className="empty">{l10n.t("Loading...")}</p>
            </Shell>
        );
    }

    /** The list's search, changed: the server is asked again. */
    const applySearch = (key: string, patch: Partial<Filter>): void =>
        setFilters((known) => ({
            ...known,
            [key]: { ...(known[key] ?? resting), ...patch },
        }));

    /** The pattern as typed, and the search's once the typing settles. */
    const typePattern = (query: string): void => {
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
        dropDraft(list.key);
        applySearch(list.key, { ...resting, mode: filter.mode });
    };

    /** Keeps the list's origins as the project's pin, or lets the pin go and the list with it (#381). */
    const setPin = (origins: readonly string[] | null): void => {
        const values = origins === null ? null : pinnedOrigins(origins, layers);
        if (origins === null) {
            applySearch(list.key, { origins: [] });
        }
        pins.set(ORIGIN_PIN_PATH, values);
    };

    /** Keeps the list's kinds as the project's pin, or lets the pin go and the list with it (#381). */
    const setKindsPin = (kinds: readonly string[] | null): void => {
        if (kinds === null) {
            applySearch(list.key, { kinds: [] });
        }
        pins.set(KINDS_PIN_PATH, kinds);
    };

    /** Keeps the list's factions as the project's pin, or lets the pin go and the list with it (#286). */
    const setFactionsPin = (picked: readonly string[] | null): void => {
        if (picked === null) {
            applySearch(list.key, { factions: [] });
        }
        pins.set(FACTIONS_PIN_PATH, picked);
    };

    const applyColumnFilters = (next: ColumnFilters): void =>
        setColumnFilters((known) => ({ ...known, [list.key]: next }));

    // The rail, as VS Code's tree: its visible rows in order, one of them focused, keys moving the
    // focus and the selection with it. It stops at its depth limit: the tree is recursive.
    const railRows: RailRow[] = walkRail<RailItem>(tops, {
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
    shownRows.current = railRows;
    const expandable = (row: RailRow): boolean =>
        row.more === undefined && !row.inert && !row.atLimit;
    const focused =
        railRows.find((row) => row.key === focusKey) ??
        railRows.find((row) => row.key === current?.key) ??
        railRows[0];

    /** A pinned row, gone to its own place: what folds beneath it leaves the rail there. */
    const unpin = (row: RailRow): void => {
        if (row.open && row.depth < pinned) {
            bringIntoSight(railRows.indexOf(row), row.depth, "above");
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
            select(row.node);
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
            showList(row.node);
            setCurrent(row.node);
        } else {
            select(row.node);
        }
    };

    const onRailKey = (e: React.KeyboardEvent): void => {
        const at = railRows.indexOf(focused);
        if (at < 0) {
            return;
        }
        const node = focused.node;
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (e.key === "Enter" && node.kind === "entry" && !focused.more) {
                // Enter opens; a click and the space bar only select.
                void openEntry(node);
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
            railRows.map((row) => ({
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
            focusRow(railRows[step.to]);
            railRef.current
                ?.querySelector<HTMLElement>(`[data-index="${step.to}"]`)
                ?.focus({ preventScroll: true });
            bringIntoSight(step.to, railRows[step.to].depth, "nearest");
        } else {
            unpin(focused);
            toggle(node);
        }
    };

    const renderRow = (row: RailRow, index: number): React.JSX.Element => {
        const { node } = row;
        const canOpen = expandable(row);
        // On the last level the rail shows, the twisty stays, disabled, and says why.
        const stopped = row.atLimit && row.more === undefined && !row.inert;
        const named = railName(node);
        const selected =
            row.more === undefined &&
            !onlyFolds(node) &&
            current?.key === node.key;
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
                key={row.key}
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
                tabIndex={row === focused ? 0 : -1}
                aria-level={row.depth + 1}
                aria-expanded={canOpen ? row.open : undefined}
                aria-selected={selected}
                aria-disabled={row.inert || undefined}
                title={
                    row.inert && !onlyFolds(node)
                        ? inertReason(node)
                        : railTitle(node)
                }
                onFocus={() => setFocusKey(row.key)}
                onClick={() => chooseRow(row)}
                onDoubleClick={() =>
                    node.kind === "entry" &&
                    row.more === undefined &&
                    void openEntry(node)
                }
                onContextMenu={(e) => {
                    if (node.kind === "entry" && row.more === undefined) {
                        e.preventDefault();
                        openMenu(e.clientX, e.clientY, node, -1);
                    } else if (
                        node.kind === "group" &&
                        ungroupedLabel(
                            node.list.page,
                            node.list.parent?.relation,
                        ) !== undefined
                    ) {
                        e.preventDefault();
                        setSetMenuAt({ x: e.clientX, y: e.clientY, node });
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
                            unpin(row);
                            toggle(node);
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
    };

    const activeTab =
        tabs.previews.find((t) => t.key === tabs.active)?.item ?? null;
    const shown: RailNode = activeTab ?? list;
    const activePreview = activeTab ? previews[tabKey(activeTab)] : undefined;

    /** A row of the rail with those beneath it: an open row stays in view as long as its branch does. */
    const renderBranch = (branch: RailBranch<RailRow>): React.JSX.Element => (
        <div key={branch.row.key} role="none" className="branch">
            {renderRow(branch.row, branch.index)}
            {branch.children.map(renderBranch)}
        </div>
    );
    // A part's relation is the entry that stands in its place: it is no step of its own.
    const crumbs = [...shown.trail, shown].filter(
        (node) => !(node.kind === "list" && node.part),
    );
    // The tiles the open entry's page gained since its layout was saved (#347).
    const newTiles = activeTab
        ? newTilesNotice(previews[tabKey(activeTab)]?.newTiles ?? [])
        : null;
    // A localisation file's page is the grid (#384, #386).
    const grid = activeTab ? nodes[activeTab.key]?.grid : undefined;
    const selectedRow =
        current?.kind === "entry" && current.key.startsWith(`${list.key}\n`)
            ? current.row.id
            : null;

    // The command is for the row the keys are on: the rail's focused entry, or a row of the list's
    // table that is an entry of its own. Anywhere else on the page, and with the keys outside the
    // panel, it is for nothing here.
    definitionAtKeys.current = () => {
        const at = document.hasFocus() ? document.activeElement : null;
        if (at === null) {
            return;
        }
        if (railRef.current?.contains(at)) {
            if (
                railRows.includes(focused) &&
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
                        "--rail-width": `${railWidth.size}px`,
                    } as React.CSSProperties
                }
            >
                <div className="rail-frame">
                    <nav
                        ref={railRef}
                        className="rail"
                        role="tree"
                        aria-label={l10n.t("Lists")}
                        onKeyDown={onRailKey}
                    >
                        {branchesOf(railRows).map(renderBranch)}
                    </nav>
                    <div
                        className="resize-handle-e"
                        title={l10n.t("Drag to resize")}
                        {...railWidth.handleProps}
                    />
                </div>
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
                                void revealInTree(
                                    activeTab ??
                                        (selectedRow !== null && current
                                            ? current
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
                            result={nodes[activeTab.key] ?? null}
                            layers={layers}
                            onOpen={(entry) => void openEntry(entry)}
                            onAct={(action) => void act(action, activeTab)}
                            onRemoveTile={(preview, id) =>
                                void removeTile(activeTab, preview, id)
                            }
                            arranging={
                                arranging &&
                                activePreview?.layout &&
                                activePreview.page
                                    ? {
                                          layout: activePreview.layout,
                                          defaults:
                                              activePreview.defaultLayout ??
                                              activePreview.layout,
                                          newTiles:
                                              activePreview.newTiles ?? [],
                                          saved: activePreview.saved ?? false,
                                          page: activePreview.page,
                                          onChange: (layout) =>
                                              void saveLayout(
                                                  activeTab,
                                                  activePreview,
                                                  layout,
                                              ),
                                          onReset: () =>
                                              void saveLayout(
                                                  activeTab,
                                                  activePreview,
                                                  null,
                                              ),
                                          onDone: () => setArranging(false),
                                      }
                                    : undefined
                            }
                        />
                    ) : (
                        <ListPage
                            label={list.label}
                            rows={filteredRows(rows, columnFilter)}
                            loaded={rows.length}
                            total={total}
                            loading={loading}
                            layers={layers}
                            selectedId={selectedRow}
                            nodeOf={(row) => nodes[entryOf(list, row).key]}
                            onHover={(row) =>
                                void fetchNode(entryOf(list, row))
                            }
                            onSelect={(row, via) => {
                                const entry = entryOf(list, row);
                                select(entry);
                                // A click is a choice of that entry, so its relations open beneath it in
                                // the rail; the keys only pass over rows, and opening every one they pass
                                // would unfold the whole list.
                                if (via === "click") {
                                    expand(entry, true);
                                }
                            }}
                            onAct={(action, row) =>
                                void act(action, entryOf(list, row))
                            }
                            onMenu={(x, y, row, index) =>
                                openMenu(x, y, entryOf(list, row), index)
                            }
                            onMore={() =>
                                void load(list, filter, sort, rows.length)
                            }
                            onAll={() =>
                                void load(
                                    list,
                                    filter,
                                    sort,
                                    rows.length,
                                    Infinity,
                                )
                            }
                            whole={maxRows === null}
                            sort={sort ?? null}
                            onSort={(next) =>
                                setSorts((known) => {
                                    const rest = { ...known };
                                    delete rest[list.key];
                                    return next
                                        ? { ...rest, [list.key]: next }
                                        : rest;
                                })
                            }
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
                                setColumnsMoved((n) => n + 1);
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
                                setColumnsMoved((n) => n + 1);
                            }}
                            filter={(column) =>
                                filterOfColumn(
                                    column,
                                    columnFilter,
                                    applyColumnFilters,
                                )
                            }
                            filtered={columnFiltersActive(columnFilter)}
                            onClearFilters={() =>
                                applyColumnFilters(NO_COLUMN_FILTERS)
                            }
                            search={
                                <ListSearch
                                    open={searchOpen}
                                    onOpen={setSearchOpen}
                                    pattern={drafts[list.key] ?? filter.query}
                                    search={filter}
                                    resting={resting}
                                    pinReason={
                                        list.parent
                                            ? l10n.t(
                                                  "Pins apply to the lists at the top",
                                              )
                                            : undefined
                                    }
                                    pinned={list.parent ? null : originsPinned}
                                    kindsPinned={list.parent ? null : kindsPin}
                                    kinds={kinds}
                                    factionsPinned={
                                        list.parent ? null : factionsPin
                                    }
                                    factions={factions}
                                    layers={layers}
                                    onPattern={typePattern}
                                    onChange={(patch) =>
                                        applySearch(list.key, patch)
                                    }
                                    onPin={() => setPin(filter.origins)}
                                    onUnpin={() => setPin(null)}
                                    onPinKinds={() => setKindsPin(filter.kinds)}
                                    onUnpinKinds={() => setKindsPin(null)}
                                    onPinFactions={() =>
                                        setFactionsPin(filter.factions)
                                    }
                                    onUnpinFactions={() => setFactionsPin(null)}
                                    onReset={resetSearch}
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
                        choices={menuChoices(
                            actionChoices(
                                !!menu.node.row.page,
                                nodes[menu.node.key]?.actions,
                                nodes[menu.node.key]?.open,
                            ),
                        )}
                        onAct={(action) => void act(action, menu.node)}
                        onClose={closeMenu}
                    />
                )}
            </Shell>
        </ViewPinsProvider>
    );
}

/** The context menu of an entry or of a campaign set: each item with the key that does the same, a disabled one with why. */
function EntryMenu({
    x,
    y,
    anchorKey = "",
    choices,
    onAct,
    onClose,
}: {
    x: number;
    y: number;
    /** The table row the menu follows; none for one opened in the rail. */
    anchorKey?: string;
    choices: ActionChoice[][];
    onAct: (action: string) => void;
    onClose: () => void;
}): React.JSX.Element {
    return (
        <RowMenuFrame
            x={x}
            y={y}
            anchorKey={anchorKey}
            onClose={onClose}
            focusFirst
        >
            {choices.map((group, g) => (
                <div key={g} className="menu-group">
                    {g > 0 && <div className="sep" />}
                    {group.map((c) => (
                        <button
                            key={c.action}
                            type="button"
                            role="menuitem"
                            disabled={c.disabled}
                            onClick={menuAction(() => onAct(c.action), onClose)}
                        >
                            {c.label}
                            <span className="keys">
                                {c.disabled ? c.reason : c.keys}
                            </span>
                        </button>
                    ))}
                </div>
            ))}
        </RowMenuFrame>
    );
}

function Separator(): React.JSX.Element {
    return (
        <span className="sep" aria-hidden="true">
            <Icon name="collapsed" size={12} />
        </span>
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

/** A list's rows as the shared table: a click selects, a double click or Enter opens. */
function ListPage({
    label,
    rows,
    total,
    loading,
    layers,
    selectedId,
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
    /** The row's entry as the server opened it, once it has. */
    nodeOf: (row: SymbolRow) => GetSymbolNodeResult | undefined;
    onHover: (row: SymbolRow) => void;
    onSelect: (row: SymbolRow, via: SelectedVia) => void;
    onAct: (action: string, row: SymbolRow) => void;
    onMenu: (x: number, y: number, row: SymbolRow, index: number) => void;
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
                        share: 3,
                    },
                    {
                        key: "group",
                        label: groupLabel,
                        cell: (r) => r.group ?? "",
                        dim: true,
                        share: 2,
                    },
                    {
                        key: "value",
                        label: valueLabel,
                        cell: (r) => valueOf(r),
                        share: 2,
                    },
                    {
                        key: "type",
                        label: l10n.t("Type"),
                        cell: (r) => rowTypeLabel(r),
                        dim: true,
                        share: 2,
                    },
                    {
                        key: "kinds",
                        label: l10n.t("Behaves like"),
                        cell: (r) => r.kinds.join(", "),
                        dim: true,
                        share: 2,
                    },
                    {
                        key: "factions",
                        label: l10n.t("Affiliation"),
                        cell: (r) => (r.factions ?? []).join(", "),
                        dim: true,
                        share: 2,
                    },
                    {
                        key: "origin",
                        label: l10n.t("Origin"),
                        share: 3,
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
            selected={selectedId}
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
            actions={(r, index) => (
                <RowActions
                    row={r}
                    result={nodeOf(r)}
                    onAct={(action) => onAct(action, r)}
                    onMore={(x, y) => onMenu(x, y, r, index)}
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

/**
 * An open tab's content: the preview the server's adapter lists. An entry whose preview would be its
 * header alone has none, and is only ever selected; a tab can still meet one when the index changes
 * under it, and then says so.
 */
function TabContent({
    node,
    preview,
    result,
    layers,
    onOpen,
    onAct,
    onRemoveTile,
    arranging,
}: {
    node: EntryNode;
    preview: GetSymbolPreviewResult | undefined;
    result: GetSymbolNodeResult | null;
    layers: GetSymbolOutlineResult["layers"];
    onOpen: (node: EntryNode) => void;
    onAct: (action: string) => void;
    /** Takes a removed tile out of the page's saved layout. */
    onRemoveTile: (preview: GetSymbolPreviewResult, id: string) => void;
    /** The arrange mode of the entry's page, while it is on (#347). */
    arranging?: Arranging;
}): React.JSX.Element {
    // Reached from this entry, so the way back is this entry.
    const reached = (row: SymbolRow): EntryNode => ({
        kind: "entry",
        key: `${node.key}\n${row.id}`,
        page: row.page ?? node.page,
        row,
        trail: [...node.trail, node],
    });
    const openBase = (base: string) =>
        onOpen(
            reached({
                id: base,
                name: base,
                kinds: [],
                origin: "",
                overrides: [],
                page: node.page,
            }),
        );

    if (preview === undefined) {
        return <p className="empty">{l10n.t("Loading...")}</p>;
    }
    if (!preview.adapter) {
        return <p className="empty">{l10n.t("No preview for this type")}</p>;
    }
    return (
        <PreviewPage
            tiles={preview.tiles}
            columns={preview.columns ?? 6}
            rows={preview.rows ?? 6}
            actions={result?.actions}
            layers={layers}
            handlers={{
                onOpenRow: (row) => onOpen(reached(row)),
                onOpenBase: openBase,
                onOpenLocation: (location) =>
                    post({
                        type: "openLocation",
                        uri: location.uri,
                        line: location.line,
                    }),
                onAct,
                card: (objectId, width) => (
                    <CardSection objectId={objectId} fitWidth={width} />
                ),
                modelDetail: loadModelDetail,
                texture: loadTexture,
                sound: loadSound,
                onRemoveTile: (id) => onRemoveTile(preview, id),
            }}
            arranging={arranging}
        />
    );
}

/**
 * The object's encyclopedia card with its faction switch, asked for when the entry opens. In a
 * preview tile it is scaled to the tile's width, never above twice the game's size.
 */
function CardSection({
    objectId,
    fitWidth,
}: {
    objectId: string;
    fitWidth?: number;
}): React.JSX.Element {
    const [card, setCard] = useState<GetEncyclopediaEntryResult | null>(null);
    const [factionSlot, setFactionSlot] = useState(0);

    useEffect(() => {
        let live = true;
        setCard(null);
        void request(GET_ENCYCLOPEDIA_ENTRY, {
            objectId,
        }).then((result) => {
            if (live) {
                setCard(result);
            }
        });
        return () => {
            live = false;
        };
    }, [objectId]);

    if (card === null) {
        return <p className="empty">{l10n.t("Loading...")}</p>;
    }
    if (!card.found) {
        return (
            <p className="empty">
                {l10n.t("No encyclopedia entry for '{0}'.", objectId)}
            </p>
        );
    }

    if (!shipNames.has(objectId)) {
        shipNames.set(objectId, pickShipName(card.shipNames?.names ?? []));
    }
    const shipName = shipNames.get(objectId) ?? null;
    const zoom = fitWidth
        ? Math.min(CARD_ZOOM, fitWidth / card.layout.width)
        : CARD_ZOOM;

    return (
        <div className="card">
            <EncyclopediaCard
                entry={
                    shipName === null ? card : { ...card, unitClass: shipName }
                }
                zoom={zoom}
                factionSlot={factionSlot}
            />
            <Field label={l10n.t("Faction frame")}>
                <ModeSelector
                    label={l10n.t("Faction frame")}
                    value={String(factionSlot)}
                    options={factionModes(card.chrome?.factionFrames ?? [])}
                    onSelect={(id) => setFactionSlot(factionSlotOf(id))}
                />
            </Field>
        </div>
    );
}

/**
 * A list's search (#387): the plate on the table's lower right corner. The pattern and the two pills
 * are the server's - they limit what the list holds - where a column's filter narrows the rows the
 * table has loaded.
 */
function ListSearch({
    open,
    onOpen,
    pattern,
    search,
    resting,
    pinReason,
    pinned,
    kindsPinned,
    kinds,
    factionsPinned,
    factions,
    layers,
    onPattern,
    onChange,
    onPin,
    onUnpin,
    onPinKinds,
    onUnpinKinds,
    onPinFactions,
    onUnpinFactions,
    onReset,
}: {
    open: boolean;
    onOpen: (open: boolean) => void;
    /** The pattern as typed, which the search takes once the typing settles. */
    pattern: string;
    search: SearchFilter;
    /** The search the list rests at: nothing, or the pinned origins and kinds (#381). */
    resting: SearchFilter;
    /** Why nothing is pinned on this list: it is beneath an entry. */
    pinReason?: string;
    /** The pinned origins; null while nothing is pinned. */
    pinned: string[] | null;
    /** The pinned kinds; null while nothing is pinned. */
    kindsPinned: string[] | null;
    /** Every kind the server counted over the list; none for a list without game objects. */
    kinds: SymbolKindCount[];
    /** The pinned factions; null while nothing is pinned. */
    factionsPinned: string[] | null;
    /** Every faction the server counted over the list; none for a list without game objects. */
    factions: SymbolFactionCount[];
    layers: GetSymbolOutlineResult["layers"];
    onPattern: (pattern: string) => void;
    onChange: (patch: Partial<SearchFilter>) => void;
    onPin: () => void;
    onUnpin: () => void;
    onPinKinds: () => void;
    onUnpinKinds: () => void;
    onPinFactions: () => void;
    onUnpinFactions: () => void;
    onReset: () => void;
}): React.JSX.Element {
    const picked = (
        values: readonly string[],
        none: string,
        one: (value: string) => string,
        many: string,
    ): string =>
        values.length === 0
            ? none
            : values.length === 1
              ? one(values[0])
              : many;
    const origins = picked(
        search.origins,
        l10n.t("All origins"),
        (origin) => originLabel(origin, null, layers),
        l10n.t("{0} origins", search.origins.length),
    );
    // A list without a game object behaves like no kind: the server narrows it by none, the pinned
    // ones included, so the pill shows none and is disabled. A pick of the reader's own stays, to be
    // taken back.
    const noKinds = kinds.length === 0 && samePick(search.kinds, resting.kinds);
    const kindsShown = noKinds ? [] : search.kinds;
    const behaves = picked(
        kindsShown,
        l10n.t("All kinds"),
        (kind) => kind,
        l10n.t("{0} kinds", kindsShown.length),
    );
    // As the kinds: a list that names no faction - one without a game object, or whose objects
    // have no affiliation - has none to narrow by, so the pill is disabled and shows none, a pick
    // of the reader's own excepted.
    const noFactions =
        factions.length === 0 && samePick(search.factions, resting.factions);
    const factionsShown = noFactions ? [] : search.factions;
    const affiliation = picked(
        factionsShown,
        l10n.t("All factions"),
        (faction) => faction,
        l10n.t("{0} factions", factionsShown.length),
    );
    return (
        <SearchPlate
            open={open}
            pattern={pattern}
            mode={search.mode}
            filtered={awayFromRest({ ...search, query: pattern }, resting)}
            // Compiled here as well as on the server, to say why a regular expression finds nothing.
            error={compileMatcher(pattern, search.mode).error}
            placeholder={l10n.t("Search by name")}
            title={l10n.t("Search the list")}
            resetLabel={l10n.t("Clear the search")}
            memoKey="modBrowser.searchPlate"
            onPattern={onPattern}
            onMode={(mode) => onChange({ mode })}
            onOpen={onOpen}
            onReset={onReset}
            pills={
                <>
                    <PillMultiSelect
                        icon="behaviour"
                        values={kindsShown}
                        shown={behaves}
                        title={l10n.t(
                            "{0} - {1}",
                            l10n.t("Behaves like"),
                            behaves,
                        )}
                        options={kindChoices(kinds, search.kinds).map((k) => ({
                            value: k.kind,
                            label: k.label,
                            disabledReason: k.disabled
                                ? l10n.t("None")
                                : undefined,
                        }))}
                        disabled={noKinds}
                        disabledReason={l10n.t(
                            "Only a game object behaves like a kind",
                        )}
                        clearLabel={l10n.t(
                            "Clear the filter - {0}",
                            l10n.t("Behaves like"),
                        )}
                        pin={{
                            values: kindsPinned,
                            name: l10n.t("Behaves like"),
                            disabledReason: pinReason,
                            onPin: onPinKinds,
                            onUnpin: onUnpinKinds,
                        }}
                        onToggle={(kind) =>
                            onChange({ kinds: toggled(search.kinds, kind) })
                        }
                        onClear={() => onChange({ kinds: kindsPinned ?? [] })}
                    />
                    <PillMultiSelect
                        icon="affiliation"
                        values={factionsShown}
                        shown={affiliation}
                        title={l10n.t(
                            "{0} - {1}",
                            l10n.t("Affiliation"),
                            affiliation,
                        )}
                        options={factionChoices(factions, search.factions).map(
                            (f) => ({
                                value: f.faction,
                                label: f.label,
                                disabledReason: f.disabled
                                    ? l10n.t("None")
                                    : undefined,
                            }),
                        )}
                        disabled={noFactions}
                        disabledReason={
                            kinds.length === 0
                                ? l10n.t(
                                      "Only a game object has an affiliation",
                                  )
                                : l10n.t("No affiliations")
                        }
                        clearLabel={l10n.t(
                            "Clear the filter - {0}",
                            l10n.t("Affiliation"),
                        )}
                        pin={{
                            values: factionsPinned,
                            name: l10n.t("Affiliation"),
                            disabledReason: pinReason,
                            onPin: onPinFactions,
                            onUnpin: onUnpinFactions,
                        }}
                        onToggle={(faction) =>
                            onChange({
                                factions: toggled(search.factions, faction),
                            })
                        }
                        onClear={() =>
                            onChange({ factions: factionsPinned ?? [] })
                        }
                    />
                    <PillMultiSelect
                        icon="origin"
                        values={search.origins}
                        shown={origins}
                        title={l10n.t("{0} - {1}", l10n.t("Origin"), origins)}
                        options={originChoices(layers).map((origin) => ({
                            value: origin,
                            label: originLabel(origin, null, layers),
                        }))}
                        clearLabel={l10n.t(
                            "Clear the filter - {0}",
                            l10n.t("Origin"),
                        )}
                        pin={{
                            values: pinned,
                            name: l10n.t("Origin"),
                            disabledReason: pinReason,
                            onPin,
                            onUnpin,
                        }}
                        onToggle={(origin) =>
                            onChange({
                                origins: toggled(search.origins, origin),
                            })
                        }
                        onClear={() => onChange({ origins: pinned ?? [] })}
                    />
                </>
            }
        />
    );
}

// VS Code's own colours, so the panel follows the theme, on the chrome the other panels share. The
// rail and the page are a fixed grid; the table and the rail scroll in place.
const Shell = styled.div`
    ${dockChromeCss}
    ${dockHeaderCss}
    ${pillSelectCss}
    ${searchPlateCss}
    ${problemsPanelCss}
    ${textureCanvasCss}
    ${soundCanvasCss}

    display: grid;
    grid-template-columns: var(--rail-width, 260px) minmax(0, 1fr);
    height: 100vh;
    color: var(--colour-ink);
    background: var(--colour-editor-ground);
    font: var(--font-size-body) / 1.4 var(--font-family-ui);

    button {
        font: inherit;
        color: inherit;
    }
    .empty {
        padding: var(--space-12) var(--space-16);
        color: var(--colour-muted);
    }

    /* The rail: VS Code's tree, given more air (#497). 24px rows, 16px per level, 16px chevrons, a
       picture of what each node is, and an indent guide per level, shown while the pointer is over
       the tree or it has the focus, as the editor shows its own by default. A list of an outline is
       a band of its own. Dragged wider by its right edge. */
    .rail-frame {
        position: relative;
        display: grid;
        min-height: 0;
        border-right: var(--space-1) solid var(--colour-line);
        background: var(--colour-sidebar);
    }
    .resize-handle-e {
        position: absolute;
        top: 0;
        right: -3px;
        width: 6px;
        height: 100%;
        cursor: ew-resize;
        z-index: 2;
    }
    .resize-handle-e:hover,
    .resize-handle-e:active {
        background: var(--colour-sash);
    }
    .rail {
        overflow: auto;
        padding: 0 0 var(--space-4);
        outline: none;
        /* What is pinned is above the rows under it, and below nothing outside the rail. */
        isolation: isolate;
    }
    /* The room above the first row scrolls with it: padding would hold a pinned row off the edge. */
    .rail::before {
        content: "";
        display: block;
        height: var(--space-4);
    }
    .node {
        position: relative;
        display: grid;
        grid-template-columns:
            var(--icon-size-16) var(--icon-size-16) minmax(0, 1fr)
            auto;
        align-items: center;
        gap: var(--space-4);
        box-sizing: border-box;
        height: 24px;
        padding: 0 var(--space-8) 0
            calc(var(--space-8) + var(--depth, 0) * var(--space-16));
        cursor: pointer;
        user-select: none;
        background: var(--fill, transparent);
        content-visibility: auto;
        contain-intrinsic-size: auto 24px;
    }
    .node:hover {
        --fill: var(--colour-hover);
        ${onWash}
    }
    .node.selected {
        --fill: var(--colour-selected);
        ${onSelected}
    }
    .node:focus {
        outline: var(--space-1) solid var(--colour-focus-outline);
        outline-offset: calc(-1 * var(--space-1));
    }
    .node.inert {
        color: var(--colour-faint);
        cursor: default;
    }
    .node.more {
        color: var(--colour-link);
    }
    /* A list of an outline: a band a shade off the rail, a size up, with rail between bands. */
    .node.top {
        height: 32px;
        contain-intrinsic-size: auto 32px;
        font-size: var(--font-size-larger);
        font-weight: 600;
        color: var(--colour-ink);
    }
    .node.top:not(.selected) {
        --fill: color-mix(in srgb, var(--colour-ink) 6%, var(--colour-sidebar));
    }
    .node.top:not(.selected):hover {
        --fill: var(--colour-hover);
        ${onWash}
    }
    .branch:not(:first-child) > .node.top {
        margin-top: var(--space-8);
    }
    /* The path of the topmost row stays in view, each level below the one above it, as in VS Code's
       tree: an open row is pinned for as long as its branch is in sight. A level's own colour may let
       what is under it through, so the rail's is laid beneath. */
    .node.pins {
        position: sticky;
        top: var(--pinned-top);
        z-index: calc(50 - var(--depth));
        background:
            linear-gradient(var(--fill, transparent), var(--fill, transparent)),
            var(--colour-sidebar);
    }
    /* What every entry has, folded into Relations: set off from the dossier before it. */
    .node.fold {
        margin-top: var(--space-8);
    }
    /* The gap above the fold is part of the levels it sits in: their guides run through it. */
    .node.fold .guide {
        top: calc(-1 * var(--space-8));
    }
    /* A group of a list's rows: a campaign set. It reads as a heading of what is under it. */
    .node.group .label {
        font-weight: 600;
    }
    /* A name with what stands beside it: a campaign as it is played, then its own name. */
    .node .named {
        display: flex;
        gap: var(--space-8);
        min-width: 0;
        overflow: hidden;
    }
    .node .named .label {
        flex: 0 1 auto;
    }
    .node .aside {
        flex: 1 1 0;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--colour-muted);
    }
    .node.selected .aside {
        color: inherit;
    }
    /* A reference is marked beside its count: its rows are each an entry of their own. */
    .node .reference-mark {
        display: inline-flex;
        vertical-align: middle;
        margin-right: var(--space-4);
        color: var(--colour-muted);
    }
    /* One line per level, through the middle of that level's chevron. */
    .node .guide {
        position: absolute;
        top: 0;
        bottom: 0;
        left: calc(
            var(--space-8) + var(--level) * var(--space-16) +
                var(--icon-size-16) / 2
        );
        width: var(--space-1);
        background: var(--colour-indent-guide);
        opacity: 0;
    }
    .rail:hover .node .guide,
    .rail:focus-within .node .guide {
        opacity: 1;
    }
    .node .twisty,
    .node .node-icon {
        display: grid;
        place-items: center;
    }
    .node .twisty.at-limit {
        color: var(--colour-faint);
        cursor: default;
    }
    .node .node-icon {
        color: var(--colour-muted);
    }
    .node .label {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .node .count {
        color: var(--colour-muted);
        font-size: var(--font-size-11);
        font-variant-numeric: tabular-nums;
    }

    /* The page: its tabs, the breadcrumb, what the active tab shows, and the open list's search. */
    .page {
        display: grid;
        grid-template-rows: auto auto minmax(0, 1fr) auto;
        min-width: 0;
        min-height: 0;
    }
    /* A localisation page: the grid fills the page's content row and scrolls inside itself. */
    .loc-page {
        position: relative;
        min-width: 0;
        min-height: 0;
        overflow: hidden;
    }
    .crumbs {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-6);
        padding: var(--space-6) var(--space-16);
        border-bottom: var(--space-1) solid var(--colour-line);
    }
    .crumb-step {
        display: inline-flex;
        align-items: center;
        gap: var(--space-6);
    }
    .crumbs .crumb {
        border: 0;
        background: none;
        padding: 0;
        cursor: pointer;
        color: var(--colour-link);
    }
    .crumbs .sep {
        display: inline-flex;
        color: var(--colour-muted);
    }
    .crumbs .end {
        margin-left: auto;
        color: var(--colour-muted);
    }
    .data-table .tag {
        margin-left: var(--space-6);
    }

    /* The search plate on the table's corner: above the foot it is drawn in, and clear of the
       table's scroll bars, which run along the same two edges. Room past the last row, so that row
       can be scrolled out from under the plate. */
    .data-table-foot {
        position: relative;
    }
    .data-table-foot > .search-plate.floating {
        right: var(--space-16);
        bottom: calc(100% + var(--space-16));
    }
    .data-table-frame:has(> .data-table-foot > .search-plate)
        > .data-table-scroll {
        padding-bottom: calc(var(--space-24) * 2);
    }

    /* An entry's preview: the shared layout grid and the action tiles beside it - or above it, as
       one row, when the panel is too narrow. Cell sizes come in as inline styles from PREVIEW_CELL. */
    /* The grid and the actions take the height they need and no more; the tab scrolls when they
       need more than it has. */
    .preview {
        display: grid;
        grid-template-rows: auto auto;
        align-content: start;
        gap: var(--space-16);
        padding: var(--space-16);
        overflow: auto;
        min-height: 0;
    }
    .preview:not(.beside) .preview-actions {
        order: -1;
    }
    .preview.beside {
        grid-template-columns: minmax(0, 1fr) auto;
        grid-template-rows: auto;
        align-items: start;
    }
    /* The relations tile (#347): each relation under its own name and count, its entries below. */
    .relation-group + .relation-group {
        border-top: var(--space-1) solid var(--colour-line);
    }
    .relation-group-head {
        display: flex;
        align-items: center;
        gap: var(--space-6);
        padding: var(--space-4) var(--space-12) var(--space-2);
        color: var(--colour-muted);
        font-size: var(--font-size-11);
    }
    .relation-group-head .section-count {
        margin-left: auto;
    }
    /* The page header's notice of the tiles a page gained since its layout was saved. */
    .crumbs .crumb-tools {
        display: inline-flex;
        align-items: center;
        gap: var(--space-12);
        color: var(--colour-ink);
    }
    .crumbs .new-tiles {
        display: inline-flex;
        align-items: center;
        gap: var(--space-4);
        color: var(--colour-warning);
    }
    .crumbs .arranging-note {
        color: var(--colour-link);
    }
    /* The arrange mode's side panel (#347), where the action tiles stand otherwise. */
    .preview.arranging {
        grid-template-columns: minmax(0, 1fr) 220px;
    }
    .arrange-panel {
        display: flex;
        flex-direction: column;
        gap: var(--space-8);
        padding: var(--space-12);
        border: var(--space-1) solid var(--colour-line-strong);
        border-radius: var(--radius-6);
        background: var(--colour-panel);
    }
    .arrange-head {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
    }
    .arrange-note {
        color: var(--colour-muted);
        font-size: var(--font-size-11);
    }
    .arrange-columns {
        display: flex;
        align-items: center;
        gap: var(--space-6);
    }
    .arrange-count {
        min-width: var(--space-24);
        text-align: center;
    }
    .arrange-add {
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .arrange-add li {
        display: flex;
        align-items: center;
    }
    .arrange-add-row {
        display: flex;
        flex: 1;
        align-items: center;
        gap: var(--space-8);
        padding: var(--space-4) var(--space-6);
        border: 0;
        border-radius: var(--radius-3);
        background: none;
        color: inherit;
        font: inherit;
        text-align: left;
        cursor: pointer;
    }
    .arrange-add-row:hover:not(:disabled) {
        ${hoverGround}
    }
    .arrange-add-row:disabled {
        color: var(--colour-faint);
        cursor: default;
    }
    .arrange-add-row .arrange-note,
    .arrange-add-row .arrange-badge {
        margin-left: auto;
    }
    .arrange-badge {
        padding: 0 var(--space-6);
        border-radius: var(--radius-6);
        background: var(--colour-action);
        color: var(--colour-action-ink);
        font-size: var(--font-size-11);
    }
    .arrange-foot {
        display: flex;
        flex-direction: column;
        gap: var(--space-6);
        margin-top: auto;
    }
    .size-check {
        display: inline-flex;
        width: var(--space-16);
    }
    /* The action tiles keep the shared grid's centring in their column, set apart from the
       content tiles beside them. */

    /* The entry's header is the one tile set apart, as the reference's identity tile is: the same
       panel frame as its neighbours, washed with the theme's accent and edged along the top in it,
       as the editor marks its active tab. A tint rather than a fill, so the tags and the links in
       it keep their own colours and their contrast in every theme. */
    .entry-head {
        border-color: color-mix(
            in srgb,
            var(--colour-action) 45%,
            var(--colour-line-strong)
        );
        border-top: var(--space-2) solid var(--colour-action);
        background: color-mix(
            in srgb,
            var(--colour-action) 8%,
            var(--colour-panel)
        );
        ${onWash}
    }
    .entry-head .panel-body {
        display: grid;
        align-content: start;
        gap: var(--space-8);
        padding: var(--space-12);
    }
    .entry-title {
        margin: 0;
        font-size: var(--font-size-16);
        font-weight: 600;
        overflow-wrap: anywhere;
    }
    .card {
        display: inline-grid;
        gap: var(--space-8);
    }

    /* A schema element's documentation: its properties, then its description and its notes, which
       wrap. An enum value is said, not opened, so it reads as text rather than as a link. */
    .documentation {
        display: grid;
        gap: var(--space-8);
        align-content: start;
    }
    .documentation .doc-text {
        margin: 0;
        white-space: pre-line;
    }
    .documentation .doc-notes {
        display: grid;
        gap: var(--space-4);
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .entry-row.plain {
        /* A list item, not a button: sized as a button is, so its padding does not overflow. */
        box-sizing: border-box;
        cursor: default;
    }
    .entry-row.plain:hover {
        background: none;
    }
    .entry-row.plain .entry-name {
        color: var(--colour-ink);
    }
    /* An enum value's value beside its name, where the engine uses another. */
    .entry-row.plain .entry-value {
        margin-left: var(--space-8);
        color: var(--colour-muted);
        font-family: var(--font-family-code);
    }

    @media (max-width: 700px) {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: 40vh minmax(0, 1fr);
        .rail-frame {
            border-right: 0;
            border-bottom: var(--space-1) solid var(--colour-line);
        }
        .resize-handle-e {
            display: none;
        }
    }
`;

createRoot(document.getElementById("root")!).render(<App />);

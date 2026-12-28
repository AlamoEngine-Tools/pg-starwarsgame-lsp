// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The Mod Browser's words for the keys the server answers with (#270), and the choices its search
// and its column filters offer. Pure, so it is testable without a webview.

import * as l10n from "@vscode/l10n";

import type {
    PreviewProperty,
    SymbolAction,
    SymbolFactionCount,
    SymbolKindCount,
    SymbolLayer,
    SymbolLocation,
    SymbolOutline,
    SymbolRow,
    SymbolSpot,
    SymbolStep,
    PreviewTile,
    TileLayout,
} from "../protocol/modBrowser";
import type { ModBrowserOpenLocation } from "../protocol/panels/modBrowser";
import type { CopyTexts } from "./shared/dataTableModel";
import type { IconName } from "./shared/Icon";
import type { SearchMode } from "./shared/searchPattern";

const XML_PREFIX = "xml:";
/** A Scripts outline list: the scripts in one folder under Data/Scripts. */
const SCRIPTS_PREFIX = "scripts:";
/** The two lists of the Localisation outline (#386): the languages of the texts, and of the credits. */
const TEXT_LIST = "loc:text";
const CREDITS_LIST = "loc:credits";
/** The page a localisation file is an entry of, and the relation of a language that holds its files. */
const LOCALISATION_FILES = "loc:files";
export const LANGUAGE_FILES = "files";
/** The page a story and its battles are entries of (#497): one campaign's, by its name. */
const STORY_PREFIX = "story:";
/** The list of campaigns, and a faction's page of its campaigns: lists of campaign rows. */
const CAMPAIGN_LIST = "xml:Campaign";
const CAMPAIGNS_PAGE = "campaigns";
/** The page a campaign's map is the entry of (#497). */
const CAMPAIGN_MAP = "campaignMap";
/** A relation that is a page of its entry's dossier; anything else is a reference. */
const ROLE_PAGE = "page";
/** The relations whose rows are events of a story (#497): a plot file's, and an event's or a name's own. */
const EVENT_LISTS: ReadonlySet<string> = new Set([
    "events",
    "waitsFor",
    "waitedBy",
    "setBy",
    "readBy",
    "listenedBy",
]);
/** The relations whose rows are a story's flags and AI triggers: names an event sets or reads. */
const NAME_LISTS: ReadonlySet<string> = new Set(["flags", "aiTriggers"]);
/** A story's plot files, each active or suspended. */
const PLOT_FILES = "plotFiles";
/** The list every Lua script is a row of; a folder of the Scripts outline lists some of them. */
const SCRIPT_LIST = "luaScripts";
/** The list every trade route is a row of. */
const ROUTE_LIST = "xml:TradeRoute";
/**
 * The lists of a story's kinds (#497), which no list holds at the top: its stories, each as a
 * campaign lists it, and its events.
 */
const STORY_LIST = "stories";
const EVENT_LIST = "events";

/**
 * Whether a picked outline opens afresh. The one already shown keeps the browser as it was left:
 * its lists, tabs and searches.
 */
export function opensOutline(
    shown: SymbolOutline | null,
    picked: SymbolOutline,
): boolean {
    return picked !== shown;
}

/** Whether two row ids are one: the server looks a row up by its id in any case. */
export function sameId(a: string, b: string): boolean {
    return a.toLowerCase() === b.toLowerCase();
}

/** A node of the rail's tree, as far as a path needs it. */
export type TrailNode =
    | { kind: "entry"; page: string; row: { id: string } }
    | { kind: "list"; parent?: unknown; role?: string | null };

/**
 * The entries above a node in its dossier (#497), root first, from the nodes its path in the rail
 * leads through. A row of an outline's list, or of a reference, is the root of a dossier: what was
 * picked above it says nothing about it. A page keeps the path.
 */
export function pathAbove(trail: readonly TrailNode[]): SymbolStep[] {
    let steps: SymbolStep[] = [];
    for (const node of trail) {
        if (node.kind === "entry") {
            steps.push({ page: node.page, id: node.row.id });
        } else if (!node.parent || node.role !== ROLE_PAGE) {
            // A list of an outline, or a reference: the next entry is a root.
            steps = [];
        }
    }
    return steps;
}

/**
 * How many levels the rail shows (#497). The tree is recursive - an animation lists its model, the
 * model its animations, and on - so it stops here: a node on the last level stays and does not
 * unfold. Nothing else depends on the number.
 */
export const MAX_TREE_DEPTH = 50;

/** What the rail's walk asks of a node. */
export interface RailTree<T> {
    /** Whether it is unfolded. */
    isOpen(node: T): boolean;
    /** Whether it has nothing to open. */
    isInert(node: T): boolean;
    children(node: T): readonly T[];
    /** The rows of a list not loaded; none for anything else. */
    more(node: T): number;
}

/** One visible row of the walked rail. */
export interface WalkedRow<T> {
    node: T;
    depth: number;
    open: boolean;
    inert: boolean;
    /** It is on the last level the rail shows: it stays, and does not unfold. */
    atLimit: boolean;
    /** On the row that ends an unfolded list, the list's rows not loaded. */
    more?: number;
}

/**
 * The rail's visible rows, top to bottom (#497): each unfolded node's children beneath it, and an
 * unfolded list ended by a row for what it has not loaded. A node on the last of `limit` levels is
 * kept and not unfolded, however often the tree recurs beneath it.
 */
export function walkRail<T>(
    tops: readonly T[],
    tree: RailTree<T>,
    limit: number = MAX_TREE_DEPTH,
): WalkedRow<T>[] {
    const rows: WalkedRow<T>[] = [];
    const walk = (node: T, depth: number): void => {
        const atLimit = depth + 1 >= limit;
        const open = tree.isOpen(node) && !atLimit;
        const inert = tree.isInert(node);
        rows.push({ node, depth, open, inert, atLimit });
        if (!open || inert) {
            return;
        }
        tree.children(node).forEach((child) => walk(child, depth + 1));
        const more = tree.more(node);
        if (more > 0) {
            rows.push({
                node,
                depth: depth + 1,
                open: false,
                inert: false,
                atLimit: false,
                more,
            });
        }
    };
    tops.forEach((top) => walk(top, 0));
    return rows;
}

/** The rows of one group of a list; `name` is null for the rows that are in none. */
export interface RowGroup<T> {
    name: string | null;
    rows: T[];
}

/** A visible row of the rail with the rows beneath it, and its place among all of them. */
export interface RailBranch<T> {
    row: T;
    index: number;
    children: RailPart<T>[];
}

/** The room of rows of the rail that are not drawn, as tall as they are. */
export interface RailGap {
    gap: number;
}

export type RailPart<T> = RailBranch<T> | RailGap;

/** A row of the rail as its styles draw it: its height, and the room they leave above it. */
export interface RailSpan {
    gap: number;
    height: number;
}

/**
 * The rail's visible rows (#497), each with those beneath it: what keeps a row in view is its branch.
 * Only the rows at `drawn` are drawn - the rows in view, and the path above each - and the room of
 * every other row is kept where that row would be, so a branch is as tall as all of its rows and pins
 * its row for as long as when every row is drawn. `drawn` holds the path above each of its rows.
 */
export function branchesOf<T extends { depth: number }>(
    rows: readonly T[],
    drawn: readonly number[] = rows.map((_, index) => index),
    spans: readonly RailSpan[] = [],
): RailPart<T>[] {
    const room = (from: number, to: number): number => {
        let sum = 0;
        for (let index = from; index < to; index++) {
            sum += (spans[index]?.gap ?? 0) + (spans[index]?.height ?? 0);
        }
        return sum;
    };
    /** Where the rows beneath a row end: at the next row on its level or above. */
    const endOf = (index: number): number => {
        let end = index + 1;
        while (end < rows.length && rows[end].depth > rows[index].depth) {
            end++;
        }
        return end;
    };
    let next = 0;
    /** The rows from `from` to `to` on one level, the drawn ones as branches and the rest as room. */
    const level = (from: number, to: number, depth: number): RailPart<T>[] => {
        const parts: RailPart<T>[] = [];
        let at = from;
        while (next < drawn.length && drawn[next] < to) {
            const index = drawn[next];
            if (rows[index].depth !== depth) {
                // Below a row not drawn: never asked for, since `drawn` holds every row's path.
                next++;
                continue;
            }
            next++;
            const gap = room(at, index);
            if (gap > 0) {
                parts.push({ gap });
            }
            const end = endOf(index);
            parts.push({
                row: rows[index],
                index,
                children: level(index + 1, end, depth + 1),
            });
            at = end;
        }
        const gap = room(at, to);
        if (gap > 0) {
            parts.push({ gap });
        }
        return parts;
    };
    return level(0, rows.length, 0);
}

/** The rows at `indices` and the path above each, each once and top to bottom: what the rail draws. */
export function withPaths(
    rows: readonly { depth: number }[],
    indices: readonly number[],
): number[] {
    /** The row each row is beneath, -1 for one at the top. */
    const parents: number[] = [];
    const path: number[] = [];
    rows.forEach((row, index) => {
        path.length = row.depth;
        parents.push(path[row.depth - 1] ?? -1);
        path.push(index);
    });
    const drawn = new Set<number>();
    for (const start of indices) {
        // A row already drawn is drawn with its path.
        for (let at = start; at >= 0 && !drawn.has(at); at = parents[at]) {
            drawn.add(at);
        }
    }
    return [...drawn].sort((a, b) => a - b);
}

/**
 * Where each row of the rail stands among the rows beside it - those beneath the same row - and how
 * many those are: what a reader hears of a tree that draws only some of its rows.
 */
export function railPlaces(
    rows: readonly { depth: number }[],
): { position: number; size: number }[] {
    const places = rows.map(() => ({ position: 0, size: 0 }));
    /** The rows beside each other on each level, down to the last row. */
    const open: number[][] = [];
    const close = (depth: number): void => {
        for (const beside of open.splice(depth)) {
            for (const index of beside ?? []) {
                places[index].size = beside.length;
            }
        }
    };
    rows.forEach((row, index) => {
        close(row.depth + 1);
        const beside = (open[row.depth] ??= []);
        beside.push(index);
        places[index].position = beside.length;
    });
    close(0);
    return places;
}

/** The heights of the rail's rows, as its styles set them: a list of an outline, and any other row. */
const TOP_ROW_HEIGHT = 32;
const ROW_HEIGHT = 24;
/** The room the rail's styles leave above a list of an outline below another, and above Relations. */
const SET_OFF = 8;
/** The room the rail's styles leave above its first row and below its last. */
export const RAIL_ROOM = 4;

/**
 * A row of the rail as its styles draw it: a list of an outline taller, and set off from the rows
 * above it; the Relations fold set off from the dossier before it; any other row on its own.
 */
export function railSpan(
    row: { top: boolean; fold: boolean },
    index: number,
): RailSpan {
    return {
        gap: (row.top && index > 0) || row.fold ? SET_OFF : 0,
        height: row.top ? TOP_ROW_HEIGHT : ROW_HEIGHT,
    };
}

/** How far below the top of what the rail scrolls each row's top edge is, below `padding` of room. */
export function railStarts(
    spans: readonly RailSpan[],
    padding: number,
): number[] {
    let at = padding;
    return spans.map((span) => {
        const start = at + span.gap;
        at = start + span.height;
        return start;
    });
}

/** How far below the rail's top edge an open row of a level is pinned: below the levels above it. */
export function pinnedTop(depth: number): number {
    return depth === 0 ? 0 : TOP_ROW_HEIGHT + (depth - 1) * ROW_HEIGHT;
}

/** At most this many levels are pinned, on at most this share of the rail: VS Code's tree's own limits. */
const MAX_PINNED_LEVELS = 7;
const MAX_PINNED_SHARE = 0.4;

/** How many levels a rail of a height pins. */
export function pinnedLevels(height: number): number {
    let levels = 0;
    while (
        levels < MAX_PINNED_LEVELS &&
        pinnedTop(levels + 1) <= height * MAX_PINNED_SHARE
    ) {
        levels++;
    }
    return levels;
}

/**
 * A list's rows by the group each is listed under (#497) - campaigns by their campaign set. Rows
 * of no group come first, then each group where it first appears. No groups at all for a list
 * none of whose rows has one: it is listed flat.
 */
export function groupRows<T extends { group?: string | null }>(
    rows: readonly T[],
): RowGroup<T>[] {
    if (!rows.some((row) => row.group)) {
        return [];
    }
    const loose: RowGroup<T> = { name: null, rows: [] };
    const groups = new Map<string, RowGroup<T>>();
    for (const row of rows) {
        if (!row.group) {
            loose.rows.push(row);
            continue;
        }
        let group = groups.get(row.group);
        if (group === undefined) {
            group = { name: row.group, rows: [] };
            groups.set(row.group, group);
        }
        group.rows.push(row);
    }
    return [...(loose.rows.length > 0 ? [loose] : []), ...groups.values()];
}

/** Whether a list is of campaigns: the Campaign list itself, or a faction's campaigns. */
function isCampaignList(page: string, relation: string | undefined): boolean {
    return relation === CAMPAIGNS_PAGE || (page === CAMPAIGN_LIST && !relation);
}

/**
 * A list's groups in the order the rail shows them. Campaign sets as the campaign view listed them:
 * the sets by name, a set's members by the faction each is played as, and the campaigns of no set
 * last, under a node of their own ({@link ungroupedLabel}). Any other grouped list keeps the order
 * it is written in.
 */
export function arrangeGroups<
    T extends {
        name: string;
        page?: string | null;
        value?: string | null;
        group?: string | null;
    },
>(
    page: string,
    relation: string | undefined,
    rows: readonly T[],
): RowGroup<T>[] {
    const groups = groupRows(rows);
    if (!isCampaignList(page, relation)) {
        return groups;
    }
    const shownAs = (row: T) => railEntryName(row).label;
    return [
        ...groups
            .filter((g) => g.name !== null)
            .sort((a, b) => (a.name as string).localeCompare(b.name as string))
            .map((g) => ({
                name: g.name,
                rows: [...g.rows].sort((a, b) =>
                    shownAs(a).localeCompare(shownAs(b)),
                ),
            })),
        ...groups.filter((g) => g.name === null),
    ];
}

/**
 * What the rows of no group are listed under, in a list that gives them a node of their own: the
 * campaigns of no campaign set. Undefined for a list whose loose rows stand bare.
 */
export function ungroupedLabel(
    page: string,
    relation: string | undefined,
): string | undefined {
    return isCampaignList(page, relation) ? l10n.t("Ungrouped") : undefined;
}

/** A campaign set's one menu item, and where the rename is asked when it can be. */
export interface CampaignSetMenu {
    choice: ActionChoice;
    setAt: SymbolSpot | null;
}

/**
 * The context menu of a campaign set (#386): its rename, asked at the value one member of the project
 * writes - the server then rewrites every member the project has. It is the menu's only item, so it stays
 * where nothing can be renamed, disabled with the reason: the set's campaigns are all the game's or a
 * dependency's, or they are the campaigns of no set.
 */
export function campaignSetMenu(
    rows: readonly { setAt?: SymbolSpot | null }[],
    /** Whether the group is a set; false for the campaigns of none. */
    named: boolean,
): CampaignSetMenu {
    const setAt = named
        ? (rows.map((row) => row.setAt).find((at) => !!at) ?? null)
        : null;
    return {
        setAt,
        choice: {
            action: "renameSet",
            label: l10n.t("Rename set..."),
            disabled: setAt === null,
            reason:
                setAt !== null
                    ? undefined
                    : named
                      ? l10n.t("No campaign in this project")
                      : l10n.t("No Campaign_Set"),
        },
    };
}

/**
 * Whether a list is one of the two of the Localisation outline, which carries the project's localisation
 * actions (#386).
 */
export function isLocalisationList(page: string): boolean {
    return page === TEXT_LIST || page === CREDITS_LIST;
}

/** Whether a list is the Localisation outline's Text: its files open with every language (#386). */
export function isTextList(page: string): boolean {
    return page === TEXT_LIST;
}

/** The row of a Localisation list that holds the files whose languages are not known, as the server names it. */
const NO_LANGUAGE = "noLanguage";

/**
 * The language a text file was opened beneath (#386): the nearest language of the Text list on the way
 * down to it, which the grid then shows alone. None for a credits file, which is one language as it is,
 * for the files whose languages are not known, and for an entry no language leads to.
 */
export function languageAbove(
    trail: readonly { kind: string; page: string; row?: { id: string } }[],
): string | null {
    for (let at = trail.length - 1; at >= 0; at--) {
        const node = trail[at];
        if (node.kind === "entry" && isLocalisationList(node.page)) {
            return node.page === TEXT_LIST &&
                node.row !== undefined &&
                node.row.id !== NO_LANGUAGE
                ? node.row.id
                : null;
        }
    }
    return null;
}

/**
 * A group's picture: a campaign set is the folder the campaign view drew for it, the campaigns of
 * no set a plain one; any other group is a grouping of rows.
 */
export function groupIcon(
    page: string,
    relation: string | undefined,
    /** Whether the group is a named one; false for the rows of no group. */
    named: boolean,
): IconName {
    if (!isCampaignList(page, relation)) {
        return "arrange";
    }
    return named ? "campaignSet" : "folder";
}

/**
 * What stays loaded when the index changes: what the rail shows, which is asked for again in its
 * place - so the tree keeps the state it was drilled down to. What is folded away is let go, and
 * asked for when it is unfolded.
 */
export function keptOnRefresh<T>(
    known: Readonly<Record<string, T>>,
    shown: Iterable<string>,
): Record<string, T> {
    const kept: Record<string, T> = {};
    for (const key of shown) {
        if (key in known) {
            kept[key] = known[key];
        }
    }
    return kept;
}

/**
 * Whether a relation's rows are listed in its place (#497) - beneath its entry, with no node of the
 * relation between, as the campaign view listed a campaign's factions and a faction's plot files.
 * One that lists nothing keeps its node: it is where the reason is read.
 */
export function listedInPlace(relation: {
    inline?: boolean | null;
    count?: number | null;
}): boolean {
    return !!relation.inline && (relation.count ?? 0) > 0;
}

/**
 * An entry's relations in the order the rail shows them: those listed in place first - their rows
 * are what the entry holds - then every other one as its own node, each in the server's order.
 */
export function inPlaceFirst<
    T extends { inline?: boolean | null; count?: number | null },
>(relations: readonly T[]): T[] {
    return [
        ...relations.filter(listedInPlace),
        ...relations.filter((r) => !listedInPlace(r)),
    ];
}

/**
 * The relations every entry has whatever it is (#497): the objects of any type it names, what refers to
 * it, what loads it and what it replaces. What it names by kind, and a story's own reverse relations, are
 * its dossier.
 */
const GENERIC_RELATIONS: ReadonlySet<string> = new Set([
    "otherReferences",
    "referencedBy",
    "usedBy",
    "loadedBy",
    "overrides",
]);

/** Whether a relation is one every entry has whatever it is, listed in its Relations fold. */
export function isGenericRelation(relation: string): boolean {
    return GENERIC_RELATIONS.has(relation);
}

/**
 * An entry's relations as the rail lists them (#497): its dossier first - what it holds in its place,
 * then its pages and what it names - and last its generic relations, folded into one Relations node.
 * The fold counts the entries its relations hold, as every other node does; null while one of them
 * is not counted yet, rather than a sum that falls short.
 */
export function railRelations<
    T extends {
        relation: string;
        inline?: boolean | null;
        count?: number | null;
    },
>(
    relations: readonly T[],
): { dossier: T[]; relations: T[]; count: number | null } {
    const generic = relations.filter((r) => isGenericRelation(r.relation));
    return {
        dossier: inPlaceFirst(
            relations.filter((r) => !isGenericRelation(r.relation)),
        ),
        relations: generic,
        count: generic.some((r) => r.count === null || r.count === undefined)
            ? null
            : generic.reduce((sum, r) => sum + (r.count ?? 0), 0),
    };
}

/**
 * What a group of a list says beside its name, in place of a bare count: a campaign set by what it
 * holds, as the campaign view said it. A set whose members each name the faction they are played as
 * is one campaign with a side per faction; any other groups campaigns, and so do the campaigns of no set,
 * whoever plays them: they have nothing in common. Undefined for every other group, which is counted.
 */
export function groupSummary(
    page: string,
    relation: string | undefined,
    rows: readonly { value?: string | null }[],
    /** Whether the group is a set; false for the campaigns of none. */
    named: boolean,
): string | undefined {
    if (!isCampaignList(page, relation)) {
        return undefined;
    }
    if (named && rows.length > 0 && rows.every((row) => !!row.value)) {
        const factions = new Set(
            rows.map((row) => (row.value as string).toLowerCase()),
        ).size;
        return factions === 1
            ? l10n.t("1 faction")
            : l10n.t("{0} factions", factions);
    }
    return rows.length === 1
        ? l10n.t("1 campaign")
        : l10n.t("{0} campaigns", rows.length);
}

/** A list's name: the game objects' list by what it holds, every other XML type by its own name. */
export function pageLabel(page: string): string {
    switch (page) {
        case "xml:GameObjectType":
            return l10n.t("Game Objects");
        case "models":
            return l10n.t("Models");
        case "particleSystems":
            return l10n.t("Particle Systems");
        case "animations":
            return l10n.t("Animations");
        case "textures":
            return l10n.t("Textures");
        case "audio":
            return l10n.t("Audio");
        case "luaScripts":
            return l10n.t("Lua Scripts");
        case "enums":
            return l10n.t("Enums");
        case "schemaTypes":
            return l10n.t("Types");
        case "schemaTags":
            return l10n.t("Tags");
        case "behaviours":
            return l10n.t("Behaviours");
        case "enumValues":
            return l10n.t("Values");
        case CAMPAIGN_MAP:
            return l10n.t("Campaign Map");
        case TEXT_LIST:
            return l10n.t("Text");
        case CREDITS_LIST:
            return l10n.t("Credits");
        default:
            if (page.startsWith(XML_PREFIX)) {
                return page.slice(XML_PREFIX.length);
            }
            if (page.startsWith(SCRIPTS_PREFIX)) {
                return page.slice(SCRIPTS_PREFIX.length);
            }
            if (page.startsWith(STORY_PREFIX)) {
                return page.slice(STORY_PREFIX.length);
            }
            return page;
    }
}

/** An XML type's list and its entries, pictured as the type; a type not named here is a game object's. */
const XML_TYPE_ICONS: Record<string, IconName> = {
    BinkMovie: "binkMovie",
    CommandBarComponent: "commandBarComponent",
    DynamicTrackFX: "dynamicTrack",
    Faction: "faction",
    GameConstants: "gameConstants",
    HardPoint: "hardpoint",
    HeroClashType: "heroClash",
    LightningTypeManager: "lightning",
    LightSource: "lightSource",
    MousePointerData: "mousePointer",
    MusicEvent: "musicEvent",
    RadarMap: "radarMap",
    SFXEvent: "sfxEvent",
    ShadowBlobMaterial: "shadowBlob",
    SpeechEvent: "speech",
    TargetingPrioritySet: "targetingPriority",
    TerrainDecalFX: "terrainDecal",
    TradeRoute: "tradeRoute",
    TradeRouteLines: "tradeRouteLines",
    WeatherPattern: "weather",
};

/** A scripts folder's list, by what its scripts do; a folder not named here holds plain scripts. */
const SCRIPT_FOLDER_ICONS: Record<string, IconName> = {
    GameObject: "script",
    Library: "scriptLibrary",
    Story: "storyScripts",
    AI: "aiScripts",
    Evaluators: "evaluatorScripts",
    FreeStore: "freeStoreScripts",
    Interventions: "interventionScripts",
    Miscellaneous: "miscScripts",
    Other: "otherScripts",
};

/** A list's and an entry's picture in the rail, by the type it holds or is. */
export function pageIcon(page: string): IconName {
    switch (page) {
        case "models":
            return "model";
        case "particleSystems":
            return "effects";
        case "animations":
            return "animation";
        case "textures":
            return "texture";
        case "audio":
            return "audio";
        case "luaScripts":
            return "script";
        case "enums":
            return "enumeration";
        case "schemaTypes":
            return "schemaType";
        case "schemaTags":
            return "tag";
        case "behaviours":
            return "behaviour";
        case "enumValues":
            return "enumValue";
        case CAMPAIGN_MAP:
            return "map";
        case CAMPAIGN_LIST:
            return "campaign";
        case TEXT_LIST:
        case CREDITS_LIST:
        case LOCALISATION_FILES:
            return "localisation";
        default:
            if (page.startsWith(SCRIPTS_PREFIX)) {
                return (
                    SCRIPT_FOLDER_ICONS[page.slice(SCRIPTS_PREFIX.length)] ??
                    "script"
                );
            }
            if (page.startsWith(STORY_PREFIX)) {
                return "campaign";
            }
            return page.startsWith(XML_PREFIX)
                ? (XML_TYPE_ICONS[page.slice(XML_PREFIX.length)] ??
                      "gameObject")
                : "gameObject";
    }
}

/** A relation's picture, by what it holds; one named after a tag is pictured as the tag. */
export function relationIcon(relation: string): IconName {
    switch (relation) {
        case "models":
        case "model":
            return "model";
        case "particleSystems":
        case "particles":
            return "effects";
        case "sfxEvents":
            return "sfxEvent";
        case "samples":
            return "audio";
        case "speechEvents":
            return "speech";
        case "hardpoints":
            return "hardpoint";
        case "textures":
            return "texture";
        case "animations":
            return "animation";
        case "luaScript":
        case "loadedBy":
        case "requires":
            return "script";
        case "referencedBy":
        case "usedBy":
        case "otherReferences":
            return "references";
        case "overrides":
            return "definition";
        case "tags":
            return "tag";
        case "objects":
        case "playedBy":
        case "playedThroughOverride":
            return "gameObject";
        case "values":
            return "enumValue";
        case "battles":
            return "tactical";
        case "factions":
            return "faction";
        case CAMPAIGNS_PAGE:
            return "campaign";
        case "map":
            return "map";
        case "planets":
            return "planet";
        case "tradeRoutes":
            return "tradeRoute";
        case "startingForces":
            return "unit";
        case PLOT_FILES:
            return "plotFile";
        case "flags":
            return "flag";
        case "notifications":
            return "notification";
        case "aiTriggers":
            return "aiTrigger";
        case "raisedBy":
            return "script";
        case LANGUAGE_FILES:
            return "localisation";
        default:
            return EVENT_LISTS.has(relation) ? "trigger" : "tag";
    }
}

/**
 * The picture of an entry of a story (#497), by the list it is a row of: a story's page holds its
 * story, its battles, its plot files, their events and what they name, and each list holds one sort.
 * Undefined for a list that holds several sorts - a script's loaders are stories and battles.
 */
export function storyEntryIcon(
    relation: string | undefined,
    /** The row's value in that list: a plot file's state. */
    value?: string | null,
): IconName | undefined {
    switch (relation) {
        case "factions":
            // A campaign's stories, each listed as its faction.
            return "flow";
        case PLOT_FILES:
            // A plot file its manifest holds suspended is pictured as held, not as a running file.
            return value === "suspended" ? "plotState" : "plotFile";
        case "battles":
        case "flags":
        case "notifications":
        case "aiTriggers":
            return relationIcon(relation);
        default:
            return relation !== undefined && EVENT_LISTS.has(relation)
                ? "trigger"
                : undefined;
    }
}

/** A relation's name. */
export function relationLabel(relation: string): string {
    switch (relation) {
        case "models":
            return l10n.t("Models");
        case "particleSystems":
            return l10n.t("Particle Systems");
        case "particles":
            return l10n.t("Particles");
        case "sfxEvents":
            return l10n.t("SFX Events");
        case "speechEvents":
            return l10n.t("Speech Events");
        case "hardpoints":
            return l10n.t("Hardpoints");
        case "otherReferences":
            return l10n.t("Referenced objects");
        case "textures":
            return l10n.t("Textures");
        case "samples":
            return l10n.t("Samples");
        case "luaScript":
            return l10n.t("Lua Script");
        // What names an entry is its references, the word the code lens and Find References use
        // for the same direction: an asset's are the objects whose tags name it, an object's those
        // the reference index holds. "Referenced objects" is the other direction, what the entry's
        // own tags name.
        case "referencedBy":
        case "usedBy":
            return l10n.t("References");
        case "overrides":
            return l10n.t("Overrides");
        case "animations":
            return l10n.t("Animations");
        case "model":
            return l10n.t("Model");
        case "loadedBy":
            return l10n.t("Loaded by");
        case "requires":
            return l10n.t("Requires");
        case "playedBy":
            return l10n.t("Played by");
        case "playedThroughOverride":
            return l10n.t("Played through the override");
        case "tags":
            return l10n.t("Tags");
        case "objects":
            return l10n.t("Game objects");
        case "values":
            return l10n.t("Values");
        case "battles":
            return l10n.t("Battles");
        case "factions":
            return l10n.t("Factions");
        case CAMPAIGNS_PAGE:
            return l10n.t("Campaigns");
        case "map":
            return l10n.t("Campaign Map");
        case "planets":
            return l10n.t("Planets");
        case "tradeRoutes":
            return l10n.t("Trade Routes");
        case "startingForces":
            return l10n.t("Starting Forces");
        case PLOT_FILES:
            return l10n.t("Plot Files");
        case "events":
            return l10n.t("Events");
        case "flags":
            return l10n.t("Flags");
        case "notifications":
            return l10n.t("Notifications");
        case "aiTriggers":
            return l10n.t("AI Triggers");
        case "waitsFor":
            return l10n.t("Waits for");
        case "waitedBy":
            return l10n.t("Waited for by");
        case "setBy":
            return l10n.t("Set by");
        case "readBy":
            return l10n.t("Read by");
        case "raisedBy":
            return l10n.t("Raised by");
        case "listenedBy":
            return l10n.t("Listened for by");
        case LANGUAGE_FILES:
            return l10n.t("Files");
        default:
            return relation;
    }
}

/**
 * Whether a relation is a reference (#497): its rows are each the root of a dossier of their own,
 * and nothing picked above it reaches them. Anything the server does not call a page is one.
 */
export function isReference(role: string | null | undefined): boolean {
    return role !== ROLE_PAGE;
}

/**
 * Where an entry comes from, as the panel names it: every project by its own name - the root one
 * too, so a workspace of several reads the same as one - then the game. The word "layer" is the
 * plan's, never the panel's.
 */
export function originLabel(
    origin: string,
    originName: string | null | undefined,
    layers: readonly SymbolLayer[],
): string {
    const root = layers.reduce<SymbolLayer | undefined>(
        (top, l) => (top === undefined || l.rank > top.rank ? l : top),
        undefined,
    );
    switch (origin) {
        case "game":
            return l10n.t("Game");
        case "project":
            // A file no project declares the folder of: it is in the workspace, so the root's.
            return root?.name ?? l10n.t("This project");
        case "missing":
            return l10n.t("Not found");
        case "schema":
            return l10n.t("Schema");
    }
    const rank = Number(origin.slice("layer:".length));
    return originName ?? layers.find((l) => l.rank === rank)?.name ?? origin;
}

/** Where a definition is, as the header names it: the file and the one-based line. */
export function locationLabel(location: SymbolLocation): string {
    const name = location.uri.slice(location.uri.lastIndexOf("/") + 1);
    return `${decodeURIComponent(name)}:${location.line + 1}`;
}

/** Why a relation lists nothing. */
export function reasonLabel(reason: string | null | undefined): string {
    switch (reason) {
        case "none":
            return l10n.t("None");
        case "notInModFiles":
            return l10n.t("Not in the mod's files");
        case "definedOnce":
            return l10n.t("Defined once");
        default:
            return reason ?? "";
    }
}

/**
 * Why a row does nothing when chosen, or undefined when it opens: a row with a page opens on it, an
 * overridden definition in a file goes to it.
 */
export function rowInertReason(row: SymbolRow): string | undefined {
    if (row.page || row.location) {
        return undefined;
    }
    if (row.origin === "missing") {
        return l10n.t("Not found");
    }
    return row.packed ? l10n.t("Packed - no file to open") : l10n.t("No entry");
}

/** The origins the search and a column filter offer: every layer, the root project first, then the game. */
export function originChoices(layers: readonly SymbolLayer[]): string[] {
    return [
        ...[...layers]
            .sort((a, b) => b.rank - a.rank)
            .map((l) => `layer:${l.rank}`),
        "game",
    ];
}

/** One kind the search or a column filter offers. */
export interface KindChoice {
    kind: string;
    label: string;
    /** The list holds none of it; a picked kind stays enabled, so it can be unpicked. */
    disabled: boolean;
}

/** The kinds offered: every kind counted, in the server's order. */
export function kindChoices(
    kinds: readonly SymbolKindCount[],
    picked: readonly string[],
): KindChoice[] {
    return kinds.map((k) => ({
        kind: k.kind,
        label: `${k.kind} (${k.count.toLocaleString()})`,
        disabled: k.count === 0 && !picked.includes(k.kind),
    }));
}

/** One faction the search or a column filter offers (#286). */
export interface FactionChoice {
    faction: string;
    label: string;
    disabled: boolean;
}

/** Whether a pick holds a value, without case: one faction is written in several cases. */
function picks(picked: readonly string[], value: string): boolean {
    const wanted = value.toLowerCase();
    return picked.some((p) => p.toLowerCase() === wanted);
}

/**
 * The factions offered: every faction counted, in the server's order, then a pick the list names
 * nowhere - a pin made on another list - so it can be taken back.
 */
export function factionChoices(
    factions: readonly SymbolFactionCount[],
    picked: readonly string[],
): FactionChoice[] {
    const counted = factions.map((f) => ({
        faction: f.faction,
        label: `${f.faction} (${f.count.toLocaleString()})`,
        disabled: f.count === 0 && !picks(picked, f.faction),
    }));
    const absent = picked
        .filter(
            (p) =>
                !picks(
                    factions.map((f) => f.faction),
                    p,
                ),
        )
        .map((p) => ({ faction: p, label: `${p} (0)`, disabled: false }));
    return [...counted, ...absent];
}

/** One item of an entry's menu. */
export interface ActionChoice {
    action: string;
    label: string;
    disabled: boolean;
    /** Why it is disabled. */
    reason?: string;
    /** The key that does the same. */
    keys?: string;
}

/**
 * An entry's menu, in groups: its default action alone, where the server names one, then open and go
 * to definition, then what else the server says the entry offers, then copying its name. Before the
 * server has answered, go to definition waits for it; a row that is no entry of its own - a missing
 * name, a definition place - offers only its name.
 */
export function actionChoices(
    canOpen: boolean,
    actions: readonly SymbolAction[] | undefined,
    /** Opening the entry into its preview, as the server answered; absent until it has. */
    open?: SymbolAction | null,
): ActionChoice[][] {
    const choice = (
        action: string,
        reason: string | null | undefined,
        keys?: string,
    ): ActionChoice => ({
        action,
        label: actionLabel(action),
        disabled: !!reason,
        reason: reason ? actionReasonLabel(reason) : undefined,
        keys,
    });
    const disabled = (item: ActionChoice, reason: string): ActionChoice => ({
        ...item,
        disabled: true,
        reason,
    });
    if (!canOpen) {
        const none = l10n.t("No entry");
        return [
            [
                disabled(choice("open", null, "Enter"), none),
                disabled(choice("definition", null), none),
            ],
            [choice("copyName", null)],
        ];
    }
    const definition = actions?.find((a) => a.action === "definition");
    const defaults = (actions ?? []).filter((a) => a.default === true);
    const offered = (actions ?? []).filter(
        (a) => a.action !== "definition" && a.default !== true,
    );
    return [
        ...(defaults.length
            ? [defaults.map((a) => choice(a.action, a.reason))]
            : []),
        [
            choice("open", open?.reason, "Enter"),
            definition
                ? choice("definition", definition.reason)
                : disabled(choice("definition", null), l10n.t("Loading...")),
        ],
        ...(offered.length
            ? [offered.map((a) => choice(a.action, a.reason))]
            : []),
        [choice("copyName", null)],
    ];
}

/**
 * An entry's context menu: only what can be done. The one place an unavailable action is left out
 * rather than disabled - a menu is a list of what to do next, not a map of the entry's actions,
 * which the action column on its page keeps (maintainer, 2026-10-22).
 */
export function menuChoices(groups: ActionChoice[][]): ActionChoice[][] {
    return groups
        .map((group) => group.filter((c) => !c.disabled))
        .filter((group) => group.length > 0);
}

/**
 * A list row's menu with what the row can copy: in the group that copies the name, the cell the
 * menu was opened on before it, under its column's heading, and the row after it. A value is copied
 * by a menu entry, never by selecting the text a cell shows. A menu opened in the tree has no row
 * of cells and stays as it is.
 */
export function withCopies(
    groups: ActionChoice[][],
    copy: CopyTexts | undefined,
): ActionChoice[][] {
    if (copy === undefined) {
        return groups;
    }

    const entry = (action: string, label: string): ActionChoice => ({
        action,
        label,
        disabled: false,
    });

    return groups.map((group) =>
        group.some((c) => c.action === "copyName")
            ? [
                  ...(copy.cell === null
                      ? []
                      : [
                            entry(
                                "copyCell",
                                l10n.t("Copy {0}", copy.cell.label),
                            ),
                        ]),
                  ...group,
                  entry("copyRow", l10n.t("Copy row")),
              ]
            : group,
    );
}

/**
 * An entry's actions as one row of buttons, in the menu's order less opening the entry, which the row
 * or the page already is: the default action first, then go to definition, then what else the entry
 * offers, copying its name last. One that does not apply stays, disabled, with why.
 */
export function actionItems(
    actions: readonly SymbolAction[] | undefined,
): ActionChoice[] {
    return actionChoices(true, actions)
        .flat()
        .filter((c) => c.action !== "open");
}

/** A file's size in the unit it is closest to: bytes, then KB and MB, one decimal at most. */
export function fileSize(bytes: number): string {
    const units = ["B", "KB", "MB", "GB"];
    let size = bytes;
    let unit = 0;
    while (size >= 1024 && unit < units.length - 1) {
        size /= 1024;
        unit++;
    }
    const shown = unit === 0 ? size : Math.round(size * 10) / 10;
    return `${shown.toLocaleString("en-US")} ${units[unit]}`;
}

/** What a model's header counts. */
export function factLabel(key: string): string {
    switch (key) {
        case "bones":
            return l10n.t("Bones");
        case "textures":
            return l10n.t("Textures");
        case "particleSystems":
            return l10n.t("Particle Systems");
        case "animations":
            return l10n.t("Animations");
        default:
            return key;
    }
}

/** A schema element's property, as its documentation tile names it. */
export function propertyLabel(key: string): string {
    switch (key) {
        case "valueType":
            return l10n.t("Value type");
        case "type":
            return l10n.t("Tag of");
        case "references":
            return l10n.t("References");
        case "enum":
            return l10n.t("Enum");
        case "repeats":
            return l10n.t("Repeats");
        case "nameTag":
            return l10n.t("Name tag");
        case "behaviours":
            return l10n.t("Behaviours");
        case "flags":
            return l10n.t("Flags");
        case "memberOf":
            return l10n.t("Member of");
        case "kind":
            return l10n.t("Kind");
        case "bitfield":
            return l10n.t("Bitfield");
        default:
            return key;
    }
}

/**
 * A property's value as the documentation tile shows it: an enum's kind by its name, one that is
 * only there or not as a yes, any other as the schema names it.
 */
export function propertyValue(property: PreviewProperty): string {
    if (property.key === "kind") {
        return enumKindLabel(property.value);
    }
    return property.value || l10n.t("Yes");
}

/**
 * The kind a list's rows are of (#497), named by the list that holds that kind at the top: a list of
 * an outline by its own page - a folder of the Scripts outline lists scripts - and a relation by the
 * list the server says its rows are rows of. A kind no list holds at the top has a list key of its
 * own - `events`, `flags`. A relation whose rows are of several kinds is a kind of its own.
 */
export function listKind(
    page: string,
    relation?: string,
    /** The list the relation's rows are rows of, as the server names it; none for several kinds. */
    lists?: string | null,
): string {
    if (relation !== undefined) {
        return lists ?? relation;
    }
    return page.startsWith(SCRIPTS_PREFIX) ? SCRIPT_LIST : page;
}

/** Where a kind's column arrangement is kept: one for its list at the top and every page of it. */
export function columnTable(kind: string): string {
    return `modBrowser.columns.${kind}`;
}

/**
 * A kind's columns, in their own order. Most say what an entry is and behaves like. An enum's values
 * list the name XML writes and what the engine uses; a language the files it is in, and such a file its
 * languages; a campaign the faction it is played as and its set; a route its two ends; a story who plays
 * its faction, a battle its place in its story and a plot file whether its manifest runs it.
 * An event lists what it listens for and what it does; a story's names are names alone. A game
 * object adds the factions it is affiliated with (#286).
 */
function kindColumns(kind: string): string[] {
    switch (kind) {
        case "xml:GameObjectType":
            return ["name", "type", "kinds", "factions", "origin"];
        case CAMPAIGN_LIST:
            return ["name", "value", "group", "origin"];
        case ROUTE_LIST:
        case STORY_LIST:
        case "battles":
        case PLOT_FILES:
        case TEXT_LIST:
        case CREDITS_LIST:
        case LOCALISATION_FILES:
            return ["name", "value", "origin"];
        case EVENT_LIST:
            return ["name", "type", "value", "origin"];
        case "flags":
        case "notifications":
        case "aiTriggers":
            return ["name", "origin"];
        case "enumValues":
            return ["name", "value", "type", "origin"];
        default:
            return ["name", "type", "kinds", "origin"];
    }
}

/**
 * What a relation says of each of its rows besides what the row is: a unit's count among a planet's
 * starting forces and the faction that starts with it; how an event uses a flag or a trigger it
 * names. A story's own list of its names says nothing of the kind.
 */
function relationColumns(
    relation: string | undefined,
    role: string | null | undefined,
): string[] {
    if (relation === "startingForces") {
        return ["value", "group"];
    }
    // An object that borrows a clip says which of its models the clip moves (#293).
    if (relation === "playedThroughOverride") {
        return ["value"];
    }
    return relation !== undefined &&
        NAME_LISTS.has(relation) &&
        role !== ROLE_PAGE
        ? ["value"]
        : [];
}

/**
 * A list table's columns, in the table's own order: the columns of the kind its rows are of - the
 * same at the top and beneath an entry - with what its relation says of each row after the name.
 */
export function listColumns(
    kind: string,
    relation: string | undefined,
    /** How the relation belongs to its entry: a page of its dossier, or a reference. */
    role?: string | null,
): string[] {
    const own = relationColumns(relation, role);
    const [name, ...rest] = kindColumns(kind);
    return [name, ...own, ...rest.filter((column) => !own.includes(column))];
}

/**
 * What a list's value column holds: what its relation says of a row where it says something - a
 * unit's count, an event's use of a flag - and what the kind's rows say otherwise: a language's files, a
 * localisation file's languages, a campaign's faction, a route's ends, a story's role, a battle's order, a
 * plot file's state, an event's reward; a value elsewhere.
 */
export function valueColumnLabel(kind: string, relation?: string): string {
    if (relation === "startingForces") {
        return l10n.t("Count");
    }
    if (relation === "playedThroughOverride") {
        return l10n.t("Model");
    }
    if (relation !== undefined && NAME_LISTS.has(relation)) {
        return l10n.t("Use");
    }
    switch (kind) {
        case TEXT_LIST:
        case CREDITS_LIST:
            return l10n.t("Files");
        case LOCALISATION_FILES:
            return l10n.t("Languages");
        case STORY_LIST:
            return l10n.t("Role");
        case CAMPAIGN_LIST:
            return l10n.t("Played as");
        case ROUTE_LIST:
            return l10n.t("Ends");
        case "battles":
            return l10n.t("Order");
        case PLOT_FILES:
            return l10n.t("State");
        case EVENT_LIST:
            return l10n.t("Reward");
        default:
            return l10n.t("Value");
    }
}

/** What a list's rows are grouped by, as the column that names it is headed. */
export function groupColumnLabel(relation: string | undefined): string {
    return relation === "startingForces" ? l10n.t("Faction") : l10n.t("Set");
}

/**
 * A row's value as its column shows it: a faction's role in words, a battle's place among its
 * story's, anything else as the server wrote it.
 */
export function rowValueLabel(
    relation: string | undefined,
    row: { value?: string | null },
): string {
    const value = row.value ?? "";
    if (relation === "factions") {
        return roleLabel(value);
    }
    if (relation === "battles") {
        const [at, of] = value.split("/");
        return of ? l10n.t("{0} of {1}", at, of) : value;
    }
    if (relation === PLOT_FILES) {
        return plotStateLabel(value);
    }
    if (relation !== undefined && NAME_LISTS.has(relation)) {
        switch (value) {
            case "sets":
                return l10n.t("Sets");
            case "reads":
                return l10n.t("Reads");
        }
    }
    return value;
}

/** Whether a plot file's manifest runs it or holds it suspended. */
function plotStateLabel(state: string): string {
    switch (state) {
        case "active":
            return l10n.t("Active");
        case "suspended":
            return l10n.t("Suspended");
        default:
            return state;
    }
}

/** A role as the server writes it: who plays the faction, and the AI player type where one does. */
function roleOf(role: string | null | undefined): [string, string] {
    const [kind, ...type] = (role ?? "").split(":");
    return [kind, type.join(":")];
}

/** A faction's role in a campaign, in the words the campaign view used. */
function roleLabel(role: string): string {
    const [kind, type] = roleOf(role);
    switch (kind) {
        case "player":
            return type ? l10n.t("Player, AI - {0}", type) : l10n.t("Player");
        case "human":
            return l10n.t("Human");
        case "ai":
            return l10n.t("AI - {0}", type);
        default:
            return "";
    }
}

/** A faction's picture by who plays it in the campaign it is listed under; none where nothing says. */
export function roleIcon(
    role: string | null | undefined,
): IconName | undefined {
    switch (roleOf(role)[0]) {
        case "player":
            return "rolePlayer";
        case "human":
            return "roleHuman";
        case "ai":
            return "roleAi";
        default:
            return undefined;
    }
}

/**
 * An entry's name in the rail, and what stands beside it. A campaign listed under its set is one
 * side of that set's campaign: it is named by the faction it is played as, its own name beside it. A
 * story beneath its campaign is named by its faction, with who plays it beside it. A plot file its
 * manifest holds suspended says so beside its name; a running one is the usual case. A localisation file
 * is named with its project, since a mod's file and its dependency's share a name.
 */
export function railEntryName(
    row: {
        name: string;
        page?: string | null;
        value?: string | null;
        group?: string | null;
        listedAs?: string | null;
        originName?: string | null;
    },
    /** The relation the entry is a row of; none for a row of an outline's list. */
    relation?: string,
): { label: string; aside?: string } {
    const label = row.listedAs ?? row.name;
    if (relation === LANGUAGE_FILES) {
        return row.originName ? { label, aside: row.originName } : { label };
    }
    if (relation === "factions") {
        const role = roleLabel(row.value ?? "");
        return role ? { label, aside: role } : { label };
    }
    if (relation === "battles") {
        // Which battle of how many: the order the story reaches them in, which a name does not say.
        const [at, of] = (row.value ?? "").split("/");
        return of
            ? { label, aside: l10n.t("Battle {0} of {1}", at, of) }
            : { label };
    }
    if (relation === "luaScript" && row.listedAs) {
        // A script a story attaches, by the name its manifest writes.
        return { label, aside: l10n.t("Lua") };
    }
    if (relation === PLOT_FILES && row.value === "suspended") {
        return { label, aside: plotStateLabel(row.value) };
    }
    return row.page === CAMPAIGN_LIST && row.group && row.value
        ? { label: row.value, aside: row.name }
        : { label };
}

/**
 * What a rail row hints at beyond what it shows: who plays a story's faction, and what the row says
 * besides its name - the plot manifest a story is written in.
 */
export function railEntryTitle(
    row: {
        name: string;
        value?: string | null;
        listedAs?: string | null;
        detail?: string | null;
    },
    relation?: string,
): string | undefined {
    const lines: string[] = [];
    if (relation === "factions") {
        const role = roleLabel(row.value ?? "");
        const faction = row.listedAs ?? row.name;
        lines.push(role ? `${faction} - ${role}` : faction);
    }
    if (row.detail) {
        lines.push(row.detail);
    }
    return lines.length > 0 ? lines.join("\n") : undefined;
}

/** A row's type as the table and the entry's header show it: an enum by whether it is built in. */
export function rowTypeLabel(row: SymbolRow): string {
    return row.page === "enums" && row.type
        ? enumKindLabel(row.type)
        : (row.type ?? "");
}

/** Whether an enum is built into the engine or read from the game's files. */
function enumKindLabel(kind: string): string {
    switch (kind) {
        case "fixed":
            return l10n.t("Built in");
        case "dynamic":
            return l10n.t("Dynamic");
        case "gameConstants":
            return l10n.t("Game constants");
        default:
            return kind;
    }
}

/** What sort of note a schema element carries, as the hovers say it. */
export function noteLabel(kind: string): string {
    switch (kind) {
        case "BuggedInEngine":
            return l10n.t("Bugged in the engine");
        case "Deprecated":
            return l10n.t("Deprecated");
        case "Untested":
            return l10n.t("Untested");
        case "Remark":
            return l10n.t("Remark");
        case "Since":
            return l10n.t("Since");
        default:
            return kind;
    }
}

/**
 * A preview problem's message: a diagnostic's is its own, one the server found in an asset is
 * worded here from its reason, naming what no file holds.
 */
export function problemMessage(entry: {
    name: string;
    reason?: string | null;
}): string {
    switch (entry.reason) {
        case "missingTexture":
            return l10n.t("Texture not found - {0}", entry.name);
        case "missingParticleSystem":
            return l10n.t("Particle system not found - {0}", entry.name);
        case "clipTypeUnknown":
            return l10n.t(
                "The game opens no animation of this name - {0}",
                entry.name,
            );
        case "clipTakeNotReached":
            return l10n.t(
                "The game stops at a missing earlier take - {0}",
                entry.name,
            );
        default:
            return entry.name;
    }
}

/** The preview grid's cell: its least width and height, in pixels, and the gap between cells. */
export const PREVIEW_CELL = { width: 120, height: 80, gap: 16 };
/** The action column, flush right beside the grid, and what surrounds the two. */
export const PREVIEW_ACTIONS = 180;
/** The preview's padding and the gap before the action column - the stylesheet's --space-16. */
const PREVIEW_PADDING = 16;

/** How the preview lays out at a width. */
export interface PreviewLayout {
    actionsBeside: boolean;
    /**
     * Too narrow for the columns at their least cell, even with the actions above (#347): the tiles
     * stack one to a row at full width, in reading order, and spacers are dropped.
     */
    stacked: boolean;
    /** A cell's width once the grid stretches over what the width leaves it. */
    cellWidth: number;
}

/**
 * The preview at a given width. Its grid is the layout's - its columns and each tile in its own
 * cells, as Scout's logical grid - and stretches over the tab. The actions keep their own column,
 * flush right, while the whole grid fits beside them at its least cell, and go above the grid as one
 * row when not; narrower still, the tiles stack (#347).
 */
export function previewLayout(width: number, columns: number): PreviewLayout {
    const least =
        columns * PREVIEW_CELL.width + (columns - 1) * PREVIEW_CELL.gap;
    const besideRoom =
        width - 2 * PREVIEW_PADDING - PREVIEW_ACTIONS - PREVIEW_PADDING;
    const actionsBeside = besideRoom >= least;
    const room = actionsBeside ? besideRoom : width - 2 * PREVIEW_PADDING;
    if (room < least) {
        return { actionsBeside: false, stacked: true, cellWidth: room };
    }
    return {
        actionsBeside,
        stacked: false,
        cellWidth: Math.max(
            PREVIEW_CELL.width,
            (room - (columns - 1) * PREVIEW_CELL.gap) / columns,
        ),
    };
}

/** A page's tiles in reading order (#347): top to bottom, then left to right - the order a stack shows. */
export function stackOrder(tiles: readonly PreviewTile[]): PreviewTile[] {
    return [...tiles].sort((a, b) => a.y - b.y || a.x - b.x);
}

/** The host's message that opens a file at a location: a problem at its own column, a definition at the start of its line. */
export function openLocationMessage(
    location: SymbolLocation,
): ModBrowserOpenLocation {
    return {
        type: "openLocation",
        uri: location.uri,
        line: location.line,
        column: location.column ?? 0,
    };
}

/**
 * A preview tile's name, by its id in its page's layout (#347): what its panel is titled, what Add
 * tile lists and what a removed tile's placeholder names. A tile this build does not know - one an
 * update took away - goes by its id.
 */
export function tileLabel(id: string): string {
    switch (id) {
        case "identity":
            return l10n.t("Header");
        case "problems":
            return l10n.t("Problems");
        case "encyclopedia":
            return l10n.t("Encyclopedia");
        case "relations":
            return l10n.t("Relations");
        case "references":
            return relationLabel("referencedBy");
        case "activeAbilities":
            return l10n.t("Active abilities");
        case "passiveAbilities":
            return l10n.t("Passive abilities");
        case "documentation":
            return l10n.t("Documentation");
        case "hierarchy":
            return l10n.t("Model tree");
        case "picture":
            return l10n.t("Picture");
        case "texture":
            return l10n.t("Texture");
        case "waveform":
            return l10n.t("Waveform");
        case "sound":
            return l10n.t("Sound");
        default: {
            const relation = relationLabel(id);
            return relation === id ? id : relation;
        }
    }
}

/** Why a tile is empty or does not apply, by the key the server gives (#347). */
export function tileReasonLabel(reason: string | null | undefined): string {
    switch (reason) {
        case "noProblems":
            return l10n.t("No problems");
        case "notInProject":
            return l10n.t("Not in this project");
        case "planet":
            return l10n.t("Planet cards are not supported yet");
        case "notAUnit":
            return l10n.t("Not a unit");
        case "notForAPlanet":
            return l10n.t("Not for a planet");
        case "notForAPlanetOrUpgrade":
            return l10n.t("Not for a planet or an upgrade");
        case "noEncyclopedia":
            return l10n.t("No encyclopedia text");
        case "notInModFiles":
            return l10n.t("Defined by the game only");
        case "noEnum":
            return l10n.t("Not an enum");
        default:
            return l10n.t("None");
    }
}

/** The page header's notice of the tiles a page gained since its layout was saved (#347); null for none. */
export function newTilesNotice(ids: readonly string[]): string | null {
    if (ids.length === 0) {
        return null;
    }
    const names = ids.map(tileLabel).join(", ");
    return ids.length === 1
        ? l10n.t("1 new tile - {0}", names)
        : l10n.t("{0} new tiles - {1}", ids.length.toLocaleString(), names);
}

/** The layout without the tile `id`, every other entry as it was (#347): Remove from layout. */
export function withoutTile(layout: TileLayout, id: string): TileLayout {
    return { ...layout, tiles: layout.tiles.filter((t) => t.id !== id) };
}

/** The page definition a layout is kept for, by its id (#347): what the arrange mode says it arranges. */
export function pageDefinitionLabel(page: string): string {
    switch (page) {
        case "unit":
            return l10n.t("Unit page");
        case "planet":
            return l10n.t("Planet page");
        case "upgrade":
            return l10n.t("Upgrade page");
        case "team":
            return l10n.t("Team page");
        case "gameObject":
            return l10n.t("Game object page");
        case "models":
            return l10n.t("Model page");
        case "particleSystems":
            return l10n.t("Particle system page");
        case "animations":
            return l10n.t("Animation page");
        case "story":
            return l10n.t("Story page");
        case "battle":
            return l10n.t("Battle page");
        case "textures":
            return l10n.t("Texture page");
        case "audio":
            return l10n.t("Sound page");
        case "luaScripts":
            return l10n.t("Lua script page");
        case "schemaTypes":
            return l10n.t("Schema type page");
        case "schemaTags":
            return l10n.t("Schema tag page");
        case "enums":
            return l10n.t("Enum page");
        case "behaviours":
            return l10n.t("Behaviour page");
        default:
            // Every other XML type is a page of its own, named by its type.
            return l10n.t(
                "{0} page",
                page.startsWith(XML_PREFIX)
                    ? page.slice(XML_PREFIX.length)
                    : page,
            );
    }
}

function actionLabel(action: string): string {
    switch (action) {
        case "open":
            return l10n.t("Open");
        case "definition":
            return l10n.t("Go to definition");
        case "previewUnit":
            return l10n.t("Preview unit");
        case "encyclopedia":
            return l10n.t("Show encyclopedia card");
        case "effectiveObject":
            return l10n.t("Show effective object");
        case "previewModel":
            return l10n.t("Preview model");
        case "previewClip":
            return l10n.t("Preview on its model");
        case "viewTexture":
            return l10n.t("View texture");
        case "playSound":
            return l10n.t("Play sound");
        case "storyGraph":
            return l10n.t("Open story graph");
        case "copyName":
            return l10n.t("Copy name");
        case "reveal":
            return l10n.t("Reveal in File Explorer");
        case "openAsText":
            return l10n.t("Open as text");
        case "exportDat":
            return l10n.t("Export to DAT");
        case "convertFormat":
            return l10n.t("Convert to another format...");
        default:
            return action;
    }
}

/** Why an action is unavailable. */
export function actionReasonLabel(reason: string): string {
    switch (reason) {
        case "shipped":
            return l10n.t("Only the game defines it");
        case "binary":
            return l10n.t("Not a text file");
        case "schema":
            return l10n.t("Defined by the schema");
        case "noModel":
            return l10n.t("No model");
        case "unpaired":
            return l10n.t("No matching model");
        case "noEncyclopedia":
            return l10n.t("No encyclopedia text");
        case "planet":
            return l10n.t("Not for a planet");
        case "packed":
            return l10n.t("Packed in the game's archives");
        case "megaTexture":
            return l10n.t("Packed in the mega texture");
        case "notFound":
            return l10n.t("No file on disk");
        case "notAVariant":
            return l10n.t("Not a variant");
        case "copiesNoPreset":
            return l10n.t("Copies no preset");
        case "gameSamples":
            return l10n.t("Only the event's name is known");
        case "noPreview":
            return l10n.t("No preview for this type");
        case "alreadyDat":
            return l10n.t("Already a compiled DAT");
        case "dependency":
            return l10n.t("Read-only - a dependency's file");
        case "severalFiles":
            return l10n.t("In several files - pick one");
        default:
            return reason;
    }
}

/**
 * A list's search: the pattern and how it is read, the kinds, the factions and the origins. It is
 * the server's - it decides which rows there are to load (#387).
 */
export interface SearchFilter {
    query: string;
    mode: SearchMode;
    kinds: string[];
    factions: string[];
    origins: string[];
}

export const NO_FILTER: SearchFilter = {
    query: "",
    mode: "text",
    kinds: [],
    factions: [],
    origins: [],
};

/**
 * Whether the search holds any row back - what the plate's reset acts on. The mode is no part of it:
 * it narrows nothing without a pattern.
 */
export function filterActive(filter: SearchFilter): boolean {
    return (
        filter.query !== "" ||
        filter.kinds.length > 0 ||
        filter.factions.length > 0 ||
        filter.origins.length > 0
    );
}

/** The UI path the Origin pill's pin is kept under, in the project's view state (#381). */
export const ORIGIN_PIN_PATH = "modBrowser/searchPlate/origin";

/**
 * The UI path the Behaves like pill's pin is kept under (#381). The server narrows only a list that
 * holds a game object by it, so every list can start at it.
 */
export const KINDS_PIN_PATH = "modBrowser/searchPlate/behavesLike";

/** The UI path the Faction pill's pin is kept under (#286), narrowing every list as the kinds do. */
export const FACTIONS_PIN_PATH = "modBrowser/searchPlate/faction";

/**
 * Origins as a pin keeps them: a project by its name, which survives a change to the projects' order
 * that a rank does not. One the workspace no longer has is left out.
 */
export function pinnedOrigins(
    origins: readonly string[],
    layers: readonly SymbolLayer[],
): string[] {
    return origins.flatMap((origin) => {
        if (!origin.startsWith("layer:")) {
            return [origin];
        }
        const rank = Number(origin.slice("layer:".length));
        const layer = layers.find((l) => l.rank === rank);
        return layer === undefined ? [] : [`layer:${layer.name}`];
    });
}

/**
 * A pin's values as the pill's origins, in the order the pill lists them. A project the workspace no
 * longer has drops out, and a pin with nothing left is no pin.
 */
export function originsOfPin(
    pinned: readonly string[] | null,
    layers: readonly SymbolLayer[],
): string[] | null {
    if (pinned === null) {
        return null;
    }
    const wanted = new Set(
        pinned.flatMap((value) => {
            if (!value.startsWith("layer:")) {
                return [value];
            }
            const name = value.slice("layer:".length);
            const layer = layers.find((l) => l.name === name);
            return layer === undefined ? [] : [`layer:${layer.rank}`];
        }),
    );
    const origins = originChoices(layers).filter((o) => wanted.has(o));
    return origins.length > 0 ? origins : null;
}

/** Whether two picks hold the same values, in any order. */
export function samePick(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((value) => b.includes(value));
}

/**
 * The search a list starts at and the plate's reset goes back to: nothing narrowed, but the pinned
 * origins, kinds and factions when there are some (#381, #286).
 */
export function restingFilter(
    origins: readonly string[] | null,
    kinds: readonly string[] | null = null,
    factions: readonly string[] | null = null,
): SearchFilter {
    return {
        ...NO_FILTER,
        origins: [...(origins ?? [])],
        kinds: [...(kinds ?? [])],
        factions: [...(factions ?? [])],
    };
}

/**
 * The search a list rests at: the pinned one for a list at the top, none beneath an entry. A pin says what
 * to look through; what an entry holds is the entry's, and the count beside it is of every row.
 */
export function restsAt(pinned: SearchFilter, beneath: boolean): SearchFilter {
    return beneath ? NO_FILTER : pinned;
}

/**
 * Whether a search is away from the one its list rests at - what the plate's reset acts on. The mode
 * is no part of it: it narrows nothing without a pattern.
 */
export function awayFromRest(
    filter: SearchFilter,
    resting: SearchFilter,
): boolean {
    return (
        filter.query !== "" ||
        !samePick(filter.kinds, resting.kinds) ||
        !samePick(filter.factions, resting.factions) ||
        !samePick(filter.origins, resting.origins)
    );
}

/**
 * A table's column filters (#387): they narrow the rows it has loaded, on top of the search and
 * without asking the server.
 */
export interface ColumnFilters {
    name: string;
    kinds: string[];
    factions: string[];
    origins: string[];
}

export const NO_COLUMN_FILTERS: ColumnFilters = {
    name: "",
    kinds: [],
    factions: [],
    origins: [],
};

/** Whether a column filter is set - what the foot's clear control acts on. */
export function columnFiltersActive(filters: ColumnFilters): boolean {
    return (
        filters.name !== "" ||
        filters.kinds.length > 0 ||
        filters.factions.length > 0 ||
        filters.origins.length > 0
    );
}

/** The loaded rows the column filters leave, in their order. */
export function filteredRows(
    rows: readonly SymbolRow[],
    filters: ColumnFilters,
): SymbolRow[] {
    const name = filters.name.toLowerCase();
    return rows.filter(
        (row) =>
            row.name.toLowerCase().includes(name) &&
            (filters.kinds.length === 0 ||
                row.kinds.some((kind) => filters.kinds.includes(kind))) &&
            (filters.factions.length === 0 ||
                (row.factions ?? []).some((f) => picks(filters.factions, f))) &&
            (filters.origins.length === 0 ||
                filters.origins.includes(row.origin)),
    );
}

/** How many loaded rows are of each kind the server counted, in its order. */
export function loadedKindCounts(
    rows: readonly SymbolRow[],
    kinds: readonly SymbolKindCount[],
): SymbolKindCount[] {
    return kinds.map(({ kind }) => ({
        kind,
        count: rows.filter((row) => row.kinds.includes(kind)).length,
    }));
}

/** How many loaded rows are affiliated with each faction the server counted, in its order (#286). */
export function loadedFactionCounts(
    rows: readonly SymbolRow[],
    factions: readonly SymbolFactionCount[],
): SymbolFactionCount[] {
    return factions.map(({ faction }) => ({
        faction,
        count: rows.filter((row) => picks(row.factions ?? [], faction)).length,
    }));
}

/** The table's foot: the rows shown, of the rows loaded and listed. */
export function footLabel(
    shown: number,
    loaded: number,
    total: number,
    filtered: boolean,
): string {
    return filtered
        ? l10n.t(
              "Showing {0} of {1} loaded, {2} in total",
              shown.toLocaleString(),
              loaded.toLocaleString(),
              total.toLocaleString(),
          )
        : l10n.t(
              "Showing {0} of {1}",
              shown.toLocaleString(),
              total.toLocaleString(),
          );
}

/**
 * Where loading goes on after an answer: the row after its last, or null once every row is there or
 * once `upTo` rows are - Load all asks for no end, a changed search for the rows loaded before (#379).
 * An answer without rows ends it too, so a total the list no longer holds cannot ask forever.
 */
export function nextOffset(
    offset: number,
    got: number,
    total: number,
    upTo = Infinity,
): number | null {
    const next = offset + got;
    return got > 0 && next < total && next < upTo ? next : null;
}

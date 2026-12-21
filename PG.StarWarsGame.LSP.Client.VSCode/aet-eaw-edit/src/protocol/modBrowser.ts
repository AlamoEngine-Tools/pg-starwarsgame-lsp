// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

/**
 * The Mod Browser's protocol (#270): an outline's pages with their counts, and one page of entries,
 * filtered and paged on the server. Mirrors `ModBrowserProtocol.cs`.
 */

import { GET_ENCYCLOPEDIA_ENTRY } from "./encyclopedia";
import { GET_MODEL_DETAIL } from "./modelPreview";
import type { LayoutTilePart, TileLayoutDo } from "./dataObjects";

/**
 * An outline the sidebar picks between, by the key the server names it with (#383). The server
 * lists its outlines in `GetSymbolOutlineResult.outlines`; the client words the ones it knows -
 * `gameData`, `assets`, `scripts`, `schema`, `localisation`, `story` - and keeps no list of its own.
 */
export type SymbolOutline = string;

/** The outline a browser opens on when none was picked: the game's data. */
export const DEFAULT_OUTLINE: SymbolOutline = "gameData";

import type { RequestMethod } from "./requests";

export const GET_SYMBOL_OUTLINE = "aet/getSymbolOutline";
export const GET_SYMBOL_PAGE = "aet/getSymbolPage";
export const GET_SYMBOL_NODE = "aet/getSymbolNode";
export const GET_SYMBOL_PREVIEW = "aet/getSymbolPreview";
/** One tile of an entry's page that the page left pending: its problems, which cost more than the page. */
export const GET_SYMBOL_PREVIEW_TILE = "aet/getSymbolPreviewTile";
/** Keeps a person's layout of a preview page, or resets the page to its default (#347). */
export const SET_TILE_LAYOUT = "aet/setTileLayout";
/** The project's view state, which keeps the search pills' pins (#381). */
export const GET_VIEW_STATE = "aet/getViewState";
export const SET_VIEW_PIN = "aet/setViewPin";

/**
 * The requests the panel's webview may have relayed to its server, and no other: its own five, the
 * view state its pins are kept in, and the encyclopedia card an object's preview embeds.
 */
export const MOD_BROWSER_METHODS: readonly RequestMethod[] = [
    GET_SYMBOL_OUTLINE,
    GET_SYMBOL_PAGE,
    GET_SYMBOL_NODE,
    GET_SYMBOL_PREVIEW,
    GET_SYMBOL_PREVIEW_TILE,
    SET_TILE_LAYOUT,
    GET_VIEW_STATE,
    SET_VIEW_PIN,
    GET_ENCYCLOPEDIA_ENTRY,
    // A model's tree in its preview, read as the model preview reads it.
    GET_MODEL_DETAIL,
];

/** The entry whose relation a page lists, in place of the page's own entries. */
export interface SymbolParent {
    page: string;
    id: string;
    /** `models`, `referencedBy`, `definitions` and the rest. */
    relation: string;
}

/**
 * One entry of a path (#497): an entry picked on the way from a dossier's root down to another. A
 * row of an outline's list, or of a reference, is a root, and its path starts there.
 */
export interface SymbolStep {
    page: string;
    id: string;
}

export interface GetSymbolNodeParams {
    page: string;
    id: string;
    /**
     * The entries above this one in its dossier, root first; none when it is the root. Which pages
     * the entry has depends on them.
     */
    path?: SymbolStep[];
}

/** One relation of an opened entry; a reason says why it lists none. */
export interface SymbolRelation {
    relation: string;
    /** Null until counted, for a relation that needs every object's tags. */
    count?: number | null;
    /** `none`, or `notInModFiles` when the entry's tags are not known. */
    reason?: string | null;
    /**
     * How the relation belongs to its entry (#497): a `page` of the entry's dossier, which depends
     * on the path the entry was reached on, or a `reference`, which never does and whose rows are
     * each the root of a dossier of their own.
     */
    role?: string | null;
    /**
     * The list the relation's rows are rows of (#497): the page that lists their kind at the top, or
     * the key of the list of a kind no list holds at the top - `events`, `flags`. Null for rows of
     * several kinds. The relation shows the columns that list shows.
     */
    lists?: string | null;
    /**
     * Whether the relation is a part of its entry: it lists one entry, shown in the relation's
     * place rather than as a list of one - a campaign's story for a faction.
     */
    part?: boolean;
    /**
     * Whether the relation's rows are listed in its place (#497): directly beneath its entry, with
     * no node of the relation between - a campaign's stories, a story's plot files. One that lists
     * nothing keeps its node, which says why.
     */
    inline?: boolean;
}

/** A value in a document, zero-based: where a rename of it is asked. */
export interface SymbolSpot {
    uri: string;
    line: number;
    column: number;
}

/** Where a definition or a problem starts. */
export interface SymbolLocation {
    uri: string;
    /** Zero-based. */
    line: number;
    /** Zero-based; where a problem starts on its line, absent for a definition. */
    column?: number;
}

export interface GetSymbolNodeResult {
    entry?: SymbolRow | null;
    relations: SymbolRelation[];
    /** Where the definition the game uses is; null for one no text file of the project defines. */
    location?: SymbolLocation | null;
    /** What can be done with the entry - the code lens set - each with why when it cannot. */
    actions?: SymbolAction[];
    /** Opening the entry into its preview; its reason is `noPreview` where its type has none. */
    open?: SymbolAction | null;
    /** The entry's file on disk, for an asset or a script that has one. */
    file?: string | null;
    /** The story the entry opens as its page (#385): a campaign faction's, or one battle of it. */
    story?: SymbolStoryTarget | null;
    /** The localisation file the entry opens as the grid (#386); none for every other entry. */
    grid?: SymbolGrid | null;
    /** The entry that opens in this one's place (#386): a language's only file, one of those it holds. */
    opens?: SymbolStep | null;
    /** Where an entry of no list of its own is found (#386): a localisation file's language. */
    listedUnder?: SymbolStep | null;
}

/** A localisation file as the grid opens it: the file, or its language siblings as one table. */
export interface SymbolGrid {
    /** The grid's key, one per file. */
    page: string;
    /** The files, in the order their languages take as columns. */
    files: string[];
    label: string;
}

/** A story, as `aet/getStoryGraph` is asked for it. */
export interface SymbolStoryTarget {
    campaign: string;
    faction: string;
    /** The battle the story is cut down to, by its scope key; absent for the whole story. */
    scope?: string | null;
    /** What that battle is listed as. */
    scopeLabel?: string | null;
}

/** One thing that can be done with an entry. */
export interface SymbolAction {
    /**
     * `definition`, `previewUnit`, `encyclopedia`, `effectiveObject`, `previewModel`, `previewClip`
     * (an animation, on its model), `viewTexture` or `reveal`, and for a localisation file
     * `openAsText`, `exportDat` and `convertFormat`.
     */
    action: string;
    /** Why it is unavailable; null when it is available. */
    reason?: string | null;
    /**
     * The entry's default action: the first on its page and in its context menu, ahead of opening
     * the entry and of going to its definition.
     */
    default?: boolean;
}

/** An entry's preview: its adapter's fixed grid, and every tile placed on it. */
export interface GetSymbolPreviewResult {
    /** `gameObject`, `xmlObject`, `model`, `particleSystem` or `luaScript`; null when the entry has no preview. */
    adapter?: string | null;
    tiles: PreviewTile[];
    /** The grid's columns and rows; the webview stretches them over the tab. */
    columns?: number;
    rows?: number;
    /** The page definition that answered (#347): `planet`, `unit`, `upgrade`, `team`, `gameObject`, or the entry's page. */
    page?: string | null;
    /** The layout the tiles are placed by (#347): every tile of the page's catalogue, and its spacers. */
    layout?: TileLayout | null;
    /** The catalogue's tiles a saved layout does not hold (#347): reported and offered as New, never placed. */
    newTiles?: string[];
    /** Whether the layout is the person's saved copy rather than the page's default (#347). */
    saved?: boolean;
    /** The page's default layout (#347): what Reset to default brings back, and what the arrange mode marks Default. */
    defaultLayout?: TileLayout | null;
}

/** A preview page's tiles (#347): the data object a page's default and a saved layout both are. */
export type TileLayout = TileLayoutDo;

/** One tile of a layout; a spacer's id starts with `spacer:`. */
export type LayoutTile = LayoutTilePart;

/**
 * The states a tile is in (#347): it has content, applies and is empty, does not apply, or is a saved
 * layout's tile whose kind the page no longer has. A pending tile is filled by a request of its own
 * (`aet/getSymbolPreviewTile`): a definition's problems take its whole file's diagnostics.
 */
export type PreviewTileState =
    "content" | "empty" | "outOfScope" | "removed" | "pending";

/** One tile of an entry's page, by its id in the page's layout. */
export interface GetSymbolPreviewTileParams {
    page: string;
    id: string;
    tile: string;
}

/** The tile filled; null where the entry is gone. */
export interface GetSymbolPreviewTileResult {
    tile?: PreviewTile | null;
}

/** Keeps `layout` as the person's layout of `page`; a null layout resets the page to its default. */
export interface SetTileLayoutParams {
    page: string;
    layout: TileLayout | null;
}

/** The page's layout as it is drawn from now on, and how it stands to the page's catalogue. */
export interface SetTileLayoutResult {
    layout: TileLayout;
    newTiles: string[];
}

/** One tile, placed and sized in grid cells; which members it fills depends on its kind. */
export interface PreviewTile {
    /** `identity`, `problems`, `encyclopedia` or `entries`. */
    kind: string;
    /** Its id in its page's layout (#347). */
    id?: string | null;
    /** What it shows for this entry (#347). */
    state?: PreviewTileState;
    /** Why it is empty or out of scope, by a key the client words. */
    reason?: string | null;
    /** The relations tile's relations, each with its entries. */
    groups?: PreviewRelationGroup[] | null;
    /** Its first column and row, from 0. */
    x: number;
    y: number;
    width: number;
    height: number;
    relation?: string | null;
    count?: number | null;
    entry?: SymbolRow | null;
    location?: SymbolLocation | null;
    variantOf?: string | null;
    entries?: PreviewEntry[];
    objectId?: string | null;
    /** The identity tile's counts, in the order shown - a model's bones, textures and the rest. */
    facts?: PreviewFact[] | null;
    /** The identity tile's file on disk, for an asset or a script that has one. */
    file?: PreviewFile | null;
    /** A documentation tile's properties, in the order shown, each by a key the panel names. */
    properties?: PreviewProperty[] | null;
    /** A documentation tile's description, in the language the server documents in. */
    text?: string | null;
    /** A documentation tile's notes, ranked as the hovers rank them. */
    notes?: PreviewNote[] | null;
}

/** One relation of the relations tile. */
export interface PreviewRelationGroup {
    relation: string;
    count: number;
    entries: PreviewEntry[];
}

/** One property of a schema element: `valueType`, `references`, `enum` and the rest. */
export interface PreviewProperty {
    key: string;
    /** As the schema names it; empty for a property that is only there or not. */
    value: string;
}

/** One note on a schema element: its kind, what it says and what the kind carries. */
export interface PreviewNote {
    kind: string;
    text?: string | null;
    value?: string | null;
}

/** A file on disk, as its header describes it. */
export interface PreviewFile {
    /** Its size in bytes. */
    size: number;
    /** When it was created and last changed, as ISO 8601 UTC timestamps. */
    created: string;
    modified: string;
    /** A script's line count. */
    lines?: number | null;
}

/** One count in an identity tile: `bones`, `textures`, `particleSystems` or `animations`. */
export interface PreviewFact {
    key: string;
    value: number;
}

/** One line of a problems or entries tile. */
export interface PreviewEntry {
    name: string;
    detail?: string | null;
    /** An enum value's value where it is not its name. */
    value?: string | null;
    /** The entry it opens; absent for a problem. */
    row?: SymbolRow | null;
    /** Where a problem is. */
    location?: SymbolLocation | null;
    /** A problem's severity, "error" or "warning". */
    severity?: string | null;
    /**
     * A problem the server found in an asset: "missingTexture" or "missingParticleSystem", and for an
     * animation the game never opens "clipTypeUnknown" or "clipTakeNotReached".
     */
    reason?: string | null;
}

export interface GetSymbolOutlineParams {
    outline: SymbolOutline;
}

/**
 * One page of an outline: `xml:<type>`, `models`, `enums` and the rest; `loc:<file path>` for a
 * localisation file. A story and its battles are entries of `story:<campaign>`, which no outline
 * lists: they are reached through their campaign and their faction (#497).
 */
export interface SymbolPageSummary {
    page: string;
    count: number;
}

/** A layer of the project; an origin `layer:N` names one by rank. */
export interface SymbolLayer {
    rank: number;
    name: string;
}

export interface GetSymbolOutlineResult {
    pages: SymbolPageSummary[];
    layers: SymbolLayer[];
    /** Every outline the server serves, by key, in the order a sidebar lists them. */
    outlines: SymbolOutline[];
}

export interface GetSymbolPageParams {
    page: string;
    /** A name to match; in plain text, names starting with it come first. */
    query?: string;
    /** How the query is read; none is text. */
    queryMode?: "text" | "wildcard" | "regex";
    /** Kinds an entry must be one of. */
    kinds?: string[];
    /** Factions a game object must be affiliated with, one at least, compared without case (#286). */
    factions?: string[];
    /** Origins an entry must come from: `game`, `project`, `layer:N`. */
    origins?: string[];
    /**
     * The column sorted by - `name`, `type`, `kinds`, `factions` or `origin` - before the page is
     * cut; none keeps the list's own order.
     */
    sort?: string;
    descending?: boolean;
    offset?: number;
    /** The most rows sent; none sends the whole list. */
    limit?: number;
    /** When set, the page lists this entry's relation. */
    parent?: SymbolParent;
    /**
     * The entries above `parent` in its dossier, root first; none when it is the root. What a page
     * of the dossier lists depends on them.
     */
    path?: SymbolStep[];
}

/** One entry, as the definition the game uses. */
export interface SymbolRow {
    id: string;
    name: string;
    type?: string | null;
    kinds: string[];
    origin: string;
    originName?: string | null;
    overrides: string[];
    /** The page the entry opens on; none for a missing name, a tag or a definition's place. */
    page?: string | null;
    /** An enum value's value - what the engine uses for it - beside its name, the key XML writes. */
    value?: string | null;
    /**
     * The factions a game object is affiliated with (#286), each once, in the order its
     * `Affiliation` writes them - its base's for a variant with none of its own. None for any other
     * entry.
     */
    factions?: string[];
    /** Where an overridden definition is, for a go-to; none for one no editor can open. */
    location?: SymbolLocation | null;
    /** A definition inside packed data - the game's own or a MEG's - with no file to open. */
    packed?: boolean;
    /**
     * What the row is listed under, in a list whose rows come in groups (#497): a campaign's
     * `Campaign_Set`. Absent for a row listed outside every group.
     */
    group?: string | null;
    /**
     * Where a campaign writes its set, the place a rename of it is asked at (#386). Absent for a campaign
     * in no set, and for one the project may not rewrite.
     */
    setAt?: SymbolSpot | null;
    /**
     * The file on disk a localisation file's row is for (#386): of a set of language files the one in the
     * language it is listed under.
     */
    file?: string | null;
    /**
     * What a list names the row by, where that is not the entry's own name (#497): a campaign's
     * story by the faction it is the story of.
     */
    listedAs?: string | null;
    /**
     * What the row says besides its name and its columns, for a hint on it (#497): a story's plot
     * manifest, as its campaign writes it.
     */
    detail?: string | null;
}

/** A kind with how many entries of the list are of it. */
export interface SymbolKindCount {
    kind: string;
    count: number;
}

/** A faction with how many entries of the list are affiliated with it (#286). */
export interface SymbolFactionCount {
    faction: string;
    count: number;
}

export interface GetSymbolPageResult {
    rows: SymbolRow[];
    total: number;
    /**
     * Every kind a game object can be, counted over every filter but the kind filter. Empty for a
     * list without game objects.
     */
    kinds?: SymbolKindCount[];
    /**
     * Every faction a game object of the list names, by name, counted over every filter but the
     * faction filter (#286). Empty for a list without game objects.
     */
    factions?: SymbolFactionCount[];
}

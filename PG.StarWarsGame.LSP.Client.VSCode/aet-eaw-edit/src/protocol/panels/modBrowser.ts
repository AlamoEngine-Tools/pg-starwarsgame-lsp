// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The Mod Browser's messages (#208): ModBrowserPanel and modBrowser.tsx. Its lists, pages and previews
// come through the shared request relay (common.ts) on MOD_BROWSER_METHODS; these are the rest.

import type { SymbolOutline, SymbolSpot, SymbolStep } from "../modBrowser";
import type {
    LocalisationEditorToHost,
    LocalisationEditorToWebview,
} from "./localisationEditor";

/**
 * The type of the envelope a localisation page's messages travel in, both ways (#384): the grid as
 * a page shares the browser's webview, so its messages name the page they belong to.
 */
export const LOCALISATION_ENVELOPE = "localisation";

/** The bundle is listening; the outline can be sent. */
export interface ModBrowserReady {
    type: "ready";
}

/** One of an entry's actions, run by its command with the entry and this panel's project. */
export interface ModBrowserRun {
    type: "run";
    action: string;
    id: string;
    name: string;
    /** The entry's type: one name may be objects of several types. */
    objectType?: string | null;
    /**
     * The story the entry is, for the action that opens its graph (#385): a campaign faction's
     * story, or one battle of it. Absent for every entry that is no story.
     */
    story?: ModBrowserStoryTarget | null;
}

/** One of a localisation file's actions (#386), run on that file. */
export interface ModBrowserRunFile {
    type: "runFile";
    action: string;
    path: string;
}

/** One of the Localisation lists' own actions (#386): about the project, and no entry of it. */
export interface ModBrowserRunProject {
    type: "runProject";
    /** `openTextFile` opens the project's text file itself, with every language. */
    action: "newLocalisationProject" | "setLocalisationFormat" | "openTextFile";
}

/** Renames a campaign set (#386), asked at where one campaign of the project writes it. */
export interface ModBrowserRenameSet {
    type: "renameSet";
    set: string;
    at: SymbolSpot;
}

/** Opens a file at a line and a column: a row's definition, or a place a preview names. */
export interface ModBrowserOpenLocation {
    type: "openLocation";
    uri: string;
    line: number;
    /** Zero-based; 0 for a definition, which starts its line. */
    column: number;
}

/** Copies an entry's name. */
export interface ModBrowserCopy {
    type: "copy";
    text: string;
}

/** Shows an entry's file in the file manager. */
export interface ModBrowserReveal {
    type: "reveal";
    path: string;
}

/**
 * A localisation page was picked: its files are to be read as one table. The host answers with
 * {@link ModBrowserLocalisationOpened} once it knows which editor the files get.
 */
export interface ModBrowserOpenLocalisation {
    type: "openLocalisation";
    /** The page's key, which names it in every later message. */
    page: string;
    /** The page's files, in the order their languages take as columns. */
    files: string[];
    /** What the page is called, for the messages about its files. */
    label: string;
    /** The language to show alone: the one the file was opened beneath. None shows them all. */
    language?: string | null;
}

/**
 * An open localisation page is aimed at one language, or back at all of them: the grid stays as it
 * is, with what is staged in it, and shows other columns.
 */
export interface ModBrowserFocusLocalisation {
    type: "focusLocalisation";
    page: string;
    language: string | null;
}

/** A localisation page was left: what is still staged against it is offered for saving. */
export interface ModBrowserCloseLocalisation {
    type: "closeLocalisation";
    page: string;
}

/** One message of a localisation page's grid to its host, in the page's envelope. */
export interface ModBrowserLocalisationToHost {
    type: typeof LOCALISATION_ENVELOPE;
    page: string;
    message: LocalisationEditorToHost<unknown>;
}

/** A story as its graph is opened for it: a campaign faction's, or one battle of it. */
export interface ModBrowserStoryTarget {
    campaign: string;
    faction: string;
    /** The battle the story is cut down to, by its scope key; absent for the whole story. */
    scope?: string | null;
    /** What that battle is listed as. */
    scopeLabel?: string | null;
}

/**
 * An entry the browser is opened at (#386): by the way down to it, or by itself, for an entry whose
 * place only the server knows.
 */
export type ModBrowserTarget = ModBrowserPath | ModBrowserEntryTarget;

/** An entry of no list of its own - a localisation file - which is found where the server lists it. */
export interface ModBrowserEntryTarget {
    outline: SymbolOutline;
    entry: SymbolStep;
}

/**
 * A list of an outline, then the row and the relation down to an entry, each step a row of the list the
 * step before names.
 */
export interface ModBrowserPath {
    outline: SymbolOutline;
    /** The outline's list, by its page. */
    list: string;
    /** The rows down to the entry: the first a row of the list, each next one of a relation of the one before. */
    steps: ModBrowserTargetStep[];
}

/** One row on the way to a target, and the relation of the row before that holds it. */
export interface ModBrowserTargetStep {
    /** The relation of the row before; absent for a row of the outline's list. */
    relation?: string;
    id: string;
}

export type ModBrowserToHost =
    | ModBrowserReady
    | ModBrowserRun
    | ModBrowserRunFile
    | ModBrowserRunProject
    | ModBrowserRenameSet
    | ModBrowserOpenLocation
    | ModBrowserCopy
    | ModBrowserReveal
    | ModBrowserRequestTexture
    | ModBrowserRequestSound
    | ModBrowserOpenLocalisation
    | ModBrowserFocusLocalisation
    | ModBrowserCloseLocalisation
    | ModBrowserLocalisationToHost;

/**
 * A texture entry's bytes, by its name (#498). Bytes do not ride the relayed JSON requests: the host
 * collects them off the server's pipe, as the model preview's are.
 */
export interface ModBrowserRequestTexture {
    type: "requestTexture";
    name: string;
    /** Echoed in the answer, so the page takes only the answer to its latest request. */
    request: number;
}

/** A sound entry's bytes, by its path (#499), collected off the server's pipe as a texture's are. */
export interface ModBrowserRequestSound {
    type: "requestSound";
    path: string;
    /** Echoed in the answer, so the page takes only the answer to its latest request. */
    request: number;
}

/** The outline to show: the one the reader picked in the view. */
export interface ModBrowserOutline {
    type: "outline";
    outline: SymbolOutline;
}

/** The server's index changed; what was loaded is asked again. */
export interface ModBrowserRefresh {
    type: "refresh";
}

/**
 * The editor's Go to Definition command ran on this panel's tab: the entry the keys are on is gone to.
 * The key is the editor's to bind, so the webview reads none for it.
 */
export interface ModBrowserDefinition {
    type: "definition";
}

/**
 * How many rows a list opens with and one answer holds, as the setting says (#378): sent before the
 * first outline, and again whenever the setting changes. Null once the setting is emptied.
 */
export interface ModBrowserMaxRows {
    type: "maxRows";
    maxRows: number | null;
}

/** Goes to an entry of the outline just sent (#386), as a command that opened an editor of its own named it. */
export interface ModBrowserGoTo {
    type: "goTo";
    target: ModBrowserTarget;
}

/** A texture's bytes, or why there are none. */
export interface ModBrowserTexture {
    type: "texture";
    name: string;
    request: number;
    /** The extension the file was found under; the bytes pick the decoder. */
    format: string | null;
    data: Uint8Array | null;
    error: string | null;
}

/** A sound's bytes, or why there are none. */
export interface ModBrowserSound {
    type: "sound";
    path: string;
    request: number;
    data: Uint8Array | null;
    error: string | null;
}

/**
 * A localisation page's files are ready to be shown: which of the two editors they get, or why
 * they cannot be opened.
 */
export interface ModBrowserLocalisationOpened {
    type: "localisationOpened";
    page: string;
    /** `text` or `credits`; null when the page could not be opened. */
    category: string | null;
    error?: string | null;
}

/** One message of the host to a localisation page's grid, in the page's envelope. */
export interface ModBrowserLocalisationToWebview {
    type: typeof LOCALISATION_ENVELOPE;
    page: string;
    message: LocalisationEditorToWebview;
}

export type ModBrowserToWebview =
    | ModBrowserOutline
    | ModBrowserRefresh
    | ModBrowserDefinition
    | ModBrowserMaxRows
    | ModBrowserGoTo
    | ModBrowserTexture
    | ModBrowserSound
    | ModBrowserLocalisationOpened
    | ModBrowserLocalisationToWebview;

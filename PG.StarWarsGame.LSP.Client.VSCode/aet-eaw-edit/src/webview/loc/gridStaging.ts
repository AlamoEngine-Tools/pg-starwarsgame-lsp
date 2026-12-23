// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Edit-mode staging for the localisation grids, kept free of React so it can be unit-tested: the
// commands the server accepts, applied locally so an edit shows the moment it is made rather than
// after a round trip - a server call per keystroke over 19,000 rows is not viable - and folded down
// before they are sent.
//
// One set of rules for both grids. What differs is how a command names its row:
// - a translation file by KEY, because it is a lookup table where the key is the identity and the
//   order rows sit in carries no meaning the reader can see;
// - a credits file by POSITION, because it is a running order the crawl plays top to bottom,
//   repeating one key on hundreds of rows as a formatting directive.

import { LocRow, LocValue } from "./locRow";

// ── translation files: by key ───────────────────────────────────────────────────────────────────

export interface TranslationCommand {
    kind: "setValue" | "addEntry" | "deleteEntry" | "renameKey" | "addLanguage";
    key?: string;
    newKey?: string;
    language?: string;
    value?: string;
    values?: LocValue[];
}

/** Commands that change which entries exist, so an edit staged before one is about a different file. */
const TRANSLATION_STRUCTURAL = new Set<string>([
    "addEntry",
    "deleteEntry",
    "renameKey",
]);

/**
 * Applies one staged translation command locally. Returns a new list; the input is untouched so
 * React sees a changed reference.
 *
 * A command naming a key the file does not have is dropped rather than throwing: the server refuses
 * the same batch by name, and a webview that threw here would take the whole grid down mid-typing.
 */
export function applyTranslationCommand(
    rows: LocRow[],
    command: TranslationCommand,
): LocRow[] {
    switch (command.kind) {
        case "setValue": {
            const at = indexOfKey(rows, command.key);
            return at < 0
                ? rows
                : setCellAt(
                      rows,
                      at,
                      command.language ?? "",
                      command.value ?? "",
                  );
        }

        case "addEntry":
            // Appended, because position means nothing here - the editor scrolls the reader to it.
            return renumber([
                ...rows,
                {
                    index: rows.length,
                    key: command.key ?? "",
                    values: [...(command.values ?? [])],
                },
            ]);

        case "deleteEntry": {
            const at = indexOfKey(rows, command.key);
            return at < 0 ? rows : renumber(rows.filter((_, i) => i !== at));
        }

        case "renameKey": {
            const at = indexOfKey(rows, command.key);
            return at < 0
                ? rows
                : rows.map((row, i) =>
                      i === at ? { ...row, key: command.newKey ?? "" } : row,
                  );
        }

        case "addLanguage":
            return withLanguage(rows, command.language ?? "");

        default:
            return rows;
    }
}

/**
 * Folds repeated edits of one cell down to the last. Typing stages a command per committed cell, so
 * without this a long session sends a queue full of intermediate values and a failure naming
 * "change 148" means nothing. Never across an add, delete or rename: those change what a key
 * addresses, so hoisting an edit over one would land it on a different entry.
 */
export function coalesceTranslationCommands(
    commands: TranslationCommand[],
): TranslationCommand[] {
    return coalesceCells(commands, TRANSLATION_STRUCTURAL, (command) =>
        command.kind === "setValue"
            ? `${command.key}\u0000${command.language}`
            : null,
    );
}

// ── credits files: by position ──────────────────────────────────────────────────────────────────

export interface CreditsCommand {
    kind: string;
    index?: number;
    toIndex?: number;
    key?: string;
    language?: string;
    value?: string;
    values?: LocValue[];
    expectedKey?: string;
}

/**
 * Everything the credits grid can stage. Nothing reaches disk outside Save, so a kind missing here
 * would have no local representation and the reader would see no effect until saving.
 */
export const CREDITS_KINDS = new Set<string>([
    "setCell",
    "setKey",
    "insertRow",
    "deleteRow",
    "moveRow",
    "addLanguage",
]);

/** Commands whose effect on row positions invalidates indices staged before them. */
const CREDITS_STRUCTURAL = new Set<string>([
    "insertRow",
    "deleteRow",
    "moveRow",
]);

/**
 * Applies one staged credits command locally. Returns a new list, every row's index its position:
 * the server resolves commands by index against the document as of all preceding ones, so a stale
 * index here would compose into an edit the reader never made.
 */
export function applyCreditsCommand(
    rows: LocRow[],
    command: CreditsCommand,
): LocRow[] {
    switch (command.kind) {
        case "setCell": {
            const at = rowAt(rows, command.index);
            return at === undefined
                ? rows
                : renumber(
                      setCellAt(
                          rows,
                          at,
                          command.language ?? "",
                          command.value ?? "",
                      ),
                  );
        }

        case "setKey": {
            const at = rowAt(rows, command.index);
            return at === undefined
                ? rows
                : renumber(
                      rows.map((row, i) =>
                          i === at ? { ...row, key: command.key ?? "" } : row,
                      ),
                  );
        }

        case "insertRow": {
            const at = command.index ?? rows.length;
            if (at < 0 || at > rows.length) {
                return rows;
            }
            const next = [...rows];
            next.splice(at, 0, {
                index: at,
                key: command.key ?? "",
                values: [...(command.values ?? [])],
            });
            return renumber(next);
        }

        case "deleteRow": {
            const at = rowAt(rows, command.index);
            return at === undefined
                ? rows
                : renumber(rows.filter((_, i) => i !== at));
        }

        case "moveRow": {
            const from = rowAt(rows, command.index);
            const to = command.toIndex;
            if (
                from === undefined ||
                to === undefined ||
                to < 0 ||
                to >= rows.length
            ) {
                return rows;
            }
            const next = [...rows];
            const [moved] = next.splice(from, 1);
            next.splice(to, 0, moved);
            return renumber(next);
        }

        case "addLanguage":
            return renumber(withLanguage(rows, command.language ?? ""));

        default:
            return rows;
    }
}

/**
 * Folds repeated edits of one cell down to the last, as for a translation file. Never across an
 * insert, delete or move: those change what an index means, so hoisting an edit above one would
 * land it on the wrong row.
 */
export function coalesceCreditsCommands(
    commands: CreditsCommand[],
): CreditsCommand[] {
    return coalesceCells(commands, CREDITS_STRUCTURAL, (command) =>
        command.kind === "setCell"
            ? `${command.index}\u0000${command.language}`
            : null,
    );
}

// ── what both share ─────────────────────────────────────────────────────────────────────────────

/** What a row says in `language`; empty where it has no cell for it. */
export function cellValue(row: LocRow, language: string): string {
    return row.values.find((v) => v.language === language)?.value ?? "";
}

/**
 * Folds the edits of one cell down to the last. `cellOf` names the cell a command edits, or null
 * for a command that edits none; a structural command forgets every cell, since what a cell is
 * called changes across it.
 */
function coalesceCells<C extends { kind: string }>(
    commands: C[],
    structural: ReadonlySet<string>,
    cellOf: (command: C) => string | null,
): C[] {
    const result: C[] = [];
    // Cell -> position in `result`.
    let lastEdit = new Map<string, number>();

    for (const command of commands) {
        if (structural.has(command.kind)) {
            result.push(command);
            lastEdit = new Map();
            continue;
        }

        const cell = cellOf(command);
        if (cell === null) {
            result.push(command);
            continue;
        }

        const previous = lastEdit.get(cell);
        if (previous === undefined) {
            lastEdit.set(cell, result.length);
            result.push(command);
        } else {
            result[previous] = command;
        }
    }

    return result;
}

function indexOfKey(rows: LocRow[], key: string | undefined): number {
    return key === undefined ? -1 : rows.findIndex((row) => row.key === key);
}

function rowAt(rows: LocRow[], index: number | undefined): number | undefined {
    return index === undefined || index < 0 || index >= rows.length
        ? undefined
        : index;
}

/** The rows with one cell of row `at` set. */
function setCellAt(
    rows: LocRow[],
    at: number,
    language: string,
    value: string,
): LocRow[] {
    return rows.map((row, i) =>
        i === at
            ? { ...row, values: withValue(row.values, language, value) }
            : row,
    );
}

function withValue(
    values: LocValue[],
    language: string,
    value: string,
): LocValue[] {
    const existing = values.findIndex((v) => v.language === language);
    if (existing < 0) {
        return [...values, { language, value }];
    }
    return values.map((v, i) => (i === existing ? { language, value } : v));
}

/** Every row given an empty cell in `language` where it has none. */
function withLanguage(rows: LocRow[], language: string): LocRow[] {
    if (!language) {
        return rows;
    }
    return rows.map((row) =>
        row.values.some((v) => v.language === language)
            ? row
            : { ...row, values: [...row.values, { language, value: "" }] },
    );
}

/**
 * Keeps every row's index equal to its position. A credits command is resolved by it; the
 * translation grid uses it to name a row in the DOM and to scroll a freshly added one into view.
 */
function renumber(rows: LocRow[]): LocRow[] {
    return rows.map((row, index) =>
        row.index === index ? row : { ...row, index },
    );
}

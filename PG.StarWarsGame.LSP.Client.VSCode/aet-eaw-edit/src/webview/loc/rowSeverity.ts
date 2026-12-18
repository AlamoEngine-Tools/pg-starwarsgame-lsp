// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Which rows and cells a validation run has something to say about, and how badly.

import type { Finding } from "../shared/problemList";
import { problemLook } from "../shared/problemLook";
import { LocProblem } from "./useLocPanel";
import { LocRow } from "./locRow";

/** Highest-first, so the worst finding on a row is the one that colours it. */
const RANK: Record<string, number> = { error: 3, warning: 2, info: 1 };

/** What a cell is squiggled with: the level of its worst finding, and that finding's message. */
export type CellFinding = Finding;

/**
 * The worst finding against each cell, by row index and then by language - null for the key. A
 * finding names a language when it is about one value, and the key when it is about the entry; one
 * about a value that is empty goes to the key, since an empty cell has no text to squiggle.
 */
export function findingsByCell(
    problems: readonly LocProblem[],
    rows: readonly LocRow[],
    isEmpty: (row: LocRow, language: string) => boolean,
): Map<number, Map<string | null, CellFinding>> {
    const cells = new Map<number, Map<string | null, CellFinding>>();
    if (problems.length === 0) {
        return cells;
    }

    const byIndex = new Map(rows.map((row) => [row.index, row]));
    const byKey = new Map<string, LocRow[]>();
    for (const row of rows) {
        byKey.set(row.key, [...(byKey.get(row.key) ?? []), row]);
    }

    for (const problem of problems) {
        const targets =
            problem.index !== null && problem.index !== undefined
                ? [byIndex.get(problem.index)].filter(
                      (row) => row !== undefined,
                  )
                : problem.key === null || problem.key === undefined
                  ? []
                  : (byKey.get(problem.key) ?? []);
        const level = problemLook(problem.severity).tone;
        for (const row of targets) {
            const language = problem.language ?? null;
            const column =
                language !== null && isEmpty(row, language) ? null : language;
            const marked =
                cells.get(row.index) ?? new Map<string | null, CellFinding>();
            const current = marked.get(column);
            if (
                current === undefined ||
                rankOf(level) > rankOf(current.level)
            ) {
                marked.set(column, { level, message: problem.message });
            }
            cells.set(row.index, marked);
        }
    }
    return cells;
}

/**
 * The worst severity reported against each row, keyed by row index.
 *
 * Built once per validation result rather than scanned per row: a master text file runs to tens of
 * thousands of rows, and the grid re-renders on every scroll.
 *
 * A row with nothing against it is absent from the map, which is what lets the caller leave valid
 * rows unmarked - an "ok" class on every row would tint the whole table.
 */
export function severityByRow(
    problems: readonly LocProblem[],
    rows: readonly LocRow[],
): Map<number, string> {
    if (problems.length === 0) {
        return new Map();
    }

    // Keys are not unique - a duplicate is the whole point of one of these findings - so a key-
    // addressed problem marks every row carrying it, not just the first.
    const rowsByKey = new Map<string, number[]>();
    for (const row of rows) {
        const existing = rowsByKey.get(row.key);
        if (existing) {
            existing.push(row.index);
        } else {
            rowsByKey.set(row.key, [row.index]);
        }
    }

    const worst = new Map<number, string>();
    const mark = (index: number, severity: string): void => {
        const current = worst.get(index);
        if (current === undefined || rankOf(severity) > rankOf(current)) {
            worst.set(index, severity);
        }
    };

    for (const problem of problems) {
        // Index first: it is the only thing that can point at a row with no key, and a blank key is
        // exactly the row worth pointing at.
        if (problem.index !== null && problem.index !== undefined) {
            mark(problem.index, problem.severity);
            continue;
        }

        if (problem.key === null || problem.key === undefined) {
            continue;
        }
        for (const index of rowsByKey.get(problem.key) ?? []) {
            mark(index, problem.severity);
        }
    }

    return worst;
}

function rankOf(severity: string): number {
    return RANK[severity] ?? RANK.warning;
}

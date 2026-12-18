// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A list of problems as the editor's own Problems view draws one, for every panel that lists problems.
//
// Each panel drew its problems its own way: the story graph put every finding that was not an error under
// the warning mark, the localisation editor named its rows and dropped the level, the preview put its id at
// the end. One row now, the Problems view's - the mark, the message, then source(code) and the place, dim -
// grouped under the file the problems are in, and filtered the way that view filters.

import * as l10n from "@vscode/l10n";

import type { Severity } from "./Icon";
import { problemLook } from "./problemLook";

/** A file problems are grouped under: its name, and its folders from `Data` on. */
export interface ProblemFile {
    key: string;
    name: string;
    dir: string;
}

/** One problem as a list shows it. */
export interface ListedProblem {
    /** Unique in its list. */
    key: string;
    level: Severity;
    message: string;
    /** What found it: the server's name for a diagnostic, `render-time` for the preview's own. */
    source: string | null;
    /** The diagnostic's id. */
    code: string | null;
    /** Where in its file: a line and column, or the row and column of a table. */
    place: string | null;
    file: ProblemFile | null;
    /** Shows what the problem is about; null for one that names nothing to show. */
    open: (() => void) | null;
}

/** The server's name on its diagnostics, as the Problems view shows it. */
export const SERVER_SOURCE = "aetswg";

export const ALL_LEVELS: ReadonlySet<Severity> = new Set<Severity>([
    "error",
    "warning",
    "info",
]);

/** What a list shows: a text, and the levels switched on. */
export interface ProblemFilter {
    text: string;
    levels: ReadonlySet<Severity>;
}

/** What a thing a finding names is squiggled with: the worst level against it, and that finding's message. */
export interface Finding {
    level: Severity;
    message: string;
}

const RANK: Record<Severity, number> = { error: 3, warning: 2, info: 1 };

/** The worst finding against each thing the findings name, by its name in lower case. */
export function worstFindings<T extends { severity: string; message: string }>(
    findings: readonly T[],
    nameOf: (finding: T) => string | null | undefined,
): Map<string, Finding> {
    const worst = new Map<string, Finding>();
    for (const finding of findings) {
        const name = nameOf(finding)?.trim().toLowerCase();
        if (!name) {
            continue;
        }
        const level = problemLook(finding.severity).tone;
        const held = worst.get(name);
        if (held === undefined || RANK[level] > RANK[held.level]) {
            worst.set(name, { level, message: finding.message });
        }
    }
    return worst;
}

/** `source(code)`, the source alone, or nothing. */
export function problemDetail(problem: ListedProblem): string {
    if (problem.source !== null && problem.code !== null) {
        return `${problem.source}(${problem.code})`;
    }
    return problem.source ?? "";
}

/** A 0-based line and column as the editor counts them, from one. */
export function lineAndColumn(
    line: number | null | undefined,
    column: number | null | undefined,
): string | null {
    if (line === null || line === undefined) {
        return null;
    }
    return l10n.t("Ln {0}, Col {1}", line + 1, (column ?? 0) + 1);
}

/** The level's name, for a tooltip. */
export function levelName(level: Severity): string {
    switch (level) {
        case "error":
            return l10n.t("Error");
        case "info":
            return l10n.t("Info");
        default:
            return l10n.t("Warning");
    }
}

/** A tooltip naming a finding: its level, then its whole message. */
export function levelTip(level: Severity, message: string): string {
    return `${levelName(level)}: ${message}`;
}

/** A row's tooltip. */
export function problemTip(problem: ListedProblem): string {
    return levelTip(problem.level, problem.message);
}

/** What Copy puts on the clipboard: the problem as one line, where it is first. */
export function problemLine(problem: ListedProblem): string {
    const where = [
        problem.file?.name,
        problem.place === null ? null : `[${problem.place}]`,
    ]
        .filter((part) => part !== null && part !== undefined)
        .join(" ");
    const detail = problemDetail(problem);
    return (
        (where === "" ? "" : `${where}: `) +
        problemTip(problem) +
        (detail === "" ? "" : ` ${detail}`)
    );
}

/** The file a URI names, for grouping. */
export function fileOf(uri: string): ProblemFile {
    const path = decodeURIComponent(uri.replace(/^[a-z]+:\/\//i, ""));
    const parts = path.split(/[\\/]/).filter((part) => part !== "");
    const name = parts.pop() ?? uri;
    const data = parts.map((part) => part.toLowerCase()).lastIndexOf("data");
    const dir = data >= 0 ? parts.slice(data).join("/") : (parts.pop() ?? "");
    return { key: uri, name, dir };
}

/**
 * The problems the filter keeps. Terms are taken apart at commas; a problem must hold every plain term
 * in its message, source, code, place or file name, and none of the terms after a `!`.
 */
export function applyProblemFilter(
    problems: readonly ListedProblem[],
    filter: ProblemFilter,
): ListedProblem[] {
    const terms = filter.text
        .split(",")
        .map((term) => term.trim().toLowerCase())
        .filter((term) => term !== "" && term !== "!");
    const wanted = terms.filter((term) => !term.startsWith("!"));
    const unwanted = terms
        .filter((term) => term.startsWith("!"))
        .map((term) => term.slice(1));

    return problems.filter((problem) => {
        if (!filter.levels.has(problem.level)) {
            return false;
        }
        const text = [
            problem.message,
            problem.source,
            problem.code,
            problem.place,
            problem.file?.name,
        ]
            .filter((part) => part !== null && part !== undefined)
            .join("\n")
            .toLowerCase();
        return (
            wanted.every((term) => text.includes(term)) &&
            !unwanted.some((term) => text.includes(term))
        );
    });
}

/** Problems under the file they are in, in the order files first appear; those of no file first. */
export function groupByFile(
    problems: readonly ListedProblem[],
): { file: ProblemFile | null; problems: ListedProblem[] }[] {
    const loose: ListedProblem[] = [];
    const groups = new Map<
        string,
        { file: ProblemFile; problems: ListedProblem[] }
    >();
    for (const problem of problems) {
        if (problem.file === null) {
            loose.push(problem);
            continue;
        }
        const group = groups.get(problem.file.key);
        if (group) {
            group.problems.push(problem);
        } else {
            groups.set(problem.file.key, {
                file: problem.file,
                problems: [problem],
            });
        }
    }
    return [
        ...(loose.length > 0 ? [{ file: null, problems: loose }] : []),
        ...groups.values(),
    ];
}

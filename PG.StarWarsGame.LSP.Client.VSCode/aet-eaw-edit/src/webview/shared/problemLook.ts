// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// How one preview problem is drawn.
//
// A function rather than a ternary at the call site, because the ternary that was there collapsed
// three severities into two: `severity === 'error' ? 'error' : 'warning'` put the warning triangle
// on every `info`, and a reader asking "is this something I have to fix?" got the wrong answer from
// the only thing on the row that answers it. The server emits six errors, twelve warnings and two
// infos across the preview, so the demoted case was not a rare one.

import type { Severity } from "./Icon";

/** What the row shows for one severity: the mark `SeverityMark` draws and its colour band. */
export interface ProblemLook {
    /** Which of the three severities the row is drawn as. */
    tone: Severity;
}

const LOOKS: Record<string, ProblemLook> = {
    error: { tone: "error" },
    warning: { tone: "warning" },
    info: { tone: "info" },
};

/**
 * The tone for a problem's severity.
 *
 * `severity` crosses the wire as a plain string, so an unrecognised one is a question of which way
 * to be wrong. It is drawn as a WARNING: a finding the client does not understand is one the reader
 * should still look at, and showing it as info is how it gets skipped.
 */
export function problemLook(severity: string): ProblemLook {
    return LOOKS[severity.trim().toLowerCase()] ?? LOOKS.warning;
}

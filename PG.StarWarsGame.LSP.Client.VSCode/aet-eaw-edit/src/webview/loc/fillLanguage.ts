// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Which languages the "Fill in a language" dialog may offer as the source of the text.
//
// Both of its dropdowns used to list every language the file has, unfiltered - so the language you
// were filling *in* was also offered to copy *from*, and picking it left the Fill button disabled
// with a note telling you to pick two different ones. On a single-language file that was the only
// thing on offer: the dropdown listed that file's one language and nothing could ever be confirmed.

import * as l10n from "@vscode/l10n";

/** Where the text being filled in comes from. */
export type FillSource =
    /** Another language column of this same file. */
    | "language"
    /** What the game itself ships. */
    | "baseline"
    /** A sibling language file of this project, copied in wholesale. */
    | "file";

/**
 * The source actually in effect, given what this file can offer.
 *
 * Returns exactly one, which is the point: the dialog used to derive a boolean per source and read
 * "from another language" as `!fromGame`. That was true while there were two sources and quietly
 * wrong once there were three - two radios read as selected at once, and the language dropdown
 * rendered beside the file one under the same label. One value cannot be two things.
 *
 * A choice this file cannot satisfy falls back rather than leaving the dialog on a source that can
 * never produce anything - which is what left Fill permanently disabled.
 */
export function resolveFillSource(
    chosen: FillSource,
    offers: { canCopy: boolean; canSeed: boolean },
): FillSource {
    if (chosen === "file" && offers.canSeed) {
        return "file";
    }
    if (chosen === "language" && offers.canCopy) {
        return "language";
    }
    return "baseline";
}

/** Whether this file has two languages to copy between at all. */
export function canCopyBetweenLanguages(languages: readonly string[]): boolean {
    return copyFromOptions(languages, "").length > 1;
}

/** A source of the fill dialog, as its list shows it. */
export interface FillSourceChoice {
    source: FillSource;
    label: string;
    detail: string;
    /** Why it cannot be picked; null when it can. */
    reason: string | null;
}

/**
 * The sources the fill dialog lists: every one the editor has, in one order, each that cannot be
 * picked with the reason. A source the editor does not have is no choice at all and is left out.
 */
export function fillSourceChoices(offers: {
    /** Whether the file has two languages to copy between; null where the editor copies none. */
    copy: boolean | null;
    /** Whether the editor fills from the game. */
    baseline: boolean;
    /** Whether another file can be copied in; null where the editor copies none in. */
    seed: "ready" | "notEmpty" | "noSources" | null;
}): FillSourceChoice[] {
    const choices: FillSourceChoice[] = [];
    if (offers.copy !== null) {
        choices.push({
            source: "language",
            label: l10n.t("From another language"),
            detail: l10n.t("this file's own text"),
            reason: offers.copy
                ? null
                : l10n.t("From another language - The file has one language"),
        });
    }
    if (offers.baseline) {
        choices.push({
            source: "baseline",
            label: l10n.t("From the game"),
            detail: l10n.t("what Empire at War already ships"),
            reason: null,
        });
    }
    if (offers.seed !== null) {
        choices.push({
            source: "file",
            label: l10n.t("From another file"),
            detail: l10n.t("this project's own text, ready to translate"),
            reason:
                offers.seed === "notEmpty"
                    ? l10n.t("From another file - Only an empty file takes one")
                    : offers.seed === "noSources"
                      ? l10n.t(
                            "From another file - No other file of this language set",
                        )
                      : null,
        });
    }
    return choices;
}

/**
 * The languages that may be copied from, given the one being filled in.
 *
 * The target is excluded: copying a language into itself fills nothing, so offering it can only
 * produce a disabled button. Compared case-insensitively, because the language a file declares and
 * the one a dropdown holds have travelled through different layers - see LocValueDto on why these
 * arrive as pairs rather than as dictionary keys.
 */
export function copyFromOptions(
    languages: readonly string[],
    fillInto: string,
): string[] {
    const target = fillInto.toUpperCase();
    const seen = new Set<string>();

    return languages.filter((language) => {
        const upper = language.toUpperCase();
        if (upper === target || seen.has(upper)) {
            return false;
        }
        seen.add(upper);
        return true;
    });
}

/**
 * The source to select once the target changes.
 *
 * Keeps the current choice when it is still offerable, so changing what you are filling in does not
 * silently re-aim where the text comes from. Falls back to the first remaining language - which,
 * with two languages, is the only one left and therefore the only thing the user could have meant.
 */
export function nextCopyFrom(
    languages: readonly string[],
    fillInto: string,
    current: string,
): string {
    const options = copyFromOptions(languages, fillInto);
    return options.some((l) => l.toUpperCase() === current.toUpperCase())
        ? current
        : (options[0] ?? "");
}

/**
 * What the fill dialog says a fill would do. A fill that would do nothing says why: the language
 * has no empty cell, or the source has nothing for the empty ones - two different things that used
 * to share one message.
 */
export function fillNote(fill: {
    source: FillSource;
    /** The language filled in. */
    target: string;
    /** The language copied from, when the source is another language. */
    from: string;
    /** What the fill writes: cells, or lines where it adds them. */
    count: number;
    /** The cells of the target with nothing in them. */
    empty: number;
    /** Whether a fill from the game adds lines, as on an empty credits file, rather than filling cells. */
    addsLines: boolean;
}): string {
    if (fill.source === "file") {
        return l10n.t(
            "Adds {0} line(s) as {1}, in that file's order.",
            fill.count,
            fill.target,
        );
    }
    if (fill.addsLines && fill.source === "baseline") {
        return fill.count === 0
            ? l10n.t("The game has no {0} credits to add.", fill.target)
            : l10n.t(
                  "{0} line(s) would be added, in the order the game plays them. Unwanted lines can be edited or deleted afterwards.",
                  fill.count,
              );
    }
    if (fill.empty === 0) {
        return l10n.t("{0} has no empty cells.", fill.target);
    }
    if (fill.count === 0) {
        return fill.source === "baseline"
            ? l10n.t(
                  "The game has no {0} text for the {1} empty cell(s).",
                  fill.target,
                  fill.empty,
              )
            : l10n.t(
                  "{0} has no text for the {1} empty cell(s).",
                  fill.from,
                  fill.empty,
              );
    }
    return l10n.t(
        "Fills {0} empty cell(s). Existing {1} text is kept.",
        fill.count,
        fill.target,
    );
}

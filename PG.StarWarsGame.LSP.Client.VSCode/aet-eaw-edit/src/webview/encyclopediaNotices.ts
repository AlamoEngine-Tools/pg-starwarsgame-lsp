// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Everything the preview has to say about the card it is showing, as data.
//
// These used to be five coloured paragraphs scattered through the dock, each beside the control it
// happened to relate to. Collecting them here does two things: the dock's top level can report a
// single count and severity the way every other editor's does, and the wording becomes testable -
// which matters, because most of these describe a fault in the MOD's data and the whole value of
// saying so is naming the fix.

import * as l10n from "@vscode/l10n";
import { GetEncyclopediaEntryResult } from "../protocol/encyclopedia";
import { isSubstitutedFont } from "./encyclopediaFonts";
import { worstSeverity } from "./loc/validateState";
import { ValidationState } from "./loc/useLocPanel";
import { type MessageText, sentence } from "../shared/messageText";

export interface EncyclopediaNotice {
    /**
     * `warning` for something wrong with the data the author can fix; `info` for a limitation of
     * the preview itself.
     *
     * The split is deliberate and load-bearing. Font substitution applies to nearly every card and
     * is never the author's to fix, so raising it as a warning would leave the control permanently
     * yellow - and a tag that cries warning at healthy data is one people stop reading.
     */
    severity: "info" | "warning";
    message: MessageText;
}

/** The panel's heading. The warnings are counted only where they are not simply all of the notes. */
export function notesTitle(total: number, warnings: number): string {
    if (warnings === 0 || warnings === total) {
        return l10n.t("Notes ({0})", total);
    }
    return warnings === 1
        ? l10n.t("Notes ({0}, 1 warning)", total)
        : l10n.t("Notes ({0}, {1} warnings)", total, warnings);
}

/** Warnings first: the worst of it should read first, whatever order it was collected in. */
const RANK: Record<EncyclopediaNotice["severity"], number> = {
    warning: 0,
    info: 1,
};

/**
 * What the preview has to report about `entry`, given how the panel is currently set up.
 *
 * Takes the panel's own view state, because two of these depend on it: only the SELECTED faction
 * slot's missing artwork is worth mentioning (the card draws one frame), and the missing
 * multiplayer body is only news to someone who asked for the multiplayer body.
 */
export function encyclopediaNotices(
    entry: GetEncyclopediaEntryResult | null,
    view: { multiplayer: boolean; factionSlot: number },
): EncyclopediaNotice[] {
    // Nothing is drawn for an object with no entry, so there is nothing to report about it.
    if (entry === null || !entry.found) {
        return [];
    }

    const notices: EncyclopediaNotice[] = [];

    const icon = entry.icon;
    if (icon) {
        // The server only sends its placeholder when the object NAMED an icon and no layer had it,
        // so this is always a real dangling reference rather than an object that simply has no art.
        if (icon.source === "Fallback") {
            notices.push({
                severity: "warning",
                message: sentence(
                    l10n.t(
                        "No artwork anywhere for '{0}' - the card is showing the missing-icon placeholder.",
                        icon.name,
                    ),
                ),
            });
        } else if (icon.isMegaTextureStale) {
            notices.push({
                severity: "warning",
                message: sentence(
                    l10n.t(
                        "'{0}' was found as a source image but is not in the workspace mega texture. Rebuild the MTD, or the game will not show it.",
                        icon.name,
                    ),
                ),
            });
        }
    }

    // Once for the workspace, not once per project: this is a single missing setting, and the
    // reader wants the list in one sentence rather than the same sentence three times. It is said
    // whether or not THIS card's icon is missing, because it explains every icon on it - the
    // chrome, the portrait and the ability slots all come from the same empty catalog.
    const gaps = entry.projectsWithoutIcons ?? [];
    if (gaps.length > 0) {
        notices.push({
            severity: "warning",
            message: sentence(
                l10n.t(
                    'No icon sources configured for {0} - every icon falls back to the base game. Add an "icons" node naming the source folders to each project file, or build the mega texture.',
                    gaps.join(", "),
                ),
            ),
        });
    }

    const ships = entry.shipNames;
    if (ships && !ships.fileFound) {
        notices.push({
            severity: "warning",
            message: sentence(
                l10n.t(
                    "Ship name file not found: {0}. The card falls back to the class line.",
                    ships.sourcePath,
                ),
            ),
        });
    } else if (ships && ships.names.length === 0) {
        // A different fault with a different fix, so it gets its own sentence rather than being
        // folded into the one above: the path is right and the encoding is not.
        notices.push({
            severity: "warning",
            message: sentence(
                l10n.t(
                    "No names read from {0}. These files must be UTF-16 with a byte order mark, which is how the game ships them.",
                    ships.sourcePath,
                ),
            ),
        });
    } else if (ships) {
        // Nothing is wrong here - it explains why this card shows a name where every other object
        // shows a class, which is surprising the first time you meet it. Only said when a name is
        // actually drawn: with an empty pool the card falls back to the class line, and claiming
        // otherwise would be untrue.
        notices.push({
            severity: "info",
            message: sentence(
                l10n.t(
                    "This object draws an individual name instead of showing its class. The game picks one and remembers which are used; the preview just picks, and keeps its pick while this panel is open. Names come from {0}.",
                    ships.sourcePath,
                ),
            ),
        });
    }

    const frame = entry.chrome?.factionFrames?.[view.factionSlot];
    if (
        frame !== undefined &&
        (frame.image === null || frame.image === undefined)
    ) {
        notices.push({
            severity: "warning",
            message: sentence(
                l10n.t(
                    "No artwork in the mega texture for '{0}' - the card falls back to its measured border.",
                    frame.textureName,
                ),
            ),
        });
    }

    const fonts = substitutedFonts(entry);
    if (fonts.length > 0) {
        notices.push({
            severity: "info",
            message: sentence(
                l10n.t(
                    "Substituted fonts: {0}. The game's own are inside its executable under a commercial licence and cannot be redistributed. Glyph widths in the affected rows are approximate.",
                    fonts.join(", "),
                ),
            ),
        });
    }

    // A consequence of the substitution above, but worth its own sentence: the cost is formatted
    // "$ %d" and that dollar sign is the CREDITS COIN in EmpireAtWar-Bold. Substituting the font
    // turns a coin into a dollar sign - a wrong symbol rather than a wrong typeface - which reads
    // as a bug in the card unless it is named.
    //
    // Said only when the card actually falls back to the "$". When the coin was cut from the atlas
    // the symbol on screen is the right one, and a notice that fires on correct output is one
    // people learn to skip.
    if (
        entry.buildCost !== null &&
        entry.buildCost !== undefined &&
        entry.buildCost > 0 &&
        !entry.chrome?.credit &&
        isSubstitutedFont(entry.layout.costText.fontName)
    ) {
        notices.push({
            severity: "info",
            message: sentence(
                l10n.t(
                    'The cost reads "$" because the game writes a literal dollar sign there and draws it with a font whose dollar glyph is the credits symbol. In game it is a coin.',
                ),
            ),
        });
    }

    if (view.multiplayer && !entry.usedMultiplayerBody) {
        notices.push({
            severity: "info",
            message: sentence(
                l10n.t(
                    "No MP_Encyclopedia_Text on this object - showing the single-player body.",
                ),
            ),
        });
    }

    return notices.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
}

/**
 * The level the dock's tag shows.
 *
 * Delegates to the rule the story graph and the localisation grids already use, so the same
 * situation is coloured the same way in all three - the point of the tag is that it means one thing
 * across the extension.
 */
export function noticeSeverity(
    notices: readonly EncyclopediaNotice[],
): ValidationState {
    return worstSeverity(notices);
}

/**
 * Which game fonts this card asks for that the preview cannot draw with, in row order and without
 * repeats.
 *
 * Read off the layout rather than hardcoded: a mod that re-fonts the affected rows to something
 * installed should say nothing at all.
 */
function substitutedFonts(entry: GetEncyclopediaEntryResult): string[] {
    const { header, body, rightText, centerText, costText } = entry.layout;
    return [
        ...new Set(
            [header, body, rightText, centerText, costText]
                .map((s) => s.fontName)
                .filter(isSubstitutedFont),
        ),
    ];
}

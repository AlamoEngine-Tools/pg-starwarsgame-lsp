// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import * as l10n from "@vscode/l10n";

/**
 * The localisation formats, by the id the server reads: the one list behind every place a format is
 * chosen - the commands, the Localisation page's Convert dialog and Set Localisation Project Format.
 */

/** Every format a `.pgproj` may declare. */
export const LOC_FORMATS = ["DAT", "CSV", "XML", "NLS"] as const;
export type LocFormat = (typeof LOC_FORMATS)[number];

/** The text formats a file can be rewritten as. DAT is not one - it is what Export produces. */
export const CONVERTIBLE_FORMATS = ["CSV", "XML", "NLS"] as const;
export type ConvertibleFormat = (typeof CONVERTIBLE_FORMATS)[number];

/** A format as a choice shows it. The label is the format's own name, which no catalogue translates. */
export interface FormatItem<F extends LocFormat = LocFormat> {
    /** Sent to the server as-is. */
    id: F;
    label: string;
    description: string;
}

/** Asked for when shown: the host sets the catalogue on activation, after this module has loaded. */
export function formatDescription(format: LocFormat): string {
    switch (format) {
        case "DAT":
            return l10n.t("The game's binary files (.dat), one per language");
        case "CSV":
            return l10n.t("Comma-separated values (.csv)");
        case "XML":
            return l10n.t("eaw-translation v1 XML (.xml)");
        case "NLS":
            return l10n.t(
                "Java-style properties (.properties), one per language",
            );
    }
}

/** The formats as choices, `first` ahead of the others when it names one of them. */
export function formatItems<F extends LocFormat>(
    formats: readonly F[],
    first: string | null = null,
): FormatItem<F>[] {
    const items = formats.map((id) => ({
        id,
        label: id,
        description: formatDescription(id),
    }));
    const at = items.findIndex((item) => item.id === first);
    return at > 0
        ? [items[at], ...items.slice(0, at), ...items.slice(at + 1)]
        : items;
}

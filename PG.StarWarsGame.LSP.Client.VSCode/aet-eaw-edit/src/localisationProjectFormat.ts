// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import * as l10n from "@vscode/l10n";
import type { SetLocalisationProjectFormatResult } from "./protocol/localisation";
import { type MessageText, sentence } from "./shared/messageText";

/**
 * The choices and the outcome wording for "Set Localisation Project Format" (#121), kept free of the
 * VS Code API so the command, the Mod Browser's button that runs it, and the tests all read one thing.
 */

export interface FormatChoice {
    /** Sent to the server as-is. */
    format: string;
    label: string;
    description: string;
    /** Whether the project already declares this format. */
    current: boolean;
}

export interface FormatOutcome {
    kind: "info" | "warning" | "error";
    text: MessageText;
}

/**
 * Every format a `.pgproj` may declare. DAT is here although the conversion command leaves it out:
 * converting writes files, this only changes which ones the project loads, and switching to the DAT
 * files a project already has is what #121 asked for.
 */
const FORMATS = ["DAT", "CSV", "XML", "NLS"] as const;

/** Asked for when shown: the host sets the catalogue on activation, after this module has loaded. */
function formatDescription(format: (typeof FORMATS)[number]): string {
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

export function formatChoices(current: string | null): FormatChoice[] {
    const declared = current?.toUpperCase() ?? null;
    return FORMATS.map((format) => {
        const description = formatDescription(format);
        return {
            format,
            label: format,
            description:
                format === declared
                    ? l10n.t("Current - {0}", description)
                    : description,
            current: format === declared,
        };
    });
}

export function formatOutcome(
    result: SetLocalisationProjectFormatResult,
): FormatOutcome {
    if (result.error) {
        return {
            kind: "error",
            text: sentence(l10n.t("EaWEdit: {0}", result.error)),
        };
    }

    const format = result.format ?? "";
    if (!result.changed) {
        return {
            kind: "info",
            text: sentence(
                l10n.t("EaWEdit: The project already loads {0}.", format),
            ),
        };
    }

    // Null for a project that declared no format before.
    const previous = result.previousFormat?.toUpperCase();
    if (result.filesInFormat === 0) {
        return {
            kind: "warning",
            text: sentence(
                previous
                    ? l10n.t(
                          "EaWEdit: The project now loads {0} instead of {1}, but its localisation directory has no {0} files. No files were converted.",
                          format,
                          previous,
                      )
                    : l10n.t(
                          "EaWEdit: The project now loads {0}, but its localisation directory has no {0} files. No files were converted.",
                          format,
                      ),
            ),
        };
    }

    return {
        kind: "info",
        text: sentence(
            previous
                ? l10n.t(
                      "EaWEdit: The project now loads {0} instead of {1}. Files: {2}. No files were converted.",
                      format,
                      previous,
                      result.filesInFormat,
                  )
                : l10n.t(
                      "EaWEdit: The project now loads {0}. Files: {1}. No files were converted.",
                      format,
                      result.filesInFormat,
                  ),
        ),
    };
}

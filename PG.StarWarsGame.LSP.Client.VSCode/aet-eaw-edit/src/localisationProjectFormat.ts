// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

/**
 * The choices and the outcome wording for "Set Localisation Project Format" (#121), kept free of the
 * VS Code API so the command, the Mod Browser's button that runs it, and the tests all read one thing.
 */

import * as l10n from "@vscode/l10n";
import type { SetLocalisationProjectFormatResult } from "./protocol/localisation";
import {
    type FormatItem,
    formatItems,
    LOC_FORMATS,
} from "./shared/localisationFormats";
import { type MessageText, sentence } from "./shared/messageText";

export interface FormatChoice extends FormatItem {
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
export function formatChoices(current: string | null): FormatChoice[] {
    const declared = current?.toUpperCase() ?? null;
    return formatItems(LOC_FORMATS).map((item) => ({
        ...item,
        description:
            item.id === declared
                ? l10n.t("Current - {0}", item.description)
                : item.description,
        current: item.id === declared,
    }));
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

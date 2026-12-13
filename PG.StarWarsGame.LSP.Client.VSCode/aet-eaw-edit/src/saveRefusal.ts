// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What an editor says when the server refused its staged changes. The change is counted from 1, as the
// editors count them, and a batch refused as a whole names none.

import * as l10n from "@vscode/l10n";

import { type MessageText, sentence } from "./shared/messageText";

/** The notification for a refused save of an open editor. */
export function refusedSave(
    message: string | undefined,
    failedIndex: number | undefined,
): MessageText {
    const why = message ?? l10n.t("unknown error");
    return sentence(
        failedIndex === undefined
            ? l10n.t("EaWEdit: Could not save - {0}", why)
            : l10n.t(
                  "EaWEdit: Could not save change {0} - {1}",
                  failedIndex + 1,
                  why,
              ),
    );
}

/** The same for a story graph whose tab is already closed. */
export function refusedClosingSave(
    message: string | undefined,
    failedIndex: number | undefined,
): MessageText {
    const why = message ?? l10n.t("unknown error");
    return sentence(
        failedIndex === undefined
            ? l10n.t(
                  "EaWEdit: Could not save the closed story graph - {0}",
                  why,
              )
            : l10n.t(
                  "EaWEdit: Could not save change {0} of the closed story graph - {1}",
                  failedIndex + 1,
                  why,
              ),
    );
}

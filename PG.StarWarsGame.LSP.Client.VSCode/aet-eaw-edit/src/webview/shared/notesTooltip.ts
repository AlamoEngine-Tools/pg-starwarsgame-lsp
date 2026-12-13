// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import * as l10n from "@vscode/l10n";

/**
 * The tooltip of the mark that opens and closes a preview's notes.
 *
 * One catalogue text per number and state: a word joined into a sentence cannot be translated.
 */
export function notesTooltip(total: number, open: boolean): string {
    if (open) {
        return total === 1
            ? l10n.t("Hide 1 note")
            : l10n.t("Hide {0} notes", total);
    }
    return total === 1
        ? l10n.t("Read 1 note")
        : l10n.t("Read {0} notes", total);
}

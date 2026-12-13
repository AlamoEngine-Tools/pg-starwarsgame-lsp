// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import * as l10n from "@vscode/l10n";

/**
 * Runs `read` with `contents` as the catalogue, and clears the catalogue again.
 *
 * A text a test translates comes back translated only when the code asks the catalogue for it as one
 * whole; a piece written in the code stays English and shows up in the result.
 */
export function translated<T>(
    contents: Record<string, string>,
    read: () => T,
): T {
    l10n.config({ contents });
    try {
        return read();
    } finally {
        l10n.config({ contents: {} });
    }
}

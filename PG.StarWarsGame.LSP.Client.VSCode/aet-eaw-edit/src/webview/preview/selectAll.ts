// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Select All in the model tree: what the editor's command acts on when the preview hears it.

import { keyBelongsToField } from "../shared/dataTableModel";

/** What Select All acts on: the field that has the keys, the tree's rows, or nothing. */
export type SelectAllTarget = "field" | "rows" | "nothing";

/**
 * Where the command goes. It is bound on the preview's tab, so it runs wherever the keys are in the
 * page: a field that is being typed into keeps it for its own text, as a field does in every
 * editor, and a lens that lists no tree has no rows to select.
 */
export function selectAllTarget(
    focused: { tagName?: string; isContentEditable?: boolean } | null,
    treeListed: boolean,
): SelectAllTarget {
    if (keyBelongsToField(focused)) {
        return "field";
    }

    return treeListed ? "rows" : "nothing";
}

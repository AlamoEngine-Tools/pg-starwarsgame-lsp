// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Select All in the model tree, as the preview hears it from its host. The command is the editor's,
// with its default key in the manifest: this page reads no key for it.

import type { Dispatch, SetStateAction } from "react";

import type { ModelPreviewToWebview } from "../../protocol/panels/modelPreview";
import { useHostMessages } from "../shared/vscodeApi";
import { selectionOfAll, type TreeRow } from "./previewTree";
import { selectAllTarget } from "./selectAll";

export interface SelectAllInputs {
    /** Whether the lens in front lists the model tree. */
    treeListed: boolean;
    /** The rows the tree draws: what a filter and the folds leave. */
    rows: readonly TreeRow[];
    anchor: string | null;
    setSelected: Dispatch<SetStateAction<ReadonlySet<string>>>;
    setAnchor: Dispatch<SetStateAction<string | null>>;
}

export function useSelectAll({
    treeListed,
    rows,
    anchor,
    setSelected,
    setAnchor,
}: SelectAllInputs): void {
    useHostMessages<ModelPreviewToWebview>((message) => {
        if (message.type !== "selectAll") {
            return;
        }

        if (selectAllTarget(document.activeElement, treeListed) !== "rows") {
            return;
        }

        const all = selectionOfAll(rows, anchor);

        setSelected(all.selected);
        setAnchor(all.anchor);
    });
}

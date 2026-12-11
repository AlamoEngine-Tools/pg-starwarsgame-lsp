// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import { type EditorCore } from "./core";

/**
 * The name of every event on the graph: the model's, which holds the events a large campaign does
 * not mount, and the mounted ones, which hold an event just staged that the model has not taken in.
 */
export function eventLabels(core: EditorCore): string[] {
    const labels = new Set<string>();
    for (const node of core.graphModel.values()) {
        if (node.dto.kind === "Event") {
            labels.add(node.dto.label);
        }
    }
    for (const node of core.editor.getNodes()) {
        if (node.dto.kind === "Event") {
            labels.add(node.dto.label);
        }
    }
    return [...labels];
}

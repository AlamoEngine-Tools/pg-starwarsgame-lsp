// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The simulator's speed, auto-resume and lenses as the story graph kept them before 0.6.0: in the
// webview's own storage, where no document versions them. Read once, handed to the host with the
// first message, and removed when the host says the user's document holds them (#505).
//
// The one place under `src` that touches a webview's storage: `scripts/webview-storage.test.js`
// fails any other.

import type { LegacySimulation } from "../../shared/simulationView";

const KEYS = {
    pace: "storyGraph.simPace",
    autoResume: "storyGraph.simAutoResume",
    lenses: "storyGraph.simLenses",
} as const;

type Store = Pick<Storage, "getItem" | "removeItem">;

/** The old values, or undefined when none is left, or the storage cannot be read. */
export function readLegacySimulation(
    store: () => Store = () => localStorage,
): LegacySimulation | undefined {
    try {
        const from = store();
        const old = {
            pace: from.getItem(KEYS.pace),
            autoResume: from.getItem(KEYS.autoResume),
            lenses: from.getItem(KEYS.lenses),
        };
        return Object.values(old).some((value) => value !== null)
            ? old
            : undefined;
    } catch {
        return undefined;
    }
}

/** Removes the old values, once the document holds them. */
export function retireLegacySimulation(
    store: () => Store = () => localStorage,
): void {
    try {
        const from = store();
        for (const key of Object.values(KEYS)) {
            from.removeItem(key);
        }
    } catch {
        // No storage, so nothing is left in it.
    }
}

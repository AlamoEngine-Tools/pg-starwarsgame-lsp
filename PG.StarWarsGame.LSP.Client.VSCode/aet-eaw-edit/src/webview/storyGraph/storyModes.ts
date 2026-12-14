// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The three modes of the story graph, and which of them can be entered now.

import * as l10n from "@vscode/l10n";

import { type RotaryMode } from "../shared/RotaryModeSwitch";
import { type EditorMode } from "./editor/session";

/**
 * The modes on a "half-horizon" arc: they sit above the horizontal line through the lower half of the
 * dial's centre. A mode that cannot be entered keeps its place, disabled, and says why.
 */
export function storyModes(now: {
    /** The simulator's setting is on. */
    simulator: boolean;
    /** Why the graph on screen cannot be edited, or null when it can. */
    editBlockedBy: string | null;
}): RotaryMode<EditorMode>[] {
    return [
        { id: "view", icon: "viewMode", label: l10n.t("View"), angle: 210 },
        {
            id: "edit",
            icon: "editMode",
            label: l10n.t("Edit"),
            angle: 270,
            // A graph whose every thread belongs to a referenced project: refused here rather than
            // after the drop.
            ...(now.editBlockedBy === null
                ? {}
                : { disabled: true, disabledReason: now.editBlockedBy }),
        },
        {
            id: "simulate",
            icon: "simulationMode",
            label: l10n.t("Simulation"),
            angle: 330,
            ...(now.simulator
                ? {}
                : {
                      disabled: true,
                      disabledReason: l10n.t(
                          "Simulation - off in the experimental settings",
                      ),
                  }),
        },
    ];
}

/** Whether the dial offers this mode now. */
export function canEnter(
    modes: readonly RotaryMode<EditorMode>[],
    id: EditorMode,
): boolean {
    return modes.some((mode) => mode.id === id && mode.disabled !== true);
}

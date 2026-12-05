// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Takes one filter pill back to its resting value, on the pill's own end behind the mark of its list.
//
// The plate's reset clears the whole search; this clears the one filter. It stays on a pill nothing is
// set on, disabled with the reason. The press area of the list lies over the whole pill, so this is
// drawn above it.

import * as l10n from "@vscode/l10n";

import { IconButton } from "./Button";

export interface PillClearProps {
    /** What it clears. */
    label: string;

    /** Whether the pill is away from its resting value. */
    set: boolean;

    /** Why it does nothing at the resting value; by default, that nothing is set. */
    restingReason?: string;

    /** Why the whole pill cannot be used, while it cannot. */
    pillDisabledReason?: string;

    onClear: () => void;
}

export function PillClear({
    label,
    set,
    restingReason,
    pillDisabledReason,
    onClear,
}: PillClearProps): React.JSX.Element {
    return (
        <IconButton
            icon="close"
            size={12}
            className="pill-clear"
            title={label}
            disabled={!set || pillDisabledReason !== undefined}
            disabledReason={
                pillDisabledReason ??
                restingReason ??
                l10n.t("{0} - nothing is set", label)
            }
            onClick={(event) => {
                // The button is disabled by what it does, so the focus goes to the pill's list.
                event.currentTarget
                    .closest(".pill-select")
                    ?.querySelector<HTMLElement>(".pill-list")
                    ?.focus();
                onClear();
            }}
        />
    );
}

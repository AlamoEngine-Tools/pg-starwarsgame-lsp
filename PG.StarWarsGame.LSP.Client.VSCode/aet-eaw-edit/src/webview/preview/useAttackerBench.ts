// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The weapon the reader builds in the attacker panel, the ones they have saved, and the fill from a
// projectile that both the panel's own pick and a projectile fetched on demand go through.

import {
    type Dispatch,
    type SetStateAction,
    useCallback,
    useState,
} from "react";
import { type PreviewProjectile } from "../../protocol/modelPreview";
import { attackerFromProjectile } from "./attacker";
import {
    type Attacker,
    type AttackerPreset,
    DEFAULT_ATTACKER,
} from "../../shared/projectSettings";

/** The subject's record of the projectile picked, which a fill writes. */
export interface AttackerBenchInputs {
    setAttackerProjectile: Dispatch<SetStateAction<string | null>>;
    setProjectileNote: Dispatch<SetStateAction<string | null>>;
}

export type AttackerBench = ReturnType<typeof useAttackerBench>;

export function useAttackerBench({
    setAttackerProjectile,
    setProjectileNote,
}: AttackerBenchInputs) {
    /**
     * The weapon the reader has built, and the ones they have saved.
     *
     * Tier 1 - it describes their testing habits, not this model - so both are restored from the
     * stored room and written back by the one effect that owns Tier 1.
     */
    const [attacker, setAttacker] = useState<Attacker>(DEFAULT_ATTACKER);
    const [attackerPresets, setAttackerPresets] = useState<AttackerPreset[]>(
        [],
    );
    const [presetName, setPresetName] = useState("");

    /**
     * Fills the weapon from a projectile, whether the scene carried it or it was fetched on demand,
     * so both fill the panel identically.
     *
     * A COPY: the reader's edits afterwards stick. Except the blast area, which has no field to edit
     * and is read off the bolt when the shot resolves - so the bolt's id is kept with the subject.
     */
    const fillAttackerFrom = useCallback(
        (bolt: PreviewProjectile): void => {
            setAttacker((current) => attackerFromProjectile(bolt, current));
            setAttackerProjectile(bolt.id);
            setProjectileNote(null);
        },
        [setAttackerProjectile, setProjectileNote],
    );

    return {
        attacker,
        setAttacker,
        attackerPresets,
        setAttackerPresets,
        presetName,
        setPresetName,
        fillAttackerFrom,
    };
}

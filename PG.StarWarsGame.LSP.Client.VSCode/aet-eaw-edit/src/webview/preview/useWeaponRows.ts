// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The combat lens's weapons as the Hardpoints and Unit weapons sections and the viewport draw them:
// in the state the clip on the playhead shows the unit in, with the hardpoints destroyed, the turrets
// that can be swung and dragged, and one card per hardpoint.

import { type Dispatch, type SetStateAction, useEffect, useMemo } from "react";
import { type PreviewScene } from "../../protocol/modelPreview";
import { hardpointCards, unitWeapons } from "./hardpointCards";
import { allWeaponIds, visibleArcs, weaponRows } from "./weaponRows";
import { turretSweeps } from "./deathClone";
import { everyTurretHandle } from "./turretHandles";
import { clipNamingModel, readClip } from "./animationNames";
import { isDeployedClip, weaponsInState } from "./deployedState";

/** What useWeaponRows reads from the rest of the preview. */
export interface WeaponRowInputs {
    scene: PreviewScene | null;
    animation: string | null;
    playhead: { time: number; duration: number; running: boolean };
    /** The hardpoints destroyed, in the order they died. */
    destroyed: ReadonlySet<string>;
    /** The stage pill that draws the fire arcs at all. */
    fireArcs: boolean;
    hiddenWeapons: ReadonlySet<string>;
    setHiddenWeapons: Dispatch<SetStateAction<ReadonlySet<string>>>;
}

export type WeaponRows = ReturnType<typeof useWeaponRows>;

export function useWeaponRows({
    scene,
    animation,
    playhead,
    destroyed,
    fireArcs,
    hiddenWeapons,
    setHiddenWeapons,
}: WeaponRowInputs) {
    /**
     * Whether the clip on the playhead shows the unit DEPLOYED (P5).
     *
     * The preview keeps no deployed state of its own - the clip is the model being shown in that state.
     * A `deployed_*` clip counts throughout, the deploy clip once it is held at its end, and nothing else.
     * Recomputed as the playhead moves, but it is a boolean, so what hangs off it changes only at the
     * moment the state does.
     */
    const deployed = useMemo(
        () =>
            animation !== null &&
            isDeployedClip(
                readClip(clipNamingModel(scene), animation),
                playhead.duration > 0 &&
                    playhead.time >= playhead.duration - 1e-4,
            ),
        [scene, animation, playhead.time, playhead.duration],
    );

    /**
     * The scene's weapons as the engine reads them in that state: a deploying walker's arc and turret
     * limits swap to the deployed pair, which is unrestricted unless written. Everything below - the
     * rows, the cones, the handles, the cards - reads this rather than `scene.weapons`, so none of them
     * needs to know deployment exists.
     */
    const stateWeapons = useMemo(
        () => weaponsInState(scene?.weapons ?? [], deployed),
        [scene?.weapons, deployed],
    );

    /**
     * The weapon weapons, as both the dock and the viewport see them.
     *
     * One derivation feeding both. Building the dock's rows and the viewport's cones separately is
     * what let a hardpoint's arc keep hanging in the air after the hardpoint it belongs to had been
     * blown off - two readings of the same damage state, and only one of them updated.
     */
    const weapons = useMemo(
        () =>
            weaponRows(
                { weapons: stateWeapons, hardpoints: scene?.hardpoints ?? [] },
                destroyed,
            ),
        [stateWeapons, scene?.hardpoints, destroyed],
    );

    /**
     * Every turret that can actually be swung, from BOTH places one can be declared.
     *
     * The AT-AA's is on its unit WEAPON and it has no hardpoints at all, so reading hardpoints alone
     * found nothing to sweep on the very unit this exists for.
     */
    const sweepable = useMemo(
        () =>
            turretSweeps(
                (scene?.hardpoints ?? []).map((h) => ({
                    id: h.id,
                    partId: h.partId ?? "hull",
                    turret: h.turret,
                })),
                weapons.map((w) => ({
                    id: w.id,
                    partId: w.partId,
                    turret: w.turret,
                })),
            ),
        [scene, weapons],
    );

    /**
     * The turrets the reader can drag: every one that declares a traverse, in every lens. Pointing at
     * a turret draws its handles; see `TurretRig.setTurretHandles`.
     */
    // From the WEAPONS, in the arc toggle's own ids - not from `sweepable`, whose hardpoint turrets
    // are keyed by the bare hardpoint id and so never matched. See `handlesForShownArcs`.
    const draggableTurrets = useMemo(
        () => everyTurretHandle(weapons),
        [weapons],
    );

    /**
     * The turrets whose handles stay drawn whatever the pointer does: exactly those whose arcs are
     * shown. The arc state is persistent by design, at three levels - the stage pill, a toggle per
     * weapon row, a fire bone in the tree - so a reader working down the rows in the dock keeps the
     * manipulators on screen while the pointer is away from them.
     */
    const shownTurrets = useMemo(
        () =>
            new Set(
                visibleArcs(weapons, fireArcs, hiddenWeapons).map(
                    (arc) => arc.weaponId,
                ),
            ),
        [weapons, fireArcs, hiddenWeapons],
    );

    /* One card per hardpoint, each carrying the weapon on it, and whatever weapons are left over. */
    const cards = useMemo(
        () =>
            hardpointCards(
                { weapons: stateWeapons, hardpoints: scene?.hardpoints ?? [] },
                destroyed,
            ),
        [stateWeapons, scene?.hardpoints, destroyed],
    );

    const looseWeapons = useMemo(() => unitWeapons(weapons), [weapons]);

    /**
     * Every weapon starts OFF, and the stage pill switches the lot together.
     *
     * The user's rule. The measured reason: the Nebulon B's four hardpoints each declare 175 by 160
     * degrees, so drawing them at once fills the viewport however right the geometry is.
     *
     * Keyed on the SUBJECT, not on the weapon rows: those are rebuilt whenever `destroyed` changes
     * too, so keying on them meant shooting a hardpoint silently switched every arc off.
     */
    useEffect(() => {
        setHiddenWeapons(allWeaponIds(weapons));
        // eslint-disable-next-line react-hooks/exhaustive-deps -- Keyed on the subject alone, see above.
    }, [scene]);

    return {
        weapons,
        sweepable,
        draggableTurrets,
        shownTurrets,
        cards,
        looseWeapons,
    };
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What the combat lens's target has left: its shield, energy and hull pools and each hardpoint's
// health, corrected against each other the way a service tick does, the smoke a damaged hull gives
// off and the damage stage the hull drives. The lens fires and repairs against it.

import {
    type Dispatch,
    type SetStateAction,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import { type PreviewScene } from "../../protocol/modelPreview";
import { stageForHull } from "./levels";
import { DamageSmoke } from "./damageSmoke";
import { type PreviewMode } from "./previewMode";
import { fullPools, type Pools, poolsFor } from "./attacker";
import {
    hardpointPool,
    hullAfterHardpointDeath,
    hullPool,
    shieldGeneratorsDown,
    unitTargetable,
} from "./unitPool";
import { DEFAULT_HULL_CONSTRAINT, leashed } from "./healthPools";
import { type ParticleEffects } from "./useParticleEffects";

/** What useTargetPools reads from the rest of the preview. */
export interface TargetPoolInputs {
    scene: PreviewScene | null;
    /** The hardpoints destroyed, in the order they died. */
    destroyed: ReadonlySet<string>;
    mode: PreviewMode;
    setAlt: Dispatch<SetStateAction<number>>;
    playEffect: ParticleEffects["playEffect"];
}

export type TargetPools = ReturnType<typeof useTargetPools>;

export function useTargetPools({
    scene,
    destroyed,
    mode,
    setAlt,
    playEffect,
}: TargetPoolInputs) {
    /**
     * What is left of the target, and of each hardpoint.
     *
     * Tier 2 at most: a fresh preview opens undamaged, because the opening rules beat persistence.
     * `null` means the scene has said nothing yet.
     */
    const [pools, setPools] = useState<Pools | null>(null);

    /**
     * Whether the energy pool is shown at all.
     *
     * Off until the host says otherwise. The mechanic works in the engine but the shipped game
     * disables it and offers no interface, so a modder turns it on deliberately - see the
     * `aet-eaw-edit.features.preview.energyPool` setting, which says as much.
     */
    const [energyPool, setEnergyPool] = useState(false);

    /**
     * Whether the shield has been shot off the ship rather than shot down.
     *
     * The user's rule: every hardpoint of type shield generator destroyed means no shield at all,
     * whatever the pool holds - the way the engines go out with theirs.
     */
    const shieldsDown = useMemo(
        () => shieldGeneratorsDown(scene?.hardpoints ?? [], destroyed),
        [scene, destroyed],
    );

    /** What the pool readout and the status bars both read. */
    const poolOptions = useMemo(
        () => ({ energy: energyPool, shieldsDown }),
        [energyPool, shieldsDown],
    );
    const [hardpointHealth, setHardpointHealth] = useState<
        Record<string, number | null>
    >({});

    /**
     * Everything the target has left, rebuilt whenever the scene changes.
     *
     * TIER 2 - it resets on open, because the opening rules beat persistence and a fresh preview
     * opens undamaged. Rebuilt from the scene rather than carried, so a subject that declares no
     * pools at all reads as zero rather than as the last ship's numbers.
     */
    useEffect(() => {
        setPools(fullPools(scene));

        setHardpointHealth(
            Object.fromEntries(
                (scene?.hardpoints ?? []).map((h) => [h.id, h.health ?? null]),
            ),
        );
    }, [scene]);

    /**
     * The pools, but only while they still describe the subject on stage.
     *
     * `setPools` runs from an effect and `scene` changes during a render, so there is always one
     * commit where the two disagree - and at MOUNT the effect leaves every pool at 0, which read
     * against the first real subject's declared health is a unit dead on arrival. That is what
     * "loading a unit without hardpoints immediately plays the death explosion" was. Everything
     * that READS a pool goes through here; the writers run from a click, by which time the two have
     * long since agreed.
     */
    const livePools = useMemo(() => poolsFor(scene, pools), [scene, pools]);

    /**
     * The two pools, corrected against each other exactly as a service tick would.
     *
     * They are SEPARATE - the hull is the unit's own Tactical_Health, the hardpoints are their own
     * sum - and neither may run more than Hull_Vs_Hard_Points_Health_Constraint ahead of the other.
     * The panel used to draw the hardpoint sum as the hull, so the pool that actually kills the unit
     * was never on screen and the leash was not modelled at all.
     *
     * The death watch reads it too - a unit with no hardpoints dies when the hull empties, and there
     * is nothing else that could tell it so.
     */
    const healthNow = useMemo(() => {
        // `livePools.hull` is the LIVE number the attacker panel depletes. Without it the bar drew
        // Tactical_Health forever and a reader could shoot a unit all day against a full bar.
        const rawHardpoints = hardpointPool(
            scene?.hardpoints ?? [],
            hardpointHealth,
            destroyed,
        );

        // The all-destroyed branch has its say FIRST: losing the last destroyable hardpoint sets the
        // hull to zero by flat assignment, and everything downstream - the bar, the damage stage,
        // the death watch - reads the hull.
        const rawHull = hullAfterHardpointDeath(
            hullPool(scene?.defence, livePools?.hull),
            scene?.hardpoints ?? [],
            destroyed,
            scene?.defence?.diesWithHardpoints ?? true,
        );

        return leashed(
            rawHull,
            rawHardpoints,
            scene?.defence?.hullVsHardpointsConstraint ??
                DEFAULT_HULL_CONSTRAINT,
            scene?.defence?.diesWithHardpoints ?? true,
        );
    }, [scene, hardpointHealth, destroyed, livePools?.hull]);

    const hull = healthNow.hull;
    const hardpointHealthPool = healthNow.hardpoints;

    /**
     * The type's damage smoke, added the way the game adds it - see `damageSmoke.ts`.
     *
     * Read off the hull pool the shots deplete, before the leash: the game adds the smoke on the
     * direct-damage path only, and a correction between the pools is not a hit. One follower per
     * scene, so a new subject starts from its own full hull.
     */
    const smokeRef = useRef<{
        scene: PreviewScene;
        smoke: DamageSmoke;
    } | null>(null);

    useEffect(() => {
        if (scene === null) {
            return;
        }

        if (smokeRef.current?.scene !== scene) {
            smokeRef.current = {
                scene,
                smoke: new DamageSmoke(scene.damagedSmokeAsset),
            };
        }

        const pool = hullPool(scene.defence, livePools?.hull);
        const id = smokeRef.current.smoke.observe(pool.current, pool.max);

        if (id !== null) {
            // On the hull's ROOT bone, which the game names by position rather than by name.
            playEffect(
                id,
                scene.damagedSmokeAsset ?? "",
                "hull",
                undefined,
                false,
                undefined,
                0,
            );
        }
    }, [scene, livePools?.hull, playEffect]);

    /**
     * Forgets every smoke a hit added, and names them so they can be taken off.
     *
     * Measured in the game: the dying object is destroyed, and whatever stands in its place is a NEW
     * object made from its type - so every damage smoke a hit added goes with it, and a revive starts
     * clean.
     */
    const dropSmoke = useCallback(
        (): string[] => smokeRef.current?.smoke.drop() ?? [],
        [],
    );

    /**
     * Whether the HULL is choosing the damage stage rather than the reader.
     *
     * Only when there is a table to choose with: an object that declares none keeps the manual
     * slider in Gameplay too, which is better than a dead control that explains nothing.
     */
    const altDrivenByHull =
        mode === "gameplay" && (scene?.damageTable ?? []).length > 0;

    /** How much of the hull is left, 0 to 1; whole for a unit that declares none. */
    const hullShare = hull.max > 0 ? hull.current / hull.max : 1;

    /**
     * Drives the damage STAGE from the hull, which is what the damage table is for.
     *
     * `Land_Damage_Thresholds` was read by nothing at all before this: the table was parsed for
     * which stages EXIST and its thresholds thrown away, and the ALT slider was hidden in Gameplay
     * on the stated grounds that "the damage state follows from which hardpoints have been
     * destroyed". Nothing made it follow. The stages were simply unreachable there.
     *
     * Gameplay only. In Model mode the slider IS the control, and a hull that has not been shot at
     * would drag it back to zero the moment the reader moved it.
     */
    useEffect(() => {
        if (mode !== "gameplay") {
            return;
        }

        const table = scene?.damageTable ?? [];
        if (table.length === 0) {
            return;
        }

        setAlt(stageForHull(table, hullShare));
    }, [mode, scene, hullShare, setAlt]);

    /**
     * Whether the ship itself is a legal target.
     *
     * False as soon as it has a destructible hardpoint: the engine offers the hardpoints and nothing else,
     * so "The ship" would be aiming at something no weapon can reach. Disabled rather than removed
     * - the reader needs to see that the choice exists and why it is not available.
     */
    const shipTargetable = useMemo(
        () => unitTargetable(scene?.hardpoints ?? []),
        [scene],
    );

    /**
     * The target's defence as it stands NOW.
     *
     * A ship whose generators are gone is unshielded for every purpose a hit cares about: the
     * shield does not absorb, it does not stop a shield-only bolt, and a hitpoint bolt has nothing
     * to bypass. Applied here rather than at each of the four places that resolve a hit, so they
     * cannot come to disagree about it.
     */
    const liveDefence = useMemo(
        () =>
            scene?.defence === null || scene?.defence === undefined
                ? scene?.defence
                : shieldsDown
                  ? { ...scene.defence, isShielded: false }
                  : scene.defence,
        [scene, shieldsDown],
    );

    return {
        setPools,
        setEnergyPool,
        poolOptions,
        hardpointHealth,
        setHardpointHealth,
        livePools,
        hull,
        hardpointHealthPool,
        dropSmoke,
        altDrivenByHull,
        shipTargetable,
        liveDefence,
    };
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The combat lens: what the subject has left and what has been done to it. The attacker built to
// shoot it, its pools and hull, the hardpoints destroyed, the damage log, the death and the wreck, and
// the weapons and cards the Hardpoints and Unit weapons sections draw. One hook so those panels read
// one object rather than thirty loose names. It fires and repairs, writes the unit's state into the
// viewport, and joins the hooks that hold the rest: the damage log, the attacker bench, the target's
// pools, hardpoint destruction and the weapon rows.

import * as l10n from "@vscode/l10n";
import {
    useCallback,
    useEffect,
    useState,
    type Dispatch,
    type SetStateAction,
    type RefObject,
} from "react";
import {
    type PreviewBreakoffProp,
    type PreviewParticle,
    type PreviewScene,
} from "../../protocol/modelPreview";
import { type TreeItem } from "./previewTree";
import { type PreviewViewport } from "./viewport";
import { hardpointWrites, partHidden } from "./damage";
import { type PreviewMode } from "./previewMode";
import {
    attackerProjectile as attackerProjectileSpec,
    fireBlast,
    fullPools,
    resolveHit,
} from "./attacker";
import { blastCharge, shieldRevealed } from "./abilityRows";
import { SPECIAL_WEAPON } from "./blastStages";
import { cloakLookFor } from "./cloakFade";
import { effectState } from "./visibility";
import { type TurretAim } from "./turretHandles";
import {
    appendShot,
    blastShotLines,
    repairLine,
    type Shot,
    unitShotLines,
} from "./damageLog";
import { type BreakoffAnchor } from "./breakoff";
import { blastVictims, candidatesFrom } from "./blast";
import { type SubjectViewHandle } from "./subjectView";
import { useDamageLog } from "./useDamageLog";
import { useAttackerBench } from "./useAttackerBench";
import { useTargetPools } from "./useTargetPools";
import { useHardpointDestruction } from "./useHardpointDestruction";
import { useWeaponRows } from "./useWeaponRows";

/** What useCombatLens reads from the rest of the preview. */
export interface CombatLensInputs {
    abilityProxyIds: Map<string, string[]>;
    activeAbilities: ReadonlySet<string>;
    animation: string | null;
    breakoffsRef: RefObject<
        { id: string; prop: PreviewBreakoffProp; at: BreakoffAnchor }[]
    >;
    /** Written here at every render; made by the caller, whose effect callbacks read it first. */
    destroyedRef: RefObject<ReadonlySet<string>>;
    dropPassiveEffects: (partId: string) => void;
    /** Takes one gameplay effect away, burning or still on its way. */
    cancelEffect: (id: string) => void;
    effectDrawsNow: (particle: PreviewParticle) => boolean;
    fireArcs: boolean;
    mode: PreviewMode;
    playEffect: (
        id: string,
        name: string,
        partId: string | undefined,
        bone: string | undefined,
        once: boolean,
        at?: { x: number; y: number; z: number },
        boneIndex?: number,
    ) => void;
    playhead: { time: number; duration: number; running: boolean };
    scene: PreviewScene | null;
    sceneRef: RefObject<PreviewScene | null>;
    setAlt: Dispatch<SetStateAction<number>>;
    setTreeItems: Dispatch<SetStateAction<TreeItem[]>>;
    /** The subject on screen, which holds what was done to it and the projectile picked. */
    subject: SubjectViewHandle;
    viewportRef: RefObject<PreviewViewport | null>;
}

export type CombatLens = ReturnType<typeof useCombatLens>;

export function useCombatLens({
    abilityProxyIds,
    activeAbilities,
    animation,
    breakoffsRef,
    destroyedRef,
    dropPassiveEffects,
    cancelEffect,
    effectDrawsNow,
    fireArcs,
    mode,
    playEffect,
    playhead,
    scene,
    sceneRef,
    setAlt,
    setTreeItems,
    subject,
    viewportRef,
}: CombatLensInputs) {
    // What was done to this subject and the projectile picked for it belong to the subject, and
    // start over with a new one. See `subjectView`.
    const {
        destroyed,
        sweeping,
        projectileSearch,
        projectileNote,
        attackerProjectile,
        hiddenWeapons,
    } = subject.view;
    const {
        destroyed: setDestroyed,
        sweeping: setSweeping,
        projectileSearch: setProjectileSearch,
        projectileNote: setProjectileNote,
        attackerProjectile: setAttackerProjectile,
        hiddenWeapons: setHiddenWeapons,
    } = subject.set;

    destroyedRef.current = destroyed;

    const damage = useDamageLog(scene);
    const { setDamageLog, flashFired } = damage;
    const bench = useAttackerBench({
        setAttackerProjectile,
        setProjectileNote,
    });
    const { attacker } = bench;

    /**
     * What the unit is doing and what has been done to it, put on by hand: how fast it is going as
     * a share of its `Max_Speed`, whether it is ion stunned, and whether its engines are disabled
     * for a time. In the game a projectile does the last two; nothing moves or shoots a unit here
     * unless the reader does.
     *
     * TIER 2 - they reset on open: a fresh preview opens at full speed with nothing done to it.
     */
    const [speed, setSpeed] = useState(1);
    const [ionStunned, setIonStunned] = useState(false);
    const [enginesDisabled, setEnginesDisabled] = useState(false);

    /**
     * Which of them apply, by the behaviours the type lists - a model opened as a file lists none.
     * The space locomotor is what moves a ship and sets its engine effects by its speed; the ion
     * stun behaviour is what a stun is done to.
     */
    const movedByLocomotor = (scene?.behaviors ?? []).includes(
        "SIMPLE_SPACE_LOCOMOTOR",
    );
    const stunnable = (scene?.behaviors ?? []).includes("ION_STUN_EFFECT");

    const [fireTarget, setFireTarget] = useState("hull");

    /**
     * Where the reader has pointed each turret by hand, for the ROW to read out.
     *
     * A copy. The pose itself lives on the bone, in the viewport - see `onTurretAimed` - and this
     * is only what the dock prints beside the extents it is bounded by.
     */
    const [turretAims, setTurretAims] = useState<
        ReadonlyMap<string, TurretAim>
    >(new Map());

    // Before the death watch in `useHardpointDestruction`, whose hiding of every part has to come
    // after this effect shows the parts of the hardpoints still standing.
    useEffect(() => {
        const viewport = viewportRef.current;
        if (viewport === null || scene === null) {
            return;
        }

        // One change to the scene: every write below asks for the rows again, and the reading at the
        // end is the one refresh that answers them all. MEASURED on a mod's capital ship with every
        // hardpoint destroyed at one press - the row chain ran once per effect of the unit here, 2.0 of
        // the 5.9 seconds the press froze the preview for.
        viewport.batch(() => {
            for (const hardpoint of scene.hardpoints) {
                if (
                    hardpoint.partId !== null &&
                    hardpoint.partId !== undefined
                ) {
                    viewport.assembly.setPartHidden(
                        hardpoint.partId,
                        partHidden(
                            hardpoint.partId,
                            scene.hardpoints,
                            destroyed,
                        ),
                    );
                }
            }

            // What every hardpoint writes on creation - its decal and its Damage_Particles bone hidden -
            // and what each dead one wrote, in the order they died: a later death wins where two
            // hardpoints' bones overlap.
            viewport.rules.setHardpoints(
                hardpointWrites(scene.hardpoints, destroyed),
            );

            // The shield mesh is the one piece of GEOMETRY an ability reveals - DEFEND shows it, and
            // the mesh ships hidden, so nothing else would ever bring it up.
            viewport.rules.setShieldRevealed(shieldRevealed(activeAbilities));

            // The cloak's look: the whole model fading and tinting towards the cloak's colour. Which
            // parts it hides and shows is the unit's rules', on its timeline with the other abilities.
            viewport.setCloak(
                cloakLookFor(activeAbilities, scene),
                // HAS the ability: its block in the type's abilities list.
                (scene.stealth ?? null) !== null ||
                    (scene.forceCloak ?? null) !== null,
            );

            // The effect groups creation and the abilities switch - turbo's engines, power to weapons,
            // the missile shield and the rest. Writes of each effect's state switch in the unit's rules,
            // on one timeline with the hardpoint deaths - see `effectGroups.ts`.
            viewport.rules.setMissileShieldObject(
                (scene.passiveMissileShieldRadius ?? 0) > 0,
            );
            // What the game does to a unit by its behaviours: the ion stun effects hidden until it
            // is stunned, the engine effects hidden while its engines are offline.
            viewport.rules.setBehaviors(scene.behaviors ?? []);
            viewport.rules.setMaxSpeed(scene.maxSpeed ?? null);
            viewport.rules.setActiveAbilities(activeAbilities);
            viewport.rules.setSpecialWeapons(
                scene.hardpoints
                    .filter(
                        (hardpoint) =>
                            hardpoint.type?.trim().toUpperCase() ===
                            SPECIAL_WEAPON,
                    )
                    .map((hardpoint) => hardpoint.id),
            );
            viewport.rules.setBlast(
                (scene.abilities ?? [])
                    .filter((ability) => activeAbilities.has(ability.type))
                    .map(blastCharge)
                    .find((seconds) => seconds !== null) ?? null,
            );

            // Each effect's own flag, which the unit's rules above write over. Through the same call as
            // every other effect deliberately: a held proxy then rides the emission gate, so its burst
            // does not burn away unseen and come back exhausted the moment it is switched on.
            for (const particle of scene.particles ?? []) {
                viewport.particles.setParticleSystemVisible(
                    particle.id,
                    effectState(
                        particle.startsVisible,
                        effectDrawsNow(particle),
                    ),
                );
            }

            // Both the tree and the group switches read out of the systems that just changed, so this
            // is all it takes to bring the dock along. Destroying a hardpoint lights its smoke and every row
            // that names it says so.
            setTreeItems(viewport.rows.treeItems() ?? []);
        });
    }, [
        destroyed,
        scene,
        abilityProxyIds,
        activeAbilities,
        effectDrawsNow,
        setTreeItems,
        viewportRef,
    ]);

    // TIER 2, like the pools: a new subject is aimed at whole, at full speed, with nothing done to it.
    useEffect(() => {
        setFireTarget("hull");
        setSpeed(1);
        setIonStunned(false);
        setEnginesDisabled(false);
    }, [scene]);

    // The unit's speed and its engines disabled: read on every frame its effects are drawn, so
    // handing them over is all it takes.
    useEffect(() => {
        const viewport = viewportRef.current;
        if (viewport === null) {
            return;
        }

        viewport.rules.setSpeed(speed);
        viewport.rules.setEnginesDisabled(enginesDisabled && movedByLocomotor);
    }, [speed, enginesDisabled, movedByLocomotor, scene, viewportRef]);

    // A stun switches the ion effects, which is the rows' to draw: the dock follows.
    useEffect(() => {
        const viewport = viewportRef.current;
        if (viewport === null) {
            return;
        }

        viewport.rules.setIonStunned(ionStunned && stunnable);
        setTreeItems(viewport.rows.treeItems() ?? []);
    }, [ionStunned, stunnable, scene, setTreeItems, viewportRef]);

    const target = useTargetPools({
        scene,
        destroyed,
        mode,
        setAlt,
        playEffect,
    });
    const {
        setPools,
        hardpointHealth,
        setHardpointHealth,
        livePools,
        liveDefence,
    } = target;

    const destruction = useHardpointDestruction({
        scene,
        sceneRef,
        destroyed,
        setDestroyed,
        destroyedRef,
        viewportRef,
        breakoffsRef,
        playEffect,
        cancelEffect,
        dropPassiveEffects,
        setHardpointHealth,
        setDamageLog,
        hull: target.hull,
        dropSmoke: target.dropSmoke,
        damageType: attacker.damageType,
    });
    const { setHardpointDestroyed } = destruction;

    /**
     * Fires the configured weapon at whatever is selected.
     *
     * The arithmetic lives in `attacker.ts`; this only routes the answer. A hardpoint reaching zero is
     * handed to the destruction path that already exists, so a shot that kills a hardpoint hides its
     * model, shows its decal, plays its explosion once and drops its breakoff prop - none of which
     * is new here.
     */
    const fire = useCallback(() => {
        const defence = liveDefence;
        const current = livePools;

        if (defence === null || defence === undefined || current === null) {
            return;
        }

        flashFired();

        const shot: Shot = {
            // What the shot is CALLED in the log: the projectile where one was picked, otherwise the
            // damage type, which is the only name a hand-built weapon has.
            source:
                (scene?.projectiles ?? []).find(
                    (p) => p.id === attackerProjectile,
                )?.id ?? attacker.damageType,
            unit: scene?.subject ?? l10n.t("the unit"),
            shieldArmor: defence.shieldArmorType ?? null,
            // A hardpoint declares no armour of its own - measured, 0 of them do - so it is hull
            // geometry and takes the HULL's column. Saying so on every line is what makes the log
            // answer "why did that number come out like that".
            hullArmor: defence.armorType ?? null,
        };

        if (fireTarget === "hull") {
            const { pools: after, workings } = resolveHit(
                attacker,
                defence,
                current,
            );

            setPools(after);
            setDamageLog((lines) =>
                appendShot(
                    lines,
                    unitShotLines(shot, current, after, workings),
                ),
            );

            return;
        }

        // Who this shot reaches. ONE path, whether or not a projectile was picked: the picker fills
        // the attacker's blast fields and the FIELDS are what fires. It used to branch, and the
        // no-projectile branch hand-built a single hit with no blast - so a reader who typed a
        // blast radius by hand was simulating a bolt that did not go off.
        const positions = Object.fromEntries(
            (scene?.hardpoints ?? []).map((hardpoint) => [
                hardpoint.id,
                viewportRef.current?.queries.bonePosition(
                    hardpoint.partId ?? undefined,
                    hardpoint.attachBone ?? undefined,
                ) ?? null,
            ]),
        );

        const hits = blastVictims(
            attackerProjectileSpec(attacker),
            fireTarget,
            candidatesFrom(positions, fireTarget),
            destroyed,
        );

        const result = fireBlast(
            attacker,
            defence,
            current,
            hits,
            hardpointHealth,
        );

        setPools(result.pools);
        setHardpointHealth(result.hardpointHealth);
        setDamageLog((lines) =>
            appendShot(
                lines,
                blastShotLines(shot, current, result, hits, hardpointHealth),
            ),
        );

        for (const id of result.destroyed) {
            // Already logged above, with the real damage type and the number that actually landed.
            setHardpointDestroyed(id, true, false);
        }

        // The target is GONE, so stop aiming at it. Firing again at a hardpoint that is already off
        // logged a "did no damage" line and replayed its death blast - reported. The blast is fixed
        // at its root in `setHardpointDestroyed`; this is the other half, and the useful one: the
        // engine offers no such target either, so the panel should not keep it under the crosshair.
        if (result.destroyed.has(fireTarget)) {
            setFireTarget("hull");
        }
    }, [
        attacker,
        attackerProjectile,
        scene,
        liveDefence,
        livePools,
        hardpointHealth,
        fireTarget,
        destroyed,
        flashFired,
        setPools,
        setHardpointHealth,
        setDamageLog,
        setHardpointDestroyed,
        viewportRef,
    ]);

    /**
     * Puts the target back together without touching the weapon you built.
     *
     * @param log Whether the repair is written into the damage log. A scene reset repairs without a
     *     line: it clears the log, and a line arriving after that would be all that is left in it.
     */
    const repairTarget = useCallback(
        (log = true) => {
            // The hardpoints are back, so the wreckage they shed goes with them.
            viewportRef.current?.destruction.clearBreakoffs();
            breakoffsRef.current = [];

            // The wreck and the hidden ship are NOT this function's to put back. The death watch owns
            // that, because `Repair all` never comes through here at all - see `restoreFromDeath`.

            const full = fullPools(scene);

            setPools((current) => {
                // One line for the whole unit rather than one per hardpoint: the reader pressed one
                // button, and ten lines would bury the shots that came before it.
                const before = current?.hull ?? 0;

                queueMicrotask(() =>
                    setDamageLog((lines) =>
                        !log
                            ? lines
                            : appendShot(lines, [
                                  repairLine(
                                      scene?.subject ?? l10n.t("the unit"),
                                      Math.max(full.hull - before, 0),
                                      [
                                          l10n.t(
                                              "Hull {0} -> {1}",
                                              before,
                                              full.hull,
                                          ),
                                          l10n.t(
                                              "Hardpoints restored to their declared Health",
                                          ),
                                      ],
                                  ),
                              ]),
                    ),
                );

                return full;
            });

            setHardpointHealth(
                Object.fromEntries(
                    (scene?.hardpoints ?? []).map((h) => [
                        h.id,
                        h.health ?? null,
                    ]),
                ),
            );
        },
        [
            scene,
            breakoffsRef,
            setPools,
            setHardpointHealth,
            setDamageLog,
            viewportRef,
        ],
    );

    /**
     * Takes the hull to nothing at once: what the end of a self-destruct's countdown does to the
     * unit. The death that follows is the death watch's, as for any hull at zero; a unit with no
     * health of its own is left as it is.
     */
    const finishOff = useCallback((): void => {
        setPools((current) => ({ ...(current ?? fullPools(scene)), hull: 0 }));
    }, [scene, setPools]);

    const rows = useWeaponRows({
        scene,
        animation,
        playhead,
        destroyed,
        fireArcs,
        hiddenWeapons,
        setHiddenWeapons,
    });

    return {
        ...damage,
        ...bench,
        ...destruction,
        ...rows,
        destroyed,
        setDestroyed,
        sweeping,
        setSweeping,
        projectileSearch,
        setProjectileSearch,
        projectileNote,
        setProjectileNote,
        setEnergyPool: target.setEnergyPool,
        poolOptions: target.poolOptions,
        hardpointHealth,
        fireTarget,
        setFireTarget,
        hiddenWeapons,
        setHiddenWeapons,
        turretAims,
        setTurretAims,
        livePools,
        hull: target.hull,
        hardpointHealthPool: target.hardpointHealthPool,
        altDrivenByHull: target.altDrivenByHull,
        speed,
        setSpeed,
        movedByLocomotor,
        ionStunned,
        setIonStunned,
        stunnable,
        enginesDisabled,
        setEnginesDisabled,
        shipTargetable: target.shipTargetable,
        liveDefence,
        fire,
        repairTarget,
        finishOff,
    };
}

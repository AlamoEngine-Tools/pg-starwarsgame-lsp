// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What destroying does to the combat lens's subject: one hardpoint or all of them destroyed or put
// back, with the wreckage they shed and the lines they write, and the death of the unit itself - the
// clone that replaces it, fetched before it is needed, or the spin away of a unit that has none.

import * as l10n from "@vscode/l10n";
import {
    type Dispatch,
    type RefObject,
    type SetStateAction,
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";
import {
    type PreviewBreakoffProp,
    type PreviewScene,
} from "../../protocol/modelPreview";
import { post } from "./previewPost";
import { BREAKOFF_PART, DEATH_CLONE_PART } from "./partIds";
import { type PreviewViewport } from "./viewport";
import { destroyable, withDestroyed } from "./damage";
import { type CloneDeath, cloneDeath, cloneForDamage } from "./deathClone";
import { spinAwayEnd } from "./spinAway";
import {
    appendShot,
    type DamageLogEntry,
    handKillLine,
    repairLine,
} from "./damageLog";
import { breakoffAnchor, type BreakoffAnchor, breakoffFor } from "./breakoff";
import { type HullPool, unitDestroyed } from "./unitPool";
import { type ParticleEffects } from "./useParticleEffects";

/** What useHardpointDestruction reads from the rest of the preview. */
export interface HardpointDestructionInputs {
    scene: PreviewScene | null;
    sceneRef: RefObject<PreviewScene | null>;
    /** The hardpoints destroyed, in the order they died. */
    destroyed: ReadonlySet<string>;
    setDestroyed: Dispatch<SetStateAction<ReadonlySet<string>>>;
    /** The same set as `destroyed`, written at every render, for a callback a render behind. */
    destroyedRef: RefObject<ReadonlySet<string>>;
    viewportRef: RefObject<PreviewViewport | null>;
    breakoffsRef: RefObject<
        { id: string; prop: PreviewBreakoffProp; at: BreakoffAnchor }[]
    >;
    playEffect: ParticleEffects["playEffect"];
    /** Takes one gameplay effect away, burning or still on its way. */
    cancelEffect: (id: string) => void;
    dropPassiveEffects: (partId: string) => void;
    setHardpointHealth: Dispatch<SetStateAction<Record<string, number | null>>>;
    setDamageLog: Dispatch<SetStateAction<DamageLogEntry[]>>;
    /** The hull as it stands, leashed to the hardpoints; an empty one kills the unit. */
    hull: HullPool;
    /** Forgets the smoke hits added and names it, for the death to take off. */
    dropSmoke: () => string[];
    /** The attacker's damage type, which decides the wreck a death leaves. */
    damageType: string;
}

export type HardpointDestruction = ReturnType<typeof useHardpointDestruction>;

export function useHardpointDestruction({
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
    hull,
    dropSmoke,
    damageType,
}: HardpointDestructionInputs) {
    /**
     * Destroys or repairs one hardpoint.
     *
     * The death explosion fires here rather than in an effect, because it is an event: it belongs to
     * the moment of destruction, not to the state of being destroyed, and replaying it every time
     * the scene re-renders would leave a ship permanently exploding.
     */
    const setHardpointDestroyed = useCallback(
        (
            id: string,
            isDestroyed: boolean,
            /**
             * Whether to write a line for it.
             *
             * False from the attacker, which logs its own shot with the real numbers - it knows the
             * damage type and how much actually landed, and this cannot. Everything else reaching this
             * is a HAND destroying a hardpoint, and that is exactly what wants a line.
             */
            log = true,
        ): void => {
            // Nothing to do, and that includes the EXPLOSION below. The guard used to live inside the
            // updater alone, so the set was left correct while everything after it ran again: firing at
            // a hardpoint that was already gone replayed its death blast and dropped a second wreck.
            // Reported. `destroyAll` leaned on it too, over every hardpoint at once.
            if (destroyedRef.current.has(id) === isDestroyed) {
                return;
            }

            // In the order they die - see `Destroyed`.
            setDestroyed((current) => withDestroyed(current, id, isDestroyed));

            const hardpoint = scene?.hardpoints.find((h) => h.id === id);

            if (!isDestroyed) {
                // Repairing has to put back everything destroying took, or the two buttons are not
                // opposites. It used to remove the id from the destroyed set and stop there - so a
                // hardpoint shot to nothing came back with its bar still reading 0, and its wreckage
                // still tumbling away beside the hull it had just been restored to.
                //
                // ONE hardpoint's worth. The attacker's Repair target refills the SHIP's pools as well,
                // and those are not this hardpoint's to give back.
                const full = hardpoint?.health ?? null;

                setHardpointHealth((current) => {
                    // Repairing is as much a thing that happened to the unit as destroying is, and the
                    // log reads as a record of both or of neither. The value BEFORE is only knowable
                    // here, so the line is queued from inside the update rather than read from a
                    // closure that may be a render behind.
                    const before = current[id] ?? 0;

                    if (log) {
                        queueMicrotask(() =>
                            setDamageLog((lines) =>
                                appendShot(lines, [
                                    repairLine(
                                        id,
                                        Math.max((full ?? 0) - before, 0),
                                        [
                                            l10n.t(
                                                "Health {0} -> {1}",
                                                before,
                                                full ?? 0,
                                            ),
                                        ],
                                    ),
                                ]),
                            ),
                        );
                    }

                    return { ...current, [id]: full };
                });

                viewportRef.current?.destruction.clearBreakoff(id);
                breakoffsRef.current = breakoffsRef.current.filter(
                    (entry) => entry.id !== id,
                );

                return;
            }

            // The wreckage the hardpoint sheds. 167 of foc's 355 hardpoints name one; the server has
            // resolved them since H1 and nothing read them, so a destroyed hardpoint used to just vanish.
            const prop =
                hardpoint === undefined
                    ? null
                    : breakoffFor(hardpoint, scene?.breakoffProps ?? []);

            if (
                hardpoint !== undefined &&
                prop !== null &&
                !(viewportRef.current?.destruction.hasBreakoff(id) ?? false)
            ) {
                // Fetched on demand: a capital ship names a dozen distinct props and almost none of
                // them is ever dropped in a given session.
                // Resolved HERE, where the hardpoint is in hand, and carried whole: which node a wreck
                // is dropped on is a decision about the hardpoint, not about the scene graph.
                breakoffsRef.current.push({
                    id,
                    prop,
                    at: breakoffAnchor("hull", hardpoint),
                });

                // The key rides on `partId`, which the host echoes back verbatim. The reply carries no
                // model name, and a breakoff must not be mistaken for a scene part - see the handler.
                post({
                    type: "requestGlb",
                    modelReference: prop.modelRef ?? "",
                    partId: `${BREAKOFF_PART}${id}`,
                    // ITS OWN clips, not the subject's. A prop's model shares nothing with the hull's
                    // name, so the scene's list would never have held one of them.
                    animations: prop.animations ?? [],
                });
            }

            playEffect(
                `explosion:${id}:${Date.now()}`,
                hardpoint?.deathExplosionParticles ?? "",
                "hull",
                hardpoint?.attachBone ?? undefined,
                true,
            );

            // Destroying one by hand went unlogged, which made the log a record of SHOTS rather than of
            // what happened to the unit. There is no damage type and no armour factor here - the switch
            // is not a weapon, it just decides the hardpoint is gone - so it says so.
            if (log) {
                setDamageLog((current) =>
                    appendShot(current, [handKillLine(id)]),
                );
            }
        },
        [
            scene,
            playEffect,
            breakoffsRef,
            destroyedRef,
            setDestroyed,
            setHardpointHealth,
            setDamageLog,
            viewportRef,
        ],
    );

    /**
     * Destroys or repairs every hardpoint the XML allows to be destroyed.
     *
     * @param log Whether each hardpoint writes its own line. False from Repair target, which
     *     refills the pools FIRST and writes one line for the whole unit - leaving this on there
     *     produced a line per hardpoint reading "Health 325 -> 325", because the health it was
     *     reporting on had already been put back.
     */
    const destroyAll = useCallback(
        (isDestroyed: boolean, log = true): void => {
            const each = (): void => {
                // In declaration order - see `destroyable`.
                for (const hardpoint of destroyable(scene?.hardpoints ?? [])) {
                    setHardpointDestroyed(hardpoint.id, isDestroyed, log);
                }
            };

            // One change to the scene, however many explosions it starts or wrecks it clears.
            // MEASURED on a mod's capital ship: 145 explosions put in the scene one by one, each
            // re-running the row chain and measuring the model - 2.0 of the 5.9 seconds the press
            // froze the preview for.
            const viewport = viewportRef.current;
            if (viewport === null) {
                each();
            } else {
                viewport.batch(each);
            }
        },
        [scene, setHardpointDestroyed, viewportRef],
    );

    /** Whether the subject has been finished off, and by which clone. */
    const [unitDead, setUnitDead] = useState(false);

    /** Clone models already asked for, so a damage-type change does not re-fetch one. */
    const requestedClonesRef = useRef(new Set<string>());

    /**
     * How the clone of the death that happened ends, for the glb handler to start a clone that lands
     * after the death with. Null while the unit lives.
     */
    const cloneDeathRef = useRef<CloneDeath | null>(null);

    /**
     * Puts the scene back the way it was before the subject died.
     *
     * The inverse of the death watch, in ONE place: the ship's parts come back, the wreck and
     * everything attached to it goes, and the clone is forgotten so it is fetched again. Forgetting
     * it is what lets the death play a second time - the request is guarded against asking twice,
     * and that guard outlived the wreck it was about.
     *
     * The re-fetch is not a cost at the moment of death: the prefetch runs on `unitDead` going
     * false, so the wreck is back on the shelf long before anything can kill the ship again.
     */
    const restoreFromDeath = useCallback((): void => {
        const viewport = viewportRef.current;
        if (viewport === null) {
            return;
        }

        // The wreck comes home BEFORE the parts are shown again. A unit that spun away is sitting
        // wherever it finished, and un-hiding it there would put the ship back some distance off
        // the grid, still rolled - which is what every route back would have looked like.
        viewport.destruction.clearSpinAway();

        for (const part of sceneRef.current?.parts ?? []) {
            viewport.assembly.setPartHidden(part.id, false);
        }

        for (const clone of sceneRef.current?.deathClones ?? []) {
            dropPassiveEffects(`${DEATH_CLONE_PART}${clone.objectId}`);
            viewport.assembly.removePart(
                `${DEATH_CLONE_PART}${clone.objectId}`,
            );
        }

        cloneDeathRef.current = null;
        requestedClonesRef.current.clear();
    }, [dropPassiveEffects, sceneRef, viewportRef]);

    /** Read by the glb handler, which has to know whether a clone arriving is already needed. */
    const deadRef = useRef(false);

    useEffect(() => {
        deadRef.current = unitDead;
    }, [unitDead]);

    // A new subject asks for its own clones: one of the last subject's names is no answer for it.
    useEffect(() => {
        requestedClonesRef.current.clear();
    }, [scene]);

    /**
     * Fetches the wreck this weapon would leave, BEFORE it is needed.
     *
     * The death clone is the one piece of geometry whose arrival is watched - the ship vanishes and
     * the reader waits for the wreck. A capital ship's clone is three megabytes, so asking for it at
     * the moment of death shows as a gap. Asked for as soon as the damage type says which one it
     * would be, and held hidden by the glb handler until the death watch wants it.
     *
     * Re-runs on a damage-type change, because that changes the answer; each model is asked once.
     */
    useEffect(() => {
        // `unitDead` is a dependency so this runs again when the ship comes BACK: the restore has
        // just forgotten the clone, and this is what puts it on the shelf ready for the next death.
        const clone = cloneForDamage(scene?.deathClones ?? [], damageType);
        const model = clone?.modelFile ?? "";

        if (clone === null || model === "") {
            return;
        }

        const partId = `${DEATH_CLONE_PART}${clone.objectId}`;

        if (requestedClonesRef.current.has(partId)) {
            return;
        }

        requestedClonesRef.current.add(partId);
        post({
            type: "requestGlb",
            modelReference: model,
            partId,
            // ITS OWN clips. That a clone ever played at all was an accident of naming: its model
            // is conventionally the hull's name plus a suffix, so its `_die_00.ala` matched the
            // hull's stem and rode along in the subject's list.
            animations: clone.animations ?? [],
        });
    }, [scene, damageType, unitDead]);

    /**
     * Kills the unit when its hardpoints are gone, or when its own hull pool empties.
     *
     * The rule as the user gave it: a unit with hardpoints cannot be targeted itself, and it dies
     * when ALL of them are dead - untargetable ones included. The game warns about untargetable
     * but destructible, and at least two mods use the combination deliberately, so a hardpoint the
     * reticles never offered still has to die before the ship does.
     *
     * An EVENT, like the hardpoint death explosion: it belongs to the moment the last hardpoint goes,
     * not to the state of being dead, so it fires from the transition rather than from a render.
     */
    useEffect(() => {
        // The hull pool as well as the hardpoints. A unit with no destructible hardpoints dies by
        // its own health, and until that was passed in it could not die at all - which is most
        // units: 188 carry their weapons as WEAPON behaviour and no hardpoints, against 68 with.
        const dead = unitDestroyed(
            scene?.hardpoints ?? [],
            destroyed,
            hull,
            scene?.defence?.diesWithHardpoints ?? true,
        );

        if (!dead) {
            // Coming BACK from death, and only on the transition. This is the exact inverse of what
            // the branch below does, and it lives here so that EVERY route back runs it - the
            // attacker panel's Repair, the Hardpoints section's `Repair all`, or the reader simply
            // un-ticking one hardpoint. `Repair all` is `destroyAll(false)` and nothing else, so with
            // the restore living in `repairTarget` it put the hardpoints back and left the ship hidden
            // under its own wreck, with the wreck's clip held at its end - after which no
            // death ever played again.
            if (unitDead) {
                restoreFromDeath();
            }

            setUnitDead(false);
            return;
        }

        if (unitDead) {
            return;
        }

        setUnitDead(true);

        // Every damage smoke a hit added goes with the unit - see `dropSmoke`.
        for (const id of dropSmoke()) {
            cancelEffect(id);
        }

        // What the SHIP itself sets off. Its own `Death_Explosions`, which is a third thing from a
        // hardpoint's and a breakoff prop's - it goes off where the ship was, so it attaches to the
        // scene rather than to any part. It has to: every part is about to be hidden, and three
        // prunes a hidden subtree, effects included.
        playEffect(
            `deathblast:${Date.now()}`,
            scene?.deathExplosions ?? "",
            undefined,
            undefined,
            true,
        );

        // Which wreck it leaves depends on what KILLED it, which is the weapon in the attacker
        // panel - so the clone follows the damage type set there.
        const clone = cloneForDamage(scene?.deathClones ?? [], damageType);

        // SPINNING AWAY: the automated death clone, for a unit that declares none. Measured over
        // both trees, not one of the 34 objects that declare `Spin_Away_On_Death` also declares a
        // `Death_Clone`, so the two are alternatives rather than things that stack - and a clone,
        // where there is one, wins.
        //
        // The hull STAYS on screen for this, which is the whole point: it flies on along its own
        // forward axis, corkscrewing, and comes apart at the end of `Spin_Away_On_Death_Time`.
        const spin = scene?.spinAway ?? null;
        const hullPart =
            (scene?.parts ?? []).find((part) => part.origin === "Hull") ??
            (scene?.parts ?? [])[0];

        if (clone === null && spin !== null && hullPart !== undefined) {
            viewportRef.current?.destruction.startSpinAway(
                hullPart.id,
                spin,
                () => {
                    // Its OWN explosion - `Spin_Away_On_Death_Explosion`, a different tag from
                    // `Death_Explosions` - fired where the wreck finished rather than where it died.
                    playEffect(
                        `spinaway:${Date.now()}`,
                        spin.explosion ?? scene?.deathExplosions ?? "",
                        // Where the wreck FINISHED, not where it died. With no position it goes to the
                        // model root, so a fighter that flew 270 units away blew up back at the origin.
                        undefined,
                        undefined,
                        true,
                        spinAwayEnd(spin),
                    );

                    for (const part of scene?.parts ?? []) {
                        viewportRef.current?.assembly.setPartHidden(
                            part.id,
                            true,
                        );
                    }
                },
            );

            return;
        }

        // The ship is GONE, and that does not wait on a wreck being authored for this damage type.
        // The engine swaps the death clone in for the hull, so the hull goes either way - a clone
        // that does not match the damage type means nothing replaces it, not that it survives.
        for (const part of scene?.parts ?? []) {
            viewportRef.current?.assembly.setPartHidden(part.id, true);
        }

        if (clone?.modelFile === null || clone?.modelFile === undefined) {
            return;
        }

        // Usually already here and waiting: the prefetch above asks for it as soon as the damage
        // type says which one it would be. Showing it is all that is left.
        const partId = `${DEATH_CLONE_PART}${clone.objectId}`;

        // It stays once its clip is done, and ends as its own type says - and, for an infantry
        // unit, as GameConstants says - see `deathEndingOf`. Kept for a clone still on its way,
        // which the glb handler starts when it lands.
        cloneDeathRef.current = cloneDeath(clone, playEffect, {
            infantry: (scene?.categories ?? []).some(
                (category) => category.toLowerCase() === "infantry",
            ),
            persistenceOverride: scene?.deathPersistenceOverride ?? null,
            damageType,
        });

        viewportRef.current?.assembly.setPartHidden(partId, false);
        viewportRef.current?.animation.startDeathClip(
            partId,
            cloneDeathRef.current.ending,
            cloneDeathRef.current.onEnd,
        );
    }, [
        scene,
        destroyed,
        hull,
        unitDead,
        damageType,
        playEffect,
        restoreFromDeath,
        cancelEffect,
        dropSmoke,
        viewportRef,
    ]);

    return { setHardpointDestroyed, destroyAll, deadRef, cloneDeathRef };
}

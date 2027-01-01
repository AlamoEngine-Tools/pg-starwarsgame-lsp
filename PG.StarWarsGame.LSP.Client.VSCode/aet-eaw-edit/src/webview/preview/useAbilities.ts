// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The abilities: which the subject has and which the reader has switched on. What each switches is the
// unit's rules' - see `effectGroups.ts` - and what each starts is its type's: the effect its own record
// names, where the game puts it (`abilityEffects.ts`), and the clips it plays. One hook so the command
// bar, its flyouts and the combat lens read one object.

import {
    useCallback,
    useMemo,
    useRef,
    type Dispatch,
    type SetStateAction,
    type RefObject,
} from "react";
import { type PreviewScene } from "../../protocol/modelPreview";
import { type PreviewViewport } from "./viewport";
import { type SubjectViewHandle } from "./subjectView";
import { abilityEffect, countdownSeconds, effectBone } from "./abilityEffects";
import {
    abilityOwnership,
    abilityProxies,
    abilityRows,
    clipFor,
    loadedClip,
} from "./abilityRows";
import { type ParticleEffects } from "./useParticleEffects";

/** The part an ability's bone is looked up on: the unit's own model. */
const HULL_PART = "hull";

/** The id of the effect an ability starts, so the one it holds is the one taken away. */
const effectId = (type: string): string => `ability:${type}`;

/** The id of the blast an ability ends with: an event, so each one has its own. */
const blastId = (type: string): string => `abilityblast:${type}:${Date.now()}`;

/** What useAbilities reads from the rest of the preview. */
export interface AbilitiesInputs {
    scene: PreviewScene | null;
    setAnimation: Dispatch<SetStateAction<string | null>>;
    /** The subject on screen, which holds the abilities switched on. */
    subject: SubjectViewHandle;
    viewportRef: RefObject<PreviewViewport | null>;
    /** Plays clips one after another and says when the run is over - the transport's. */
    playSequence: (clips: readonly string[], done: () => void) => void;
    /** Starting an effect by name and taking it away, which are made after this hook. */
    later: () => Pick<ParticleEffects, "playEffect" | "cancelEffect"> & {
        /** Destroys the unit at once: the end of a self-destruct's countdown. */
        finishOff: () => void;
    };
}

export type Abilities = ReturnType<typeof useAbilities>;

export function useAbilities({
    scene,
    setAnimation,
    subject,
    viewportRef,
    playSequence,
    later,
}: AbilitiesInputs) {
    // The abilities switched on describe what is on screen now, so a new subject starts with none.
    const { activeAbilities } = subject.view;
    const setActiveAbilities = subject.set.activeAbilities;

    /**
     * Which particle ids each ability drives.
     *
     * Resolved from proxy BONE NAMES to ids here, once: the server binds by name, and a name is not
     * an identity - a Star Destroyer carries twenty proxies sharing one.
     */
    const abilityProxyIds = useMemo(
        () => abilityProxies(scene?.abilities ?? [], scene?.particles ?? []),
        [scene?.abilities, scene?.particles],
    );

    const abilities = useMemo(
        () => abilityRows(scene?.abilities ?? [], abilityProxyIds),
        [scene?.abilities, abilityProxyIds],
    );

    /** The scene's effects, read when an ability is switched - see {@link setAbilityActive}. */
    const particlesRef = useRef(scene?.particles ?? []);
    particlesRef.current = scene?.particles ?? [];

    /** Read when an ability is switched, so a new function each render makes no new switch. */
    const laterRef = useRef(later);
    laterRef.current = later;

    /**
     * Switches one ability on or off.
     *
     * Its proxies follow through the effect pass above; the CLIP is fired here, because it is an
     * event rather than a state - replaying the deploy on every re-render would leave a model
     * permanently deploying, which is the same shape as the death-explosion rule beside it.
     */
    const setAbilityActive = useCallback(
        (type: string, on: boolean): void => {
            // Before the state changes, so the chain re-runs once with both the override gone and the
            // new gate in place.
            //
            // Every channel an ability drives - its proxies, the shield mesh, the stealth shell - is a
            // write of the state switch, which the reader's word sits above. So one tick on such
            // a row in Model mode outranked this switch for good: it fired, the chain ignored it, and
            // only a whole-model Reset could undo it. Switching the ability takes ITS OWN rows back,
            // which is the rule a starting clip already follows - scoped, because a mesh hidden for an
            // unrelated reason has to survive it.
            viewportRef.current?.rows.releaseAbilityRows(
                abilityOwnership(type, particlesRef.current),
            );

            setActiveAbilities((current) => {
                if (current.has(type) === on) {
                    return current;
                }

                const next = new Set(current);
                if (on) {
                    next.add(type);
                } else {
                    next.delete(type);
                }

                return next;
            });

            const declared = scene?.abilities?.find((a) => a.type === type);
            // The clips as the model holds them: the server names files - see `loadedClip`.
            const loaded = viewportRef.current?.animation.animationNames ?? [];

            // The effect its own record names, where the game puts it. One at a time, as the game
            // keeps one: a held effect is taken away when the ability goes off, and before it is
            // started again.
            const effect =
                declared === undefined ? null : abilityEffect(declared);

            if (effect !== null) {
                const { playEffect, cancelEffect } = laterRef.current();
                const id = effectId(type);

                cancelEffect(id);

                if (on) {
                    const bone = effectBone(effect, Math.random());

                    playEffect(
                        effect.once ? `${id}:${Date.now()}` : id,
                        effect.name,
                        bone === null ? undefined : HULL_PART,
                        bone ?? undefined,
                        effect.once,
                    );
                }
            }

            // A self-destruct counts down. Measured in the game: its own clip starts so far in
            // that it ends with the countdown, the model's light turns red over it, and at its
            // end the ability's spawned object is created where the unit is and the unit is
            // destroyed after it, its red light gone with it. That object is a projectile with no
            // way to fly, which goes off at once: the blast the row carries. Switched off under
            // way, the light flashes and goes back and nothing is destroyed. The key lets go with
            // the unit, and what it held goes too.
            const countdown =
                declared === undefined ? null : countdownSeconds(declared);

            if (countdown !== null) {
                const animation = viewportRef.current?.animation;
                const clip = declared?.countdownClip ?? null;

                if (!on) {
                    animation?.light.callOffSelfDestruct(countdown);
                    return;
                }

                if (clip !== null) {
                    animation?.endClipAfter(
                        loadedClip(clip, loaded),
                        countdown,
                    );
                    setAnimation(loadedClip(clip, loaded));
                }

                animation?.light.startSelfDestruct(countdown, () => {
                    const { playEffect, cancelEffect, finishOff } =
                        laterRef.current();

                    if (effect !== null) {
                        cancelEffect(effectId(type));
                    }

                    // On no part and no bone: where the unit stands, as its own death blast is.
                    const blast = (declared?.blastEffect ?? "").trim();

                    if (blast !== "") {
                        playEffect(
                            blastId(type),
                            blast,
                            undefined,
                            undefined,
                            true,
                        );
                    }

                    finishOff();
                    setActiveAbilities((current) => {
                        const next = new Set(current);
                        next.delete(type);
                        return next;
                    });
                });
                return;
            }

            // A run of clips is USED rather than held: its key lets go when the last clip has
            // ended, as the game takes the ability off again when a troop deployment is through.
            // Switched off by hand before that, the run ends where it stands.
            const run = declared?.sequenceClips ?? [];

            if (run.length > 0) {
                const clips = run.map((clip) => loadedClip(clip, loaded));

                playSequence(on ? clips : [], () =>
                    setActiveAbilities((current) => {
                        if (!current.has(type)) {
                            return current;
                        }

                        const next = new Set(current);
                        next.delete(type);
                        return next;
                    }),
                );
                return;
            }

            const clip = declared === undefined ? null : clipFor(declared, on);

            // 25 models ship a deploy and only 23 the matching undeploy, so a missing clip is ordinary:
            // the ability still switches, it simply has no animation for that direction.
            if (clip !== null) {
                setAnimation(loadedClip(clip, loaded));
            }
        },
        [scene, setActiveAbilities, setAnimation, viewportRef, playSequence],
    );

    return {
        activeAbilities,
        setActiveAbilities,
        abilityProxyIds,
        abilities,
        setAbilityActive,
    };
}

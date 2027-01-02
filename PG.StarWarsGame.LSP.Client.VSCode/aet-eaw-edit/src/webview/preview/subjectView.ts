// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The subject on screen, in one place: the scene, its problems and its load, the lens, and every
// value the reader or the host set on it. A new scene rebuilds the whole of it from the fresh values
// and from where the subject was left earlier, so no value of one subject reaches the next. Each
// value was declared beside the part that reads it, reset in the message handler and restored in a
// third place; one missed in the reset showed one model's state on the next.

import {
    type Dispatch,
    type SetStateAction,
    useReducer,
    useState,
} from "react";
import type {
    ModelDetail,
    PreviewProblem,
    PreviewScene,
} from "../../protocol/modelPreview";
import type { MessageText } from "../../shared/messageText";
import type { SubjectState } from "../../shared/subjectState";
import type { SearchMode } from "../shared/searchPattern";
import type { LoadTally } from "./loadProgress";
import { modeAfterScene, type PreviewMode } from "./previewMode";

/** The subject on screen and what was set on it. */
export interface SubjectView {
    scene: PreviewScene | null;
    problems: PreviewProblem[];
    /** How far into loading this subject the preview is; the viewport is covered while it runs. */
    tally: LoadTally;
    /** What the server read off the hull's file that the glTF cannot say. */
    modelDetail: ModelDetail | null;
    /** Which lens the dock shows. A new subject opens in the one its kind suits; a refresh keeps it. */
    mode: PreviewMode;
    /** The clip picked, by name. */
    animation: string | null;
    /** The tree's filter, and how it is read. */
    boneFilter: string;
    boneFilterMode: SearchMode;
    /** Tree rows folded shut. */
    collapsed: ReadonlySet<string>;
    /** The groups unfolded in the Effect groups tree. A new subject opens with all of them folded. */
    openEffectGroups: ReadonlySet<string>;
    /** The Effect groups tree's search, and how it is read. A new subject opens with none. */
    effectFilter: string;
    effectFilterMode: SearchMode;
    /** Emitter names in file order. Names repeat, so the index is the identity, not the name. */
    emitters: string[];
    hiddenEmitters: ReadonlySet<number>;
    /** The weapons switched off, so a subject with a hundred hardpoints opens with all of them. */
    hiddenWeapons: ReadonlySet<string>;
    /** The abilities switched on, in the order their writes are replayed in. */
    activeAbilities: ReadonlySet<string>;
    projectileSearch: string;
    /** A projectile picked from the catalogue whose values are not on the wire yet. */
    projectileNote: string | null;
    /**
     * The projectile the built weapon was filled from: the blast area belongs to the bolt and has
     * no field in the panel.
     */
    attackerProjectile: string | null;
    /** The hardpoints swinging through their traverse, by id. */
    sweeping: ReadonlySet<string>;
    alt: number;
    lod: number;
    /** Hardpoints blown off. */
    destroyed: ReadonlySet<string>;
    /** Empty means the model's own colours; otherwise the faction whose tint is applied. */
    faction: string;
    customColour: string | null;
    /**
     * Attachments that have nowhere to hang, as of the last part to arrive: a snapshot, so every
     * entry can go again when the part it names turns up.
     */
    attachmentIssues: MessageText[];
    /** Whether the scene holds a weather field - the one thing the intensity reaches. */
    hasWeather: boolean;
}

/** What a new scene brings besides itself. */
export interface SceneArrival {
    scene: PreviewScene;
    /** A re-read of the subject on screen rather than an opening. */
    refresh: boolean;
    /** Where this subject was left earlier in the session, if it was. */
    stored: SubjectState | null;
    /** The faction the reader last chose: worn only if this subject has one by that name. */
    faction: string | null;
    /** The colour the reader picked by hand, which every subject can wear. */
    customColour: string | null;
    /** The parts the cover waits for. */
    expectedParts: number;
    /** The hull's detail kept from the scene before, when its file did not change. */
    modelDetail: ModelDetail | null;
}

type SetAction = {
    [K in keyof SubjectView]: {
        type: "set";
        key: K;
        value: SetStateAction<SubjectView[K]>;
    };
}[keyof SubjectView];

export type SubjectAction =
    { type: "sceneArrived"; arrival: SceneArrival } | SetAction;

/** The state before any scene, and what every value of a new scene starts from. */
export function freshSubjectView(): SubjectView {
    return {
        scene: null,
        problems: [],
        tally: {
            expectedParts: null,
            arrivedParts: 0,
            requestedAssets: 0,
            settledAssets: 0,
            timedOut: false,
        },
        modelDetail: null,
        mode: "model",
        animation: null,
        boneFilter: "",
        boneFilterMode: "text",
        collapsed: new Set(),
        openEffectGroups: new Set(),
        effectFilter: "",
        effectFilterMode: "text",
        emitters: [],
        hiddenEmitters: new Set(),
        hiddenWeapons: new Set(),
        activeAbilities: new Set(),
        projectileSearch: "",
        projectileNote: null,
        attackerProjectile: null,
        sweeping: new Set(),
        alt: 0,
        lod: 0,
        destroyed: new Set(),
        faction: "",
        customColour: null,
        attachmentIssues: [],
        hasWeather: false,
    };
}

function sceneArrived(state: SubjectView, arrival: SceneArrival): SubjectView {
    const { scene, stored } = arrival;
    const fresh = freshSubjectView();

    return {
        ...fresh,
        scene,
        problems: scene.problems,
        tally: { ...fresh.tally, expectedParts: arrival.expectedParts },
        modelDetail: arrival.modelDetail,
        mode: modeAfterScene(
            state.mode,
            scene.kind,
            {
                animations: 0,
                hardpoints: scene.hardpoints.length,
                particles: scene.particles.length,
                weapons: scene.weapons.length,
                abilities: scene.abilities?.length ?? 0,
            },
            arrival.refresh,
        ),
        // A re-read of the subject on screen folds nothing the reader unfolded.
        openEffectGroups: arrival.refresh
            ? state.openEffectGroups
            : fresh.openEffectGroups,
        // Nor does it clear what the reader is searching its effects for.
        effectFilter: arrival.refresh ? state.effectFilter : fresh.effectFilter,
        effectFilterMode: arrival.refresh
            ? state.effectFilterMode
            : fresh.effectFilterMode,
        // The faction the reader last picked, if THIS subject has one by that name: reviewing a
        // roster survives opening the next unit, and falls away quietly where it does not apply.
        faction: scene.factions.some((f) => f.name === arrival.faction)
            ? (arrival.faction ?? "")
            : "",
        // A hex is not a name out of the roster, so it applies to anything.
        customColour: arrival.customColour,
        // Where this subject was left, over the opening values it would otherwise undo.
        ...(stored === null
            ? {}
            : {
                  destroyed: new Set(stored.destroyed),
                  hiddenEmitters: new Set(stored.hiddenEmitters),
                  animation: stored.animation,
                  boneFilter: stored.filterText,
                  boneFilterMode: stored.filterMode,
                  collapsed: new Set(stored.collapsed),
              }),
    };
}

export function subjectViewReducer(
    state: SubjectView,
    action: SubjectAction,
): SubjectView {
    if (action.type === "sceneArrived") {
        return sceneArrived(state, action.arrival);
    }

    const current = state[action.key];
    const next =
        typeof action.value === "function"
            ? (action.value as (value: typeof current) => typeof current)(
                  current,
              )
            : action.value;
    return Object.is(next, current) ? state : { ...state, [action.key]: next };
}

/** One setter per value, shaped as React's own, so a part that set its value before still can. */
export type SubjectSetters = {
    [K in keyof SubjectView]: Dispatch<SetStateAction<SubjectView[K]>>;
};

export interface SubjectViewHandle {
    view: SubjectView;
    set: SubjectSetters;
    sceneArrived: (arrival: SceneArrival) => void;
}

export function useSubjectView(): SubjectViewHandle {
    const [view, dispatch] = useReducer(
        subjectViewReducer,
        undefined,
        freshSubjectView,
    );
    // Made once: the setters are as stable as the ones useState hands out.
    const [actions] = useState(() => {
        const set: Record<string, unknown> = {};
        for (const key of Object.keys(
            freshSubjectView(),
        ) as (keyof SubjectView)[]) {
            set[key] = (value: unknown) =>
                dispatch({ type: "set", key, value } as SubjectAction);
        }
        return {
            set: set as SubjectSetters,
            sceneArrived: (arrival: SceneArrival) =>
                dispatch({ type: "sceneArrived", arrival }),
        };
    });
    return { view, ...actions };
}

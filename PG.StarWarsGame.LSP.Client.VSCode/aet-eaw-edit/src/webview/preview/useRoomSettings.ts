// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The ROOM the model preview shows a subject in: every Tier 1 value, in one place.
//
// Tier 1 is what describes how the reader works rather than the model in front of them - the grid,
// the floor, the lights, the camera presets, which flyout sections they keep shut - so it outlives
// the subject and is stored for the person. The room is held as the one object it is stored as:
// restoring, resetting and saving it take the whole object, so no value can be restored and never
// saved, or saved and never reset. The reset used to name each value, and missed the camera preset.
//
// State only. Pushing a value into the viewport is `useViewportSync`'s, called after the renderer
// exists.

import {
    type Dispatch,
    type SetStateAction,
    useEffect,
    useMemo,
    useReducer,
    useState,
} from "react";

import {
    DEFAULT_VIEWER_SETTINGS,
    type ViewerSettings,
} from "../../shared/viewerSettings";
import type { LabelMode } from "./skeleton";

export interface RoomSettingsOptions {
    /** Whether the stored room has been applied; nothing is saved before, or defaults would be. */
    restored: () => boolean;
    /** Writes the room back for the person. */
    save: (settings: ViewerSettings) => void;
    /** Whether a stored camera preset names one of the presets, and so can be restored. */
    isPreset: (view: string) => boolean;
}

type SetAction = {
    [K in keyof ViewerSettings]: {
        type: "set";
        key: K;
        value: SetStateAction<ViewerSettings[K]>;
    };
}[keyof ViewerSettings];

export type RoomAction =
    | {
          type: "restored";
          stored: ViewerSettings;
          isPreset: (view: string) => boolean;
      }
    | { type: "reset" }
    | SetAction;

/**
 * The room after an action.
 *
 * A reset puts every value back at once rather than one control at a time: the settings that need
 * recovering are the ones a reader has lost track of. The subject's own state is not part of the
 * room, and neither is the weapon bench, which belongs to the project.
 *
 * Only a PRESET comes back as the camera. A camera id names a bone in whatever model was open at
 * the time, and a stored `camera:1` would light a button for a camera this subject may not have -
 * so anything else comes back as no preset, which is what a dragged camera already looks like.
 */
export function roomReducer(
    room: ViewerSettings,
    action: RoomAction,
): ViewerSettings {
    switch (action.type) {
        case "restored":
            return {
                ...action.stored,
                cameraPreset: action.isPreset(action.stored.cameraPreset)
                    ? action.stored.cameraPreset
                    : "",
            };
        case "reset":
            return DEFAULT_VIEWER_SETTINGS;
        default: {
            const current = room[action.key];
            const next =
                typeof action.value === "function"
                    ? (
                          action.value as (
                              value: typeof current,
                          ) => typeof current
                      )(current)
                    : action.value;
            return Object.is(next, current)
                ? room
                : { ...room, [action.key]: next };
        }
    }
}

/** Applies a setter's argument to the value it is handed, as React's own setters do. */
function applied<T>(action: SetStateAction<T>, current: T): T {
    return typeof action === "function"
        ? (action as (value: T) => T)(current)
        : action;
}

export type RoomSettings = ReturnType<typeof useRoomSettings>;

export function useRoomSettings(options: RoomSettingsOptions) {
    const [room, dispatch] = useReducer(roomReducer, DEFAULT_VIEWER_SETTINGS);

    // One setter per value, made once, in the shape React's own have. Three values are read in
    // another shape than they are stored in, and their setters translate.
    const [setters] = useState(() => {
        const set =
            <K extends keyof ViewerSettings>(
                key: K,
            ): Dispatch<SetStateAction<ViewerSettings[K]>> =>
            (value) =>
                dispatch({ type: "set", key, value } as RoomAction);
        const setLabels = set("boneLabels");
        const setCollapsedPanels = set("collapsedPanels");
        const setCameraPreset = set("cameraPreset");

        return {
            setGrid: set("grid"),
            setFloor: set("floor"),
            setFloorLevel: set("floorLevel"),
            setWireframe: set("wireframe"),
            setHeatOn: set("heat"),
            setHeatDebug: set("heatDebug"),
            setBloom: set("bloom"),
            setLights: set("lights"),
            setCameraPresets: set("cameraPresets"),
            setCameraBindings: set("cameraBindings"),
            setWind: set("wind"),
            setWeatherIntensity: set("weatherIntensity"),
            setBackground: set("background"),
            setDrawDistance: set("drawDistance"),
            setSkeletonOn: set("skeleton"),
            setFireArcs: set("fireArcs"),
            setTranslatedOn: set("effectShaders"),
            setParticlesOn: set("particles"),
            setParticleSpeed: set("particleSpeed"),
            setLabelMode: ((value) =>
                setLabels((current) =>
                    applied(value, current as LabelMode),
                )) as Dispatch<SetStateAction<LabelMode>>,
            setFolded: ((value) =>
                setCollapsedPanels((current) => [
                    ...applied(value, new Set(current)),
                ])) as Dispatch<SetStateAction<ReadonlySet<string>>>,
            setCameraView: ((value) =>
                setCameraPreset(
                    (current) =>
                        applied(value, current === "" ? null : current) ?? "",
                )) as Dispatch<SetStateAction<string | null>>,
        };
    });

    /** The flyout sections folded shut, by id: a section added later arrives open. */
    const folded = useMemo(
        () => new Set(room.collapsedPanels),
        [room.collapsedPanels],
    );

    /**
     * The camera preset in force.
     *
     * Held rather than fired and forgotten: the presets are a one-of-N choice, and a segmented
     * control that never shows which one you picked is just four buttons in a box. Null once the
     * camera is dragged: a preset is a place to jump to, not a mode the camera stays in.
     */
    const cameraView = room.cameraPreset === "" ? null : room.cameraPreset;

    /** The room the reader left behind, applied before any geometry arrives. */
    const applyRoom = (stored: ViewerSettings): void =>
        dispatch({ type: "restored", stored, isPreset: options.isPreset });

    /** Puts the whole room back to its defaults. See {@link roomReducer}. */
    const resetRoom = (): void => dispatch({ type: "reset" });

    /**
     * Remembers the room.
     *
     * One effect over the whole room rather than a write beside each control: a setting is
     * remembered because of what it IS, not because whoever added its checkbox remembered to save
     * it. Skipped until the stored room has been applied, or the first frame would overwrite it
     * with defaults.
     */
    useEffect(() => {
        if (!options.restored()) {
            return;
        }

        options.save({ ...room, version: DEFAULT_VIEWER_SETTINGS.version });
        // eslint-disable-next-line react-hooks/exhaustive-deps -- The options are new on every render and read when the effect runs; the room is what decides that it runs.
    }, [room]);

    return {
        grid: room.grid,
        floor: room.floor,
        floorLevel: room.floorLevel,
        wireframe: room.wireframe,
        heatOn: room.heat,
        heatDebug: room.heatDebug,
        bloom: room.bloom,
        lights: room.lights,
        cameraPresets: room.cameraPresets,
        cameraBindings: room.cameraBindings,
        wind: room.wind,
        weatherIntensity: room.weatherIntensity,
        background: room.background,
        cameraView,
        drawDistance: room.drawDistance,
        skeletonOn: room.skeleton,
        labelMode: room.boneLabels as LabelMode,
        folded,
        translatedOn: room.effectShaders,
        particlesOn: room.particles,
        particleSpeed: room.particleSpeed,
        fireArcs: room.fireArcs,
        ...setters,
        applyRoom,
        resetRoom,
    };
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The picks a panel's pills keep for the project (#381), each under the UI path of its pill.
//
// The project's view state holds them on the server; a panel reads it once - it belongs to one
// project for its whole life - and shares it with every pill on it through a context. A pill whose
// panel provides none keeps no pin, and draws no pin row.

import {
    createContext,
    type ReactNode,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
} from "react";

import { GET_VIEW_STATE, SET_VIEW_PIN } from "../../protocol/modBrowser";
import type { ViewPinDto } from "../../protocol/workspace";
import type { Requester } from "./hostRequest";
import type { PillSelectPin } from "./PillSelect";

/** The pick kept at a path; null where nothing is, and while the view state is on its way. */
export function pinnedAt(
    pins: readonly ViewPinDto[] | null,
    path: string,
): string[] | null {
    return pins?.find((pin) => pin.path === path)?.values ?? null;
}

/** The pins with a pick kept at a path, replacing the one there was; no values let it go. */
export function withPin(
    pins: readonly ViewPinDto[],
    path: string,
    values: readonly string[] | null,
): ViewPinDto[] {
    const rest = pins.filter((pin) => pin.path !== path);
    return values === null || values.length === 0
        ? rest
        : [
              ...pins.map((pin) =>
                  pin.path === path ? { path, values: [...values] } : pin,
              ),
              ...(pins.some((pin) => pin.path === path)
                  ? []
                  : [{ path, values: [...values] }]),
          ];
}

/**
 * Where a single pick rests: at its pin, where this view can pick the value pinned, and at its base
 * otherwise - a pin of a language a file does not have stays for the files that have it.
 */
export function restingPick(
    pinned: readonly string[] | null,
    base: string,
    valid: (value: string) => boolean,
): string {
    const value = pinned?.[0];
    return value !== undefined && valid(value) ? value : base;
}

/** A panel's pins: read, and kept. */
export interface ViewPins {
    /** Whether the project's view state has arrived; until it has, nothing reads as pinned. */
    loaded: boolean;
    at(path: string): string[] | null;
    set(path: string, values: readonly string[] | null): void;
}

const ViewPinsContext = createContext<ViewPins | null>(null);

/** Reads the project's pins once, and keeps a pick at a path on the server as well as here. */
export function useViewPinStore(request: Requester): ViewPins {
    const [pins, setPins] = useState<ViewPinDto[] | null>(null);

    useEffect(() => {
        void request(GET_VIEW_STATE, {}).then((state) =>
            setPins((known) => known ?? state?.pins ?? []),
        );
    }, [request]);

    const set = useCallback(
        (path: string, values: readonly string[] | null): void => {
            setPins((known) => withPin(known ?? [], path, values));
            void request(SET_VIEW_PIN, {
                path,
                values: values === null ? null : [...values],
            });
        },
        [request],
    );

    return useMemo(
        () => ({
            loaded: pins !== null,
            at: (path: string) => pinnedAt(pins, path),
            set,
        }),
        [pins, set],
    );
}

/** Shares a panel's pins with every pill on it. */
export function ViewPinsProvider(props: {
    pins: ViewPins;
    children: ReactNode;
}): React.JSX.Element {
    return (
        <ViewPinsContext.Provider value={props.pins}>
            {props.children}
        </ViewPinsContext.Provider>
    );
}

/** The panel's pins; null on a panel that keeps none. */
export function useViewPins(): ViewPins | null {
    return useContext(ViewPinsContext);
}

/** A single pick that starts at its pin, and the pin its pill keeps. */
export interface PinnedPick {
    /** The value picked; where it rests until something is. */
    value: string;
    /** Where it rests, and its pill's clear button goes back to. */
    resting: string;
    pick(value: string): void;
    /** For the pill; absent on a panel that keeps no pins. */
    pin: PillSelectPin<string> | undefined;
}

/**
 * A single pick of a pill kept at a UI path (#381). Until something is picked it is at its pin, or
 * at its base without one; pinning keeps the value picked, and unpinning goes back to the base.
 */
export function usePinnedPick(
    path: string,
    name: string,
    base: string,
    valid: (value: string) => boolean,
): PinnedPick {
    const pins = useViewPins();
    const [picked, setPicked] = useState<string | null>(null);
    const pinned = pins?.at(path) ?? null;
    const resting = restingPick(pinned, base, valid);
    const value = picked ?? resting;

    return {
        value,
        resting,
        pick: setPicked,
        pin:
            pins === null
                ? undefined
                : {
                      // A pin this view cannot pick is no pin here; it stays for the views that can.
                      value: resting === base ? null : resting,
                      name,
                      onPin: () => pins.set(path, [value]),
                      onUnpin: () => {
                          pins.set(path, null);
                          setPicked(null);
                      },
                  },
    };
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// How the story simulator plays a story forward and what its canvas leaves out while it runs: the
// speed, auto-resume and the lenses (#505). Per person, a viewing habit, kept in the user state.
//
// Until 0.6.0 the story graph kept the three in its webview's own storage, each as a string.
// `simulationFromLegacy` reads those, so they are carried over once.

import type { SimulationViewDo } from "../protocol/dataObjects";
import { asRecord, boolean_ } from "./storedValue";

/**
 * How fast play runs: `step` sends one tick per press and runs no timer; `custom` ticks at
 * `ticksPerSecond`. A stop of the speed slider, one ordered axis.
 */
export interface SimPace {
    mode: "step" | "custom";
    ticksPerSecond: number;
}

/** Rates a slider can land on: step, then doubling up to the engine's own 30 Hz. */
export const PACE_RATES = [1, 2, 4, 8, 15, 30] as const;

export const DEFAULT_PACE: SimPace = { mode: "custom", ticksPerSecond: 1 };

export function nearestRate(tps: number): (typeof PACE_RATES)[number] {
    return PACE_RATES.reduce(
        (best, rate) =>
            Math.abs(rate - tps) < Math.abs(best - tps) ? rate : best,
        PACE_RATES[0],
    );
}

/** The three canvas lenses: each shows one slice of the running story. */
export interface SimLenses {
    /** Dim every edge and node the story has not run through. */
    activeOnly: boolean;
    /** Take the flow tints off the edges. */
    hideFlow: boolean;
    /** Take the script states off the canvas. */
    hideLua: boolean;
}

/**
 * The path taken is what a simulation view is FOR, so the active-path lens is on until the reader
 * takes it off; the flow tints and the script states are on for the same reason.
 */
export const DEFAULT_LENSES: SimLenses = {
    activeOnly: true,
    hideFlow: false,
    hideLua: false,
};

/** What the simulator keeps for the person. */
export interface SimulationView {
    pace: SimPace;
    /** On unless turned off: an answer is usually given to get the story moving. */
    autoResume: boolean;
    lenses: SimLenses;
}

/** The three values as the webview stored them, each a string or absent. */
export interface LegacySimulation {
    pace: string | null;
    autoResume: string | null;
    lenses: string | null;
}

/**
 * A stored pace, or the default when the stored shape is not one. The old three-mode pace
 * migrates: pulse ran the 1000 ms interval, so it is 1/s; a rate between stops takes the nearest.
 */
export function paceFrom(value: unknown): SimPace {
    const { mode, ticksPerSecond } = asRecord(value);
    if (mode === "pulse") {
        return { mode: "custom", ticksPerSecond: 1 };
    }
    if (mode !== "step" && mode !== "custom") {
        return DEFAULT_PACE;
    }
    const tps = Number(ticksPerSecond);
    return {
        mode,
        ticksPerSecond:
            tps > 0 ? nearestRate(tps) : DEFAULT_PACE.ticksPerSecond,
    };
}

function lensesFrom(value: unknown): SimLenses {
    const stored = asRecord(value);
    return {
        activeOnly: boolean_(stored.activeOnly, DEFAULT_LENSES.activeOnly),
        hideFlow: boolean_(stored.hideFlow, DEFAULT_LENSES.hideFlow),
        hideLua: boolean_(stored.hideLua, DEFAULT_LENSES.hideLua),
    };
}

/** A view as a panel sends it, trusting nothing. */
export function simulationViewFrom(value: unknown): SimulationView {
    const { pace, autoResume, lenses } = asRecord(value);
    return {
        pace: paceFrom(pace),
        autoResume: boolean_(autoResume, true),
        lenses: lensesFrom(lenses),
    };
}

/** The view a stored data object holds; the defaults for what it lacks. */
export function simulationFromStored(value: unknown): SimulationView {
    const stored = asRecord(value);
    return {
        pace: paceFrom({
            mode: stored.pace,
            ticksPerSecond: stored.ticksPerSecond,
        }),
        autoResume: boolean_(stored.autoResume, true),
        lenses: lensesFrom(stored),
    };
}

/** A view in the fields it is stored in. */
export function simulationToStored(
    view: SimulationView,
): Omit<SimulationViewDo, "_type" | "_typeVersion"> {
    return {
        pace: view.pace.mode,
        ticksPerSecond: view.pace.ticksPerSecond,
        autoResume: view.autoResume,
        ...lensesFrom(view.lenses),
    };
}

/** The view the webview's old strings hold. A broken one costs its own value and no other. */
export function simulationFromLegacy(old: unknown): SimulationView {
    const { pace, autoResume, lenses } = asRecord(old);
    return {
        pace: paceFrom(parsed(pace)),
        autoResume: autoResume !== "false",
        lenses: lensesFrom(parsed(lenses)),
    };
}

function parsed(raw: unknown): unknown {
    if (typeof raw !== "string") {
        return undefined;
    }
    try {
        return JSON.parse(raw);
    } catch {
        return undefined; // not JSON: the default stands
    }
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The story graph's filters as the view holds them, whether they are filtering at all - what turns
// the filter plate's icon into the reset - and where its pills rest: at the picks pinned for the
// project (#381), or at nothing.

import type { GraphFilters } from "../../protocol/story";
import { type SearchMode } from "../shared/searchPattern";
import { restingPick } from "../shared/viewPins";
import { type PathDirection } from "./pathDirection";

/**
 * The complete filter state this view holds.
 *
 * Distinct from the protocol's GraphFilters, whose every field is optional: that one describes
 * what gets sent, and "no branch filter" travels as an absent field. Here every filter always has
 * a value, because every filter always has a control showing it.
 */
export interface FilterState {
    nameFilter: string;
    /** How `nameFilter` is read, as the filter plate's field shows it. Not a filter: the reset keeps it. */
    nameFilterMode: SearchMode;
    branch: string;
    lifecycle: string;
    reachableFrom: string;
    /** Which way `reachableFrom` reaches - see pathDirection. Only meaningful with an event to anchor it. */
    reachableDirection: PathDirection;
    /** Active_Plot or Suspended_Plot, as the faction manifest registers the thread. */
    plotState: string;
}

/** No filter at all; the name is read as text. */
export const EMPTY_FILTERS: FilterState = {
    nameFilter: "",
    nameFilterMode: "text",
    branch: "",
    lifecycle: "",
    reachableFrom: "",
    reachableDirection: "Downstream",
    plotState: "",
};

/** The UI paths the plate's pills keep their pins under. */
export const GRAPH_PIN_PATHS = {
    branch: "storyGraph/searchPlate/branch",
    lifecycle: "storyGraph/searchPlate/lifecycle",
    plotState: "storyGraph/searchPlate/plotState",
} as const;

/** A filter whose pill keeps a pin. */
export type PinnedGraphFilter = keyof typeof GRAPH_PIN_PATHS;

/** Where each pinned filter rests. */
export type GraphFilterRest = Record<PinnedGraphFilter, string>;

/**
 * Where each pill rests: at its pin where this graph has the value pinned - a branch is one story's -
 * and at nothing otherwise, the pin kept for the graphs that have it.
 */
export function restingGraphFilters(
    pinned: (path: string) => string[] | null,
    options: Record<PinnedGraphFilter, readonly string[]>,
): GraphFilterRest {
    const rest = (filter: PinnedGraphFilter): string =>
        restingPick(pinned(GRAPH_PIN_PATHS[filter]), "", (value) =>
            options[filter].includes(value),
        );
    return {
        branch: rest("branch"),
        lifecycle: rest("lifecycle"),
        plotState: rest("plotState"),
    };
}

/**
 * Whether the filters are away from where they rest - what the plate's reset acts on.
 *
 * Reads the protocol's shape, where every field is optional, rather than the webview's own state
 * type where all of them are required strings - the panel is entitled to send a subset. The mode a
 * pattern is read in is not a filter: it narrows nothing without a pattern, and the reset keeps it.
 */
export function awayFromRest(
    filters: GraphFilters,
    resting: GraphFilterRest,
): boolean {
    return (
        (filters.nameFilter ?? "") !== "" ||
        (filters.reachableFrom ?? "") !== "" ||
        (filters.branch ?? "") !== resting.branch ||
        (filters.lifecycle ?? "") !== resting.lifecycle ||
        (filters.plotState ?? "") !== resting.plotState
    );
}

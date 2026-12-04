// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The story graph's event filter: the search plate, on the canvas's lower right corner.
//
// It was a field and three selects in the dock's foot, with a clear button among the view tools.
// It filters the canvas, so it stands on the canvas as every search stands on what it filters. The
// field holds the three ways of reading a pattern, which the server applies; the branch, the
// lifecycle and the plot state are pills on the line above the field; the filter icon clears all
// four. Closing the field leaves them in force.
//
// Each pill keeps a pin (#381): a pick pinned for the project is where every graph starts that has
// the value, and the pill's clear button and the reset go back to it.

import * as l10n from "@vscode/l10n";
import { useState } from "react";

import { PillSelect } from "../shared/PillSelect";
import { SearchPlate } from "../shared/SearchPlate";
import { compileMatcher, type SearchMode } from "../shared/searchPattern";
import { type ViewPins } from "../shared/viewPins";
import {
    awayFromRest,
    GRAPH_PIN_PATHS,
    type GraphFilterRest,
    type PinnedGraphFilter,
} from "./graphFilters";

/** The filters the plate sets, as the graph view holds them. */
export interface GraphFilterValues {
    nameFilter: string;
    nameFilterMode: SearchMode;
    branch: string;
    lifecycle: string;
    plotState: string;
    reachableFrom: string;
}

export interface GraphFilterPlateProps {
    filters: GraphFilterValues;
    /**
     * The pattern as typed. The field shows it at once; only the APPLIED filter waits for typing to
     * settle - each one costs a server request and a full rebuild (#131).
     */
    draft: string;
    onDraft: (draft: string) => void;
    onFilter: (patch: Partial<GraphFilterValues>) => void;
    /** Takes every filter but the mode back to where it rests. */
    onReset: () => void;
    /** Where the pinned filters rest: at their pins, or at nothing. */
    resting: GraphFilterRest;
    /** The panel's pins; null where it keeps none. */
    pins: ViewPins | null;
    branches: readonly string[];
    lifecycles: readonly string[];
    plotStates: readonly string[];
}

export function GraphFilterPlate(
    props: GraphFilterPlateProps,
): React.JSX.Element {
    const [open, setOpen] = useState(false);
    const { filters } = props;

    // The draft rather than the applied filter, so the reset wakes with the first letter rather
    // than with the fetch it is waiting on.
    const filtered = awayFromRest(
        { ...filters, nameFilter: props.draft },
        props.resting,
    );
    const { pins } = props;

    const pill = (
        filter: PinnedGraphFilter,
        icon: "branch" | "lifecycle" | "plotState",
        any: string,
        values: readonly string[],
        name: string,
    ): React.JSX.Element => {
        const value = filters[filter];
        const pick = (picked: string): void =>
            props.onFilter({ [filter]: picked });
        return (
            <PillSelect
                icon={icon}
                value={value}
                shown={value === "" ? any : value}
                options={[
                    { value: "", label: any },
                    ...values.map((v) => ({ value: v, label: v })),
                ]}
                title={l10n.t("{0} - {1}", name, value === "" ? any : value)}
                clear={{
                    label: l10n.t("Clear the filter - {0}", name),
                    resting: "",
                }}
                pin={
                    pins === null
                        ? undefined
                        : {
                              // A pin this graph cannot pick is no pin here; it stays for the graphs that can.
                              value: props.resting[filter] || null,
                              name,
                              onPin: () =>
                                  pins.set(GRAPH_PIN_PATHS[filter], [value]),
                              onUnpin: () => {
                                  pins.set(GRAPH_PIN_PATHS[filter], null);
                                  pick("");
                              },
                          }
                }
                onPick={pick}
            />
        );
    };

    return (
        <SearchPlate
            open={open}
            pattern={props.draft}
            mode={filters.nameFilterMode}
            filtered={filtered}
            // Compiled here as well as on the server, to say why a regular expression finds nothing.
            error={compileMatcher(props.draft, filters.nameFilterMode).error}
            placeholder={l10n.t("Filter event names")}
            onPattern={props.onDraft}
            onMode={(nameFilterMode) => props.onFilter({ nameFilterMode })}
            onOpen={setOpen}
            onReset={props.onReset}
            variant="placed"
            memoKey="storyGraph.searchPlate"
            pills={
                <>
                    {pill(
                        "branch",
                        "branch",
                        l10n.t("All branches"),
                        props.branches,
                        l10n.t("Branch"),
                    )}
                    {pill(
                        "lifecycle",
                        "lifecycle",
                        l10n.t("Any lifecycle"),
                        props.lifecycles,
                        l10n.t("Lifecycle"),
                    )}
                    {pill(
                        "plotState",
                        "plotState",
                        l10n.t("Any plot state"),
                        props.plotStates,
                        l10n.t("Plot state"),
                    )}
                </>
            }
        />
    );
}

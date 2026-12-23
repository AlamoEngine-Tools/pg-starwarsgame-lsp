// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    awayFromRest,
    GRAPH_PIN_PATHS,
    restingGraphFilters,
} from "./graphFilters";

const none = {
    nameFilter: "",
    branch: "",
    lifecycle: "",
    reachableFrom: "",
    plotState: "",
};

describe("awayFromRest, with nothing pinned", () => {
    const nothing = { branch: "", lifecycle: "", plotState: "" };

    it("is false with nothing set", () => {
        assert.equal(awayFromRest(none, nothing), false);
    });

    it("is true as soon as any one of them is set", () => {
        for (const filters of [
            { ...none, nameFilter: "destroy" },
            { ...none, branch: "Empire" },
            { ...none, lifecycle: "Armed" },
            { ...none, reachableFrom: "Event_01" },
            // A plot's registration state - Active_Plot or Suspended_Plot in the faction's
            // manifest - which is a different question from an event's lifecycle.
            { ...none, plotState: "Suspended" },
        ]) {
            assert.equal(
                awayFromRest(filters, nothing),
                true,
                JSON.stringify(filters),
            );
        }
    });

    /** The mode narrows nothing without a pattern, and the reset keeps it. */
    it("does not count the mode a pattern is read in", () => {
        assert.equal(
            awayFromRest({ ...none, nameFilterMode: "regex" }, nothing),
            false,
        );
    });

    it("treats an absent field as unset, since the protocol makes every one optional", () => {
        assert.equal(awayFromRest({}, nothing), false);
    });
});

describe("the filter pins (#381)", () => {
    const options = {
        branch: ["Rebel_Branch", "Empire_Branch"],
        lifecycle: ["Inactive", "Armed"],
        plotState: ["Active", "Suspended"],
    };
    const pins: Record<string, string[]> = {
        [GRAPH_PIN_PATHS.branch]: ["Empire_Branch"],
        [GRAPH_PIN_PATHS.plotState]: ["Suspended"],
    };
    const at = (path: string): string[] | null => pins[path] ?? null;

    it("keeps each pill's pin under a path of its own", () => {
        assert.deepEqual(GRAPH_PIN_PATHS, {
            branch: "storyGraph/searchPlate/branch",
            lifecycle: "storyGraph/searchPlate/lifecycle",
            plotState: "storyGraph/searchPlate/plotState",
        });
    });

    it("rests each pill at its pin, and at nothing without one", () => {
        assert.deepEqual(restingGraphFilters(at, options), {
            branch: "Empire_Branch",
            lifecycle: "",
            plotState: "Suspended",
        });
    });

    it("rests at nothing where the graph has no such branch, keeping the pin for the graphs that do", () => {
        assert.equal(
            restingGraphFilters(at, { ...options, branch: ["Rebel_Branch"] })
                .branch,
            "",
        );
    });

    it("leaves the reset nothing to do at the pins, and something anywhere else", () => {
        const rest = restingGraphFilters(at, options);
        const atRest = { ...none, ...rest };

        assert.equal(awayFromRest(atRest, rest), false);
        assert.equal(awayFromRest({ ...atRest, branch: "" }, rest), true);
        assert.equal(awayFromRest({ ...atRest, nameFilter: "x" }, rest), true);
        assert.equal(
            awayFromRest({ ...atRest, reachableFrom: "Event_1" }, rest),
            true,
        );
    });
});

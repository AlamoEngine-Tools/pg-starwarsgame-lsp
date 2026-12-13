// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    DEFAULT_LENSES,
    DEFAULT_PACE,
    paceFrom,
    simulationFromLegacy,
    simulationFromStored,
    simulationToStored,
    simulationViewFrom,
} from "./simulationView";

const DEFAULTS = {
    pace: DEFAULT_PACE,
    autoResume: true,
    lenses: DEFAULT_LENSES,
};

describe("paceFrom", () => {
    it("reads a stored pace and falls back on garbage", () => {
        assert.deepEqual(paceFrom({ mode: "custom", ticksPerSecond: 8 }), {
            mode: "custom",
            ticksPerSecond: 8,
        });
        assert.deepEqual(paceFrom({ mode: "step", ticksPerSecond: 4 }), {
            mode: "step",
            ticksPerSecond: 4,
        });
        assert.deepEqual(paceFrom({ mode: "fast" }), DEFAULT_PACE);
        assert.deepEqual(paceFrom("nonsense"), DEFAULT_PACE);
    });

    /** Pulse and custom at 1/s ran the same 1000 ms interval: one stop, not two controls. */
    it("folds a stored pulse into 1 tick per second", () => {
        assert.deepEqual(paceFrom({ mode: "pulse", ticksPerSecond: 4 }), {
            mode: "custom",
            ticksPerSecond: 1,
        });
    });

    it("moves a stored rate between stops to the nearest stop", () => {
        for (const [stored, stop] of [
            [5, 4],
            [20, 15],
            [29, 30],
        ]) {
            assert.equal(
                paceFrom({ mode: "custom", ticksPerSecond: stored })
                    .ticksPerSecond,
                stop,
            );
        }
    });
});

describe("the simulation view", () => {
    it("comes back from the fields it is stored in", () => {
        const view = {
            pace: { mode: "step" as const, ticksPerSecond: 4 },
            autoResume: false,
            lenses: { activeOnly: false, hideFlow: true, hideLua: true },
        };
        assert.deepEqual(simulationToStored(view), {
            pace: "step",
            ticksPerSecond: 4,
            autoResume: false,
            activeOnly: false,
            hideFlow: true,
            hideLua: true,
        });
        assert.deepEqual(simulationFromStored(simulationToStored(view)), view);
        assert.deepEqual(simulationViewFrom(view), view);
    });

    it("is the defaults where nothing is stored, or what is stored is not one", () => {
        assert.deepEqual(simulationFromStored(undefined), DEFAULTS);
        assert.deepEqual(
            simulationFromStored({ pace: 3, autoResume: "x" }),
            DEFAULTS,
        );
        assert.deepEqual(simulationViewFrom(null), DEFAULTS);
    });
});

describe("the old simulation values", () => {
    it("are read from the strings the webview kept", () => {
        assert.deepEqual(
            simulationFromLegacy({
                pace: '{"mode":"custom","ticksPerSecond":8}',
                autoResume: "false",
                lenses: '{"activeOnly":false,"hideFlow":true,"hideLua":false}',
            }),
            {
                pace: { mode: "custom", ticksPerSecond: 8 },
                autoResume: false,
                lenses: { activeOnly: false, hideFlow: true, hideLua: false },
            },
        );
    });

    it("cost only the broken one its value", () => {
        assert.deepEqual(
            simulationFromLegacy({
                pace: "{not json",
                autoResume: "false",
                lenses: '{"hideFlow":true}',
            }),
            {
                pace: DEFAULT_PACE,
                autoResume: false,
                lenses: { ...DEFAULT_LENSES, hideFlow: true },
            },
        );
        assert.deepEqual(
            simulationFromLegacy({
                pace: null,
                autoResume: null,
                lenses: "[]",
            }),
            DEFAULTS,
        );
    });
});

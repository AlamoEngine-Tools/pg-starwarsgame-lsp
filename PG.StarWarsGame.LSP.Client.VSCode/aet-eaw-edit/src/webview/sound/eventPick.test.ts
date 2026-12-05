// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { pickPlay, START } from "./eventPick";

/** A generator that answers the given fractions in turn. */
function draws(...values: number[]): () => number {
    let i = 0;
    return () => values[i++ % values.length];
}

describe("an SFX event's pick (#499, measured in the 2024 engine)", () => {
    it("draws one sample of each list at random, each list on its own, repeats allowed", () => {
        const lists = { pre: 2, main: 4, post: 3, sequential: false };
        const first = pickPlay(lists, START, draws(0.6, 0.99, 0));
        assert.deepEqual(first.pick, { pre: 1, main: 3, post: 0 });
        // Nothing is remembered: the same draws give the same samples again.
        assert.deepEqual(first.positions, START);
        assert.deepEqual(
            pickPlay(lists, first.positions, draws(0.6, 0.99, 0)).pick,
            first.pick,
        );
    });

    it("skips a list that is empty", () => {
        assert.deepEqual(
            pickPlay(
                { pre: 0, main: 2, post: 0, sequential: false },
                START,
                draws(0.5),
            ).pick,
            { pre: null, main: 1, post: null },
        );
        assert.deepEqual(
            pickPlay(
                { pre: 0, main: 0, post: 0, sequential: true },
                START,
                draws(0),
            ).pick,
            { pre: null, main: null, post: null },
        );
    });

    it("plays the samples in turn when sequential, wrapping at the end", () => {
        const lists = { pre: 0, main: 3, post: 0, sequential: true };
        let positions = START;
        const played: (number | null)[] = [];
        for (let i = 0; i < 4; i++) {
            const next = pickPlay(lists, positions, draws(0.9));
            played.push(next.pick.main);
            positions = next.positions;
        }
        assert.deepEqual(played, [0, 1, 2, 0]);
    });

    it("steps a pre or post list as long as the primary one with it, a tuple; another length on its own", () => {
        const lists = { pre: 3, main: 3, post: 2, sequential: true };
        let positions = { pre: 2, main: 1, post: 0 };
        const picks = [];
        for (let i = 0; i < 3; i++) {
            const next = pickPlay(lists, positions, draws(0.9));
            picks.push(next.pick);
            positions = next.positions;
        }
        assert.deepEqual(picks, [
            { pre: 1, main: 1, post: 0 },
            { pre: 2, main: 2, post: 1 },
            { pre: 0, main: 0, post: 0 },
        ]);
    });
});

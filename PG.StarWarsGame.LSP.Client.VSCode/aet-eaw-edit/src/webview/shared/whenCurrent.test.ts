// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { whenCurrent } from "./whenCurrent";

/** A promise a test settles by hand. */
function pending<T>(): { promise: Promise<T>; settle: (value: T) => void } {
    let settle: (value: T) => void = () => undefined;
    const promise = new Promise<T>((resolve) => {
        settle = resolve;
    });
    return { promise, settle };
}

/**
 * The Mod Browser asks for an outline's lists again whenever the index changes. An answer to that
 * question that arrived after another outline was picked used to be applied to the new outline: the
 * rail showed one outline's lists and the page another's first list.
 */
describe("an answer that is only wanted while the question stands", () => {
    it("is applied when it arrives while it is still wanted", async () => {
        const answer = pending<string>();
        const applied: string[] = [];
        whenCurrent(answer.promise, (value) => applied.push(value));

        answer.settle("game data");
        await answer.promise;

        assert.deepEqual(applied, ["game data"]);
    });

    it("is dropped when the question was withdrawn before it arrived", async () => {
        const answer = pending<string>();
        const applied: string[] = [];
        const withdraw = whenCurrent(answer.promise, (value) =>
            applied.push(value),
        );

        withdraw();
        answer.settle("game data");
        await answer.promise;
        // One more turn, for the handler chained on the promise.
        await Promise.resolve();

        assert.deepEqual(applied, []);
    });
});

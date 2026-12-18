// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LatestRequest } from "./latestRequest";

/** An answer the test lets arrive when it chooses. */
function later<T>(): { promise: Promise<T>; arrive: (value: T) => void } {
    let arrive: (value: T) => void = () => undefined;
    const promise = new Promise<T>((resolve) => (arrive = resolve));
    return { promise, arrive };
}

/**
 * The model preview, the story graph and the encyclopedia showed whichever answer arrived last, not
 * the answer to what was asked last: an older scene arriving late replaced a newer one.
 */
describe("the latest of a run of requests", () => {
    it("drops an older answer that arrives after a newer one", async () => {
        const latest = new LatestRequest();
        const shown: string[] = [];
        const show = async (answer: Promise<string>): Promise<void> => {
            const current = latest.begin();
            const value = await answer;
            if (current()) {
                shown.push(value);
            }
        };
        const older = later<string>();
        const newer = later<string>();

        const first = show(older.promise);
        const second = show(newer.promise);
        newer.arrive("newer");
        await second;
        older.arrive("older");
        await first;

        assert.deepEqual(shown, ["newer"]);
    });

    it("keeps the answer of a request no newer one followed", async () => {
        const latest = new LatestRequest();
        const current = latest.begin();
        await Promise.resolve();
        assert.equal(current(), true);
    });
});

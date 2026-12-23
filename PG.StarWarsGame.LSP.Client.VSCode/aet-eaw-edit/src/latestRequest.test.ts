// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LatestRequest, LatestRequests } from "./latestRequest";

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

/**
 * A localisation page of the Mod Browser opens its grid after a wait. Closed during the wait, the
 * grid was made anyway and never let go; opened again during it, the first grid was never let go.
 */
describe("the latest open of each page", () => {
    it("drops an open whose page was closed while it waited", () => {
        const opens = new LatestRequests();
        const current = opens.begin("text");
        opens.cancel("text");
        assert.equal(current(), false);
    });

    it("drops the first open of a page opened again while it waited", () => {
        const opens = new LatestRequests();
        const first = opens.begin("text");
        const second = opens.begin("text");
        assert.equal(first(), false);
        assert.equal(second(), true);
    });

    it("keeps another page's open when one page closes", () => {
        const opens = new LatestRequests();
        const text = opens.begin("text");
        opens.cancel("credits");
        assert.equal(text(), true);
    });

    // The panel closes with every page in it.
    it("drops every open when all are cancelled, and takes the next", () => {
        const opens = new LatestRequests();
        const text = opens.begin("text");
        const credits = opens.begin("credits");
        opens.cancelAll();
        assert.deepEqual([text(), credits()], [false, false]);
        assert.equal(opens.begin("text")(), true);
    });
});

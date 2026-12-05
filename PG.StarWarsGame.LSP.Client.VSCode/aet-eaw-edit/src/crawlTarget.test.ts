// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { CrawlTarget } from "./crawlTarget";

function target(): { said: boolean[]; crawl: CrawlTarget } {
    const said: boolean[] = [];
    return {
        said,
        crawl: new CrawlTarget((available) => said.push(available)),
    };
}

function grid(): { asked: boolean[]; requestCrawl(fullScreen: boolean): void } {
    const asked: boolean[] = [];
    return { asked, requestCrawl: (fullScreen) => asked.push(fullScreen) };
}

describe("the credits grid a crawl command applies to", () => {
    it("is the one of the tab in front", () => {
        const { crawl } = target();
        const credits = grid();
        crawl.front({}, credits);

        crawl.request(true);
        crawl.request(false);

        assert.deepEqual(credits.asked, [true, false]);
    });

    it("follows the tab that comes to the front", () => {
        const { crawl } = target();
        const first = grid();
        const second = grid();
        crawl.front({}, first);
        crawl.front({}, second);

        crawl.request(false);

        assert.deepEqual(first.asked, []);
        assert.deepEqual(second.asked, [false]);
    });

    it("is none while the tab in front shows no credits", () => {
        const { crawl, said } = target();
        const credits = grid();
        crawl.front({}, credits);
        crawl.front({}, null);

        crawl.request(true);

        assert.deepEqual(credits.asked, []);
        assert.deepEqual(said, [true, false]);
    });

    it("is what the tab in front comes to show", () => {
        const { crawl, said } = target();
        const tab = {};
        const credits = grid();
        crawl.front(tab, null);
        crawl.shows(tab, credits);

        crawl.request(true);
        assert.deepEqual(credits.asked, [true]);

        crawl.shows(tab, null);
        crawl.request(true);
        assert.deepEqual(credits.asked, [true]);
        assert.deepEqual(said, [true, false]);
    });

    it("is not changed by what a tab behind shows", () => {
        const { crawl, said } = target();
        const behind = {};
        const inFront = grid();
        const other = grid();
        crawl.front({}, inFront);

        crawl.shows(behind, other);
        crawl.request(false);
        crawl.shows(behind, null);
        crawl.request(true);

        assert.deepEqual(inFront.asked, [false, true]);
        assert.deepEqual(other.asked, []);
        assert.deepEqual(said, [true]);
    });

    it("goes with the tab in front when that closes, and stays when another does", () => {
        const { crawl, said } = target();
        const tab = {};
        const credits = grid();
        crawl.front(tab, credits);

        crawl.closed({});
        crawl.request(false);
        assert.deepEqual(credits.asked, [false]);

        crawl.closed(tab);
        crawl.request(false);
        assert.deepEqual(credits.asked, [false]);
        assert.deepEqual(said, [true, false]);
    });

    it("is announced only when whether there is one changes", () => {
        const { crawl, said } = target();
        crawl.front({}, null);
        crawl.front({}, grid());
        crawl.front({}, grid());

        assert.deepEqual(said, [true]);
    });
});

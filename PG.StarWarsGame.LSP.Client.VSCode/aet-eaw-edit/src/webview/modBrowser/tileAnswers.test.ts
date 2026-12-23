// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type {
    GetSymbolPreviewTileResult,
    PreviewTile,
} from "../../protocol/modBrowser";
import { askTile, settledTile } from "./tileAnswers";

const PENDING: PreviewTile = {
    kind: "problems",
    id: "problems",
    state: "pending",
    x: 0,
    y: 0,
    width: 2,
    height: 2,
};

const FILLED: GetSymbolPreviewTileResult = {
    tile: { kind: "problems", count: 0, x: 0, y: 0, width: 0, height: 0 },
};

/** A loader that answers at once and notes every tile it is asked for. */
function loader(): {
    asked: string[];
    load: (id: string) => Promise<GetSymbolPreviewTileResult | null>;
} {
    const asked: string[] = [];
    return {
        asked,
        load: (id) => {
            asked.push(id);
            return Promise.resolve(FILLED);
        },
    };
}

describe("a page's pending tiles", () => {
    it("asks for a tile once per page, however often it is drawn", async () => {
        const page = [PENDING];
        const { asked, load } = loader();
        const first = askTile(page, "problems", load);
        assert.equal(askTile(page, "problems", load), first);
        assert.deepEqual(asked, ["problems"]);
        await first.answer;
        assert.deepEqual(settledTile(page, "problems"), { value: FILLED });
    });

    it("asks again for a new page of the entry", () => {
        const { asked, load } = loader();
        askTile([PENDING], "problems", load);
        askTile([PENDING], "problems", load);
        assert.deepEqual(asked, ["problems", "problems"]);
    });

    it("holds no answer before it has come, and keeps one that never came", async () => {
        const page = [PENDING];
        const asked = askTile(page, "problems", () => Promise.resolve(null));
        assert.equal(settledTile(page, "problems"), undefined);
        await asked.answer;
        assert.deepEqual(settledTile(page, "problems"), { value: null });
    });
});

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import {
    CREDITS_SEARCH_IN_PIN,
    LocSearchPlate,
    TRANSLATIONS_SEARCH_IN_PIN,
} from "./LocSearchPlate";

function plate(scope: string, pinned: string | null | undefined): string {
    return renderToStaticMarkup(
        <LocSearchPlate
            memoKey="test.searchPlate"
            filter=""
            onFilter={() => undefined}
            mode="text"
            onMode={() => undefined}
            scope={scope}
            resting={pinned ?? "all"}
            onScope={() => undefined}
            languages={["ENGLISH", "GERMAN"]}
            keyScopeLabel="Key only"
            placeholders={{ text: "", wildcard: "", regex: "" }}
            pin={
                pinned === undefined
                    ? undefined
                    : {
                          value: pinned,
                          name: "Search in",
                          onPin: () => undefined,
                          onUnpin: () => undefined,
                      }
            }
        />,
    );
}

describe("LocSearchPlate's Search in pin (#381)", () => {
    it("keeps each editor's pin under a path of its own", () => {
        assert.equal(
            TRANSLATIONS_SEARCH_IN_PIN,
            "modBrowser/translations/searchPlate/searchIn",
        );
        assert.equal(
            CREDITS_SEARCH_IN_PIN,
            "modBrowser/credits/searchPlate/searchIn",
        );
    });

    // The plate is drawn closed, its pills with it; the pill's pin row is PillSelect's to test.
    /** The plate's reset, which clears every filter: live while the search is away from its rest. */
    const reset = (html: string): string =>
        /<button[^>]*search-plate-reset[^>]*>/.exec(html)?.[0] ?? "";

    it("has nothing to reset at the pin", () => {
        assert.match(reset(plate("GERMAN", "GERMAN")), /disabled=""/);
    });

    it("resets a scope away from the pin, every column included", () => {
        assert.doesNotMatch(reset(plate("all", "GERMAN")), /disabled=""/);
        assert.doesNotMatch(reset(plate("ENGLISH", "GERMAN")), /disabled=""/);
    });

    it("rests at every column without a pin", () => {
        assert.match(reset(plate("all", null)), /disabled=""/);
        assert.doesNotMatch(reset(plate("GERMAN", null)), /disabled=""/);
    });
});

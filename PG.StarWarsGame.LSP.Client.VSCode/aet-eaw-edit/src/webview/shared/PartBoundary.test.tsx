// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import { PartBoundary } from "./PartBoundary";

/**
 * A part that threw took the whole page down with it: a tile that could not be drawn left a blank
 * page, and with it the tree and the tabs that lead away from the tile. The part says so in its own
 * place, and the page around it stays.
 */
describe("a part that failed", () => {
    const failed = (): string => {
        const boundary = new PartBoundary({ part: "Problems", children: null });
        boundary.state = PartBoundary.getDerivedStateFromError(
            new TypeError(
                "Cannot read properties of undefined (reading 'tiles')",
            ),
        );
        return renderToStaticMarkup(<>{boundary.render()}</>);
    };

    it("says that it failed, in its own place", () => {
        assert.match(failed(), /class="part-failed"[^>]*role="alert"/);
        assert.match(failed(), />This part failed</);
    });

    it("shows the error", () => {
        assert.match(
            failed(),
            /Cannot read properties of undefined \(reading &#x27;tiles&#x27;\)/,
        );
    });

    it("offers to draw it again", () => {
        assert.match(failed(), /<button[^>]*>Reload<\/button>/);
    });

    it("draws what it holds while nothing failed", () => {
        assert.equal(
            renderToStaticMarkup(
                <PartBoundary part="Problems">
                    <span>rows</span>
                </PartBoundary>,
            ),
            "<span>rows</span>",
        );
    });
});

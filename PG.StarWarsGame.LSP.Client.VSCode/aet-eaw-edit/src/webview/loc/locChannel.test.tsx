// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { LocChannelContext, useLocChannel } from "./locChannel";
import type { LocChannel } from "./pageChannel";

const heard: unknown[] = [];
const channel: LocChannel = {
    post: (message) => heard.push(message),
    listen: () => () => undefined,
};

function Grid(): React.JSX.Element {
    useLocChannel().post({ type: "ready" });
    return <table />;
}

describe("a grid's channel", () => {
    it("is the one its page provides", () => {
        renderToStaticMarkup(
            <LocChannelContext.Provider value={channel}>
                <Grid />
            </LocChannelContext.Provider>,
        );

        assert.deepEqual(heard, [{ type: "ready" }]);
    });

    it("is missing without a page, and the grid says so", () => {
        assert.throws(
            () => renderToStaticMarkup(<Grid />),
            /outside a localisation page/,
        );
    });
});

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Transport } from "../shared/vscodeApi";
import { directChannel, pageChannel } from "./pageChannel";

/** A transport that keeps what was posted and lets a test speak as the host. */
function fakeTransport(): {
    transport: Transport;
    posted: unknown[];
    fromHost: (message: unknown) => void;
    listeners: () => number;
} {
    const posted: unknown[] = [];
    const handlers = new Set<(message: unknown) => void>();
    return {
        transport: {
            post: (message) => posted.push(message),
            listen(handler) {
                handlers.add(handler);
                return () => handlers.delete(handler);
            },
        },
        posted,
        fromHost: (message) => handlers.forEach((handler) => handler(message)),
        listeners: () => handlers.size,
    };
}

const PAGE = "loc:D:/mod/Data/Text/mastertextfile.properties";
const OTHER = "loc:D:/mod/Data/Text/credits.csv";

/**
 * The grid as a page of the Mod Browser (#384). The Mod Browser's webview already talks to its
 * host, and a grid in it must not hear the browser's messages or answer for another page's grid:
 * its messages travel in an envelope that names the page.
 */
describe("a localisation page's channel", () => {
    it("posts in an envelope that names its page", () => {
        const { transport, posted } = fakeTransport();

        pageChannel(transport, PAGE).post({ type: "ready" });

        assert.deepEqual(posted, [
            { type: "localisation", page: PAGE, message: { type: "ready" } },
        ]);
    });

    it("hears what the host sends its page, out of the envelope", () => {
        const { transport, fromHost } = fakeTransport();
        const heard: unknown[] = [];
        pageChannel(transport, PAGE).listen((message) => heard.push(message));

        fromHost({
            type: "localisation",
            page: PAGE,
            message: { type: "invalidate", dirty: false },
        });

        assert.deepEqual(heard, [{ type: "invalidate", dirty: false }]);
    });

    it("hears neither another page's messages nor the browser's own", () => {
        const { transport, fromHost } = fakeTransport();
        const heard: unknown[] = [];
        pageChannel(transport, PAGE).listen((message) => heard.push(message));

        fromHost({
            type: "localisation",
            page: OTHER,
            message: { type: "invalidate", dirty: false },
        });
        fromHost({ type: "refresh" });
        fromHost({ type: "outline", outline: "localisation" });
        fromHost(null);
        fromHost("localisation");

        assert.deepEqual(heard, []);
    });

    it("stops hearing once it is told to", () => {
        const { transport, fromHost, listeners } = fakeTransport();
        const heard: unknown[] = [];
        const stop = pageChannel(transport, PAGE).listen((message) =>
            heard.push(message),
        );

        stop();
        fromHost({
            type: "localisation",
            page: PAGE,
            message: { type: "invalidate", dirty: false },
        });

        assert.deepEqual(heard, []);
        assert.equal(listeners(), 0);
    });
});

/** The standalone editor's webview is the grid's alone, so its messages travel as they are. */
describe("the standalone editor's channel", () => {
    it("posts and hears messages as they are", () => {
        const { transport, posted, fromHost } = fakeTransport();
        const heard: unknown[] = [];
        const channel = directChannel(transport);
        channel.listen((message) => heard.push(message));

        channel.post({ type: "ready" });
        fromHost({ type: "invalidate", dirty: true });

        assert.deepEqual(posted, [{ type: "ready" }]);
        assert.deepEqual(heard, [{ type: "invalidate", dirty: true }]);
    });
});

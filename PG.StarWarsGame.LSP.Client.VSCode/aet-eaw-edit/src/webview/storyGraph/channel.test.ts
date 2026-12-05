// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Transport } from "../shared/vscodeApi";
import { directChannel } from "./channel";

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

/**
 * The graph is a component that is handed its channel (#385). In its own webview the channel is
 * that webview's transport, with nothing added and nothing held back.
 */
describe("the standalone graph's channel", () => {
    it("is the webview's transport as it is", () => {
        const { transport, posted, fromHost } = fakeTransport();
        const channel = directChannel(transport);
        const heard: unknown[] = [];
        channel.listen((message) => heard.push(message));

        channel.post({ type: "ready" });
        fromHost({ type: "invalidate" });

        assert.deepEqual(posted, [{ type: "ready" }]);
        assert.deepEqual(heard, [{ type: "invalidate" }]);
    });

    it("stops hearing once it is unsubscribed", () => {
        const { transport, listeners } = fakeTransport();

        const stop = directChannel(transport).listen(() => undefined);
        assert.equal(listeners(), 1);
        stop();

        assert.equal(listeners(), 0);
    });
});

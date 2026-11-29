// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { StoryEditorBus, type StoryEditorHandlers } from "./bus";

/** Handlers that write every request they are handed into `log`, as `name(arguments)`. */
function recording(log: string[], tag = ""): StoryEditorHandlers {
    const note =
        (name: string) =>
        (...args: unknown[]): void => {
            log.push(`${tag}${name}(${args.join(", ")})`);
        };
    return {
        reachableFromRequested: note("reachableFromRequested"),
        openBattleRequested: note("openBattleRequested"),
        revealGalacticRequested: note("revealGalacticRequested"),
        graphDesynced: note("graphDesynced"),
        simNodePicked: note("simNodePicked"),
        status: note("status"),
        pendingChanged: note("pendingChanged"),
        previewRequested: note("previewRequested"),
    };
}

describe("StoryEditorBus", () => {
    it("hands each request to its handler with its arguments", () => {
        const log: string[] = [];
        const bus = new StoryEditorBus(recording(log));

        bus.emit("reachableFromRequested", "a#intro", "Upstream");
        bus.emit("openBattleRequested", "battle:hoth", "Hoth", true);
        bus.emit("revealGalacticRequested", "a#intro");
        bus.emit("graphDesynced");
        bus.emit("simNodePicked", "a#intro");
        bus.emit("status", "Thread is read-only");
        bus.emit("pendingChanged");
        bus.emit("previewRequested");

        assert.deepEqual(log, [
            "reachableFromRequested(a#intro, Upstream)",
            "openBattleRequested(battle:hoth, Hoth, true)",
            "revealGalacticRequested(a#intro)",
            "graphDesynced()",
            "simNodePicked(a#intro)",
            "status(Thread is read-only)",
            "pendingChanged()",
            "previewRequested()",
        ]);
    });

    it("calls the handlers bound last", () => {
        const log: string[] = [];
        const bus = new StoryEditorBus(recording(log, "first:"));

        bus.bind(recording(log, "second:"));
        bus.emit("graphDesynced");

        assert.deepEqual(log, ["second:graphDesynced()"]);
    });

    it("drops a request after the page detached", () => {
        const log: string[] = [];
        const bus = new StoryEditorBus(recording(log));
        bus.emit("pendingChanged");

        bus.detach();
        bus.emit("pendingChanged");
        bus.emit("status", "late");

        assert.deepEqual(log, ["pendingChanged()"]);
    });

    it("answers again once handlers are bound after a detach", () => {
        const log: string[] = [];
        const bus = new StoryEditorBus(recording(log, "first:"));
        bus.detach();

        bus.bind(recording(log, "second:"));
        bus.emit("simNodePicked", "a#intro");

        assert.deepEqual(log, ["second:simNodePicked(a#intro)"]);
    });

    // Held by the type check, not by the run: a page that leaves a handler out, or a caller that
    // leaves an argument out, does not compile. The body is compiled and never called.
    it("does not type-check without every handler or every argument", () => {
        const compiledOnly = (): void => {
            const { status, ...withoutStatus } = recording([]);

            // @ts-expect-error - the status handler is missing
            const bus = new StoryEditorBus(withoutStatus);
            // @ts-expect-error - the node id is missing
            bus.emit("simNodePicked");
            // @ts-expect-error - no such request
            bus.emit("nodePicked", "a#intro");
        };

        assert.equal(typeof compiledOnly, "function");
    });
});

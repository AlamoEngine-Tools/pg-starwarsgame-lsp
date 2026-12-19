// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ReadyGate } from "./readyGate";

/**
 * A page posts "ready" once it listens; what the panel sends before that is lost. Five panels held
 * their message back by hand, each with its own two fields.
 */
describe("a panel's messages before its page is ready", () => {
    it("arrive once, after the page said it is ready", () => {
        const posted: string[] = [];
        const gate = new ReadyGate<string>((message) => posted.push(message));

        gate.send("subject");
        assert.deepEqual(posted, []);
        gate.open();
        gate.open();

        assert.deepEqual(posted, ["subject"]);
    });

    it("are the latest one only, as what the page shows is the latest subject", () => {
        const posted: string[] = [];
        const gate = new ReadyGate<string>((message) => posted.push(message));

        gate.send("older");
        gate.send("newer");
        gate.open();

        assert.deepEqual(posted, ["newer"]);
    });

    it("go straight through once the page is ready", () => {
        const posted: string[] = [];
        const gate = new ReadyGate<string>((message) => posted.push(message));

        gate.open();
        gate.send("subject");

        assert.deepEqual(posted, ["subject"]);
        assert.equal(gate.ready, true);
    });
});

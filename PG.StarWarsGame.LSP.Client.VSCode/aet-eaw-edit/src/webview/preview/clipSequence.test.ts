// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { sequenceStep, startSequence } from "./clipSequence";

describe("a run of clips played one after another", () => {
    it("starts with its first clip and keeps the rest", () => {
        assert.deepEqual(startSequence(["deploy", "drop", "undeploy"]), {
            sequence: { rest: ["drop", "undeploy"], seen: false },
            play: "deploy",
        });
    });

    it("is nothing for no clips", () => {
        assert.deepEqual(startSequence([]), { sequence: null, play: null });
    });

    it("waits while the clip on the playhead runs", () => {
        assert.deepEqual(sequenceStep({ rest: ["drop"], seen: false }, false), {
            sequence: { rest: ["drop"], seen: true },
            play: null,
        });
    });

    it("plays the next clip once the one on the playhead has reached its end", () => {
        assert.deepEqual(
            sequenceStep({ rest: ["drop", "undeploy"], seen: true }, true),
            { sequence: { rest: ["undeploy"], seen: false }, play: "drop" },
        );
    });

    // The playhead is read a moment after a clip is started: the end it still shows is the clip
    // before's, and taking it for this clip's ran the whole run through in one reading.
    it("does not take the end of the clip before for the end of the one just started", () => {
        assert.deepEqual(
            sequenceStep({ rest: ["undeploy"], seen: false }, true),
            { sequence: { rest: ["undeploy"], seen: false }, play: null },
        );
    });

    it("is over once its last clip has reached its end", () => {
        assert.deepEqual(sequenceStep({ rest: [], seen: true }, true), {
            sequence: null,
            play: null,
        });
    });
});

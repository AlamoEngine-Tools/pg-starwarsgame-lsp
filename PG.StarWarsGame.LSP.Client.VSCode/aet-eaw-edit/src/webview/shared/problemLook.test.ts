// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { problemLook } from "./problemLook";

describe("problemLook", () => {
    it("keeps the three severities the server sends apart", () => {
        // The defect this exists to prevent. The panel drew
        // `severity === 'error' ? 'error' : 'warning'`, so every `info` arrived wearing the warning
        // triangle - and the reader could not tell whether an unbound ability effect was something
        // they had to fix. Two of the server's twenty preview problems are `info`.
        assert.equal(problemLook("error").tone, "error");
        assert.equal(problemLook("warning").tone, "warning");
        assert.equal(problemLook("info").tone, "info");
    });

    it("gives each severity its own tone", () => {
        const tones = ["error", "warning", "info"].map(
            (s) => problemLook(s).tone,
        );

        assert.deepEqual(tones, ["error", "warning", "info"]);
        assert.equal(new Set(tones).size, 3);
    });

    it("reads a severity however it is cased or padded", () => {
        assert.equal(problemLook(" Info ").tone, "info");
        assert.equal(problemLook("ERROR").tone, "error");
    });

    it("shows an unknown severity as a warning rather than quietly playing it down", () => {
        // `severity` crosses the wire as a plain string, so a severity added on the server and not
        // here is a question of which way to be wrong. Loud: an unrecognised finding shown as info
        // is one a reader skips.
        for (const severity of ["", "critical", "hint", "nonsense"]) {
            assert.equal(problemLook(severity).tone, "warning", severity);
        }
    });
});

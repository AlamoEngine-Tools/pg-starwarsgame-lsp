// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A script test that reads a source file has to fail when the file is gone. Five of them read a
// missing file as an empty text, which passes every doesNotMatch written against it: a module that
// was moved or renamed left its tests green and holding nothing.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const {sourceText} = require("./sourceText");

describe("source text for the script tests", () => {
    it("reads a file that exists", () => {
        assert.match(sourceText(__filename), /source text for the script tests/);
    });

    it("fails on a file that does not exist, and names it", () => {
        const missing = path.join(__dirname, "no-such-module.ts");
        assert.throws(() => sourceText(missing), (error) => error.message.includes("no-such-module.ts"));
    });

    it("is how every script test reads a file it does not expect to be missing", () => {
        const swallowed = /existsSync\([^)]*\)\s*\?\s*fs\s*\.\s*readFileSync\([^)]*\)\s*:\s*""/;
        const tests = fs
            .readdirSync(__dirname)
            .filter((name) => name.endsWith(".test.js"))
            .filter((name) => swallowed.test(fs.readFileSync(path.join(__dirname, name), "utf8")));
        assert.deepEqual(tests, []);
    });
});

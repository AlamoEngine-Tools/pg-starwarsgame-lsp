// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The UI runner's order: the tests that read the clipboard run first, so the machine can be locked
// for the rest of a run - a locked desktop has no clipboard, and those tests fail there. Within each
// group the order is shuffled by a seed, so a test that leans on another's leftovers fails rather
// than passing by alphabetical luck, and the seed replays the order that failed.

const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const load = () => import(pathToFileURL(path.join(__dirname, "..", "ui-test", "specOrder.mjs")).href);

/** A spec folder in memory: file name to text. */
const folder = (files) => (name) => files[name];

describe("UI spec order", () => {
    it("finds a test that copies the bug report", async () => {
        const { readsClipboard } = await load();
        const read = folder({
            "SET-04.spec.ts": 'import { copyBugReport } from "../protocol.js";\nawait copyBugReport();',
        });
        assert.equal(readsClipboard(["SET-04.spec.ts"], read), true);
    });

    it("finds a test that reads what it copied through the protocol module's helper", async () => {
        const { readsClipboard } = await load();
        const read = folder({
            "PRV-126.spec.ts":
                'import { clipboardText, emptyClipboard } from "../protocol.js";\nconst cell = await clipboardText("cell");',
            "PRV-01.spec.ts": 'import { serverReady } from "../protocol.js";',
        });
        assert.equal(readsClipboard(["PRV-126.spec.ts"], read), true);
        assert.equal(readsClipboard(["PRV-01.spec.ts"], read), false);
    });

    it("finds a test whose later part or own helper reads the clipboard", async () => {
        const { readsClipboard } = await load();
        const read = folder({
            "SET-25.spec.ts": 'import { notAMod } from "./notAMod.js";',
            "SET-25.2.spec.ts": 'import { serverReady } from "../protocol.js";',
            "notAMod.ts": 'import { copyBugReport } from "../protocol.js";\nawait copyBugReport();',
            "PRJ-21.spec.ts": "await serverReady();",
            "PRJ-21.3.spec.ts": "const text = await vscode.env.clipboard.readText();",
        });
        assert.equal(readsClipboard(["SET-25.spec.ts", "SET-25.2.spec.ts"], read), true);
        assert.equal(readsClipboard(["PRJ-21.spec.ts", "PRJ-21.3.spec.ts"], read), true);
    });

    it("does not count the shared protocol module every test imports", async () => {
        const { readsClipboard } = await load();
        const read = folder({
            "PRV-01.spec.ts": 'import { serverReady } from "../protocol.js";\nimport { openRow } from "./modBrowser.js";',
            "modBrowser.ts": 'import { clickViewItem } from "../protocol.js";',
        });
        assert.equal(readsClipboard(["PRV-01.spec.ts"], read), false);
    });

    const ids = Array.from({ length: 30 }, (_, i) => `PRV-${String(i + 1).padStart(2, "0")}`);
    const clipboard = new Set(["PRV-07", "PRV-19", "PRV-23"]);
    const reads = (id) => clipboard.has(id);

    it("gives one seed one order, every time", async () => {
        const { runOrder } = await load();
        assert.deepEqual(runOrder(ids, reads, 4242), runOrder(ids, reads, 4242));
    });

    it("gives two seeds two orders", async () => {
        const { runOrder } = await load();
        assert.notDeepEqual(runOrder(ids, reads, 1), runOrder(ids, reads, 2));
    });

    it("runs every test once, the clipboard tests first, under any seed", async () => {
        const { runOrder } = await load();
        for (const seed of [1, 2, 3, 99, 4242, 2 ** 31]) {
            const order = runOrder(ids, reads, seed);
            assert.deepEqual([...order].sort(), [...ids].sort());
            assert.deepEqual(new Set(order.slice(0, clipboard.size)), clipboard);
        }
    });

    it("takes the seed from either spelling of the flag and leaves the tests asked for", async () => {
        const { takeSeed } = await load();
        assert.deepEqual(takeSeed(["--seed", "7", "PRJ-01"]), { seed: 7, rest: ["PRJ-01"] });
        assert.deepEqual(takeSeed(["PRJ-01", "--seed=8", "--keep-files"]), {
            seed: 8,
            rest: ["PRJ-01", "--keep-files"],
        });
        assert.deepEqual(takeSeed(["PRJ-01"]), { seed: undefined, rest: ["PRJ-01"] });
    });

    it("refuses a seed that is not a whole number", async () => {
        const { takeSeed } = await load();
        assert.throws(() => takeSeed(["--seed", "PRJ-01"]), /seed/);
        assert.throws(() => takeSeed(["--seed"]), /seed/);
    });
});

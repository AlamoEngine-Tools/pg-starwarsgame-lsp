// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// No webview keeps state of its own (#505): what a panel remembers lives in the server's versioned
// documents, and the few values read before a project exists in a memento (src/stores.ts). A value in
// the browser's storage has no version and no way forward when its shape changes. The story simulator's
// speed and lenses sat there until 0.6.0, and no inventory found them.

const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');

/** Reads the values an earlier version left there, to carry them over once, and removes them. */
const CARRY_OVER = ['webview/storyGraph/legacySimulation.ts'];

const STORAGE = /\b(?:localStorage|sessionStorage|indexedDB)\b|\bvscode(?:Api)?\.setState\s*\(/;

/** The lines of a source that reach for a browser's storage. */
const offences = (text) =>
    text.split(/\r?\n/).flatMap((line, i) => (STORAGE.test(line) ? [i + 1] : []));

const sources = fs
    .readdirSync(SRC, {recursive: true})
    .map((file) => file.replace(/\\/g, '/'))
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file));

describe('webview storage', () => {
    it('is seen wherever a source names it', () => {
        assert.deepEqual(offences('const a = 1;\nlocalStorage.setItem("a", "b");\nvscode.setState({});\n'), [2, 3]);
        assert.deepEqual(offences('const localStorageKey = 1;\nthis.setState(1);\n'), []);
    });

    it('is used by no source but the carry-over of the old values', () => {
        const found = sources.filter((file) => offences(fs.readFileSync(path.join(SRC, file), 'utf8')).length > 0);
        assert.deepEqual(found, CARRY_OVER);
    });
});

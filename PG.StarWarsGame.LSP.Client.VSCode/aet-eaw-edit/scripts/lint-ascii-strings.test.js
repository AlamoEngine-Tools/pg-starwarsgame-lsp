// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The ASCII lint over planted files: a raw control character and a non-ASCII character in a comment fail
// wherever they stand, a test included.
// Git reads a file with a NUL as binary, so a change to it has no diff to review, and grep skips it.
// The characters are written as escapes here for the same reason.

const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {spawnSync} = require('child_process');

const {controlCharacters} = require('./asciiStringRules');

const CLIENT = path.join('PG.StarWarsGame.LSP.Client.VSCode', 'aet-eaw-edit', 'src');

/** Runs the lint over a tree holding these files, by path from its root. */
function lint(files) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ascii-strings-'));
    try {
        for (const [name, text] of Object.entries(files)) {
            const file = path.join(root, name);
            fs.mkdirSync(path.dirname(file), {recursive: true});
            fs.writeFileSync(file, text);
        }
        return spawnSync(process.execPath, [path.join(__dirname, 'lint-ascii-strings.js'), root],
            {encoding: 'utf8'});
    } finally {
        fs.rmSync(root, {recursive: true, force: true});
    }
}

describe('a raw control character', () => {
    it('is reported with its line and the escape to write', () => {
        assert.deepEqual(controlCharacters('a\nb\u0000c\n\u001f'), [
            {line: 2, escape: '\\u0000'},
            {line: 3, escape: '\\u001f'},
        ]);
    });

    it('is not a tab, a line feed, a carriage return or an escape', () => {
        assert.deepEqual(controlCharacters('a\tb\r\nconst k = "\\u0000";'), []);
    });

    it('is reported once per character on a line', () => {
        assert.deepEqual(controlCharacters('\u001e\u007f').map(o => o.escape), ['\\u001e', '\\u007f']);
    });
});

describe('the lint run', () => {
    it('fails on one in a TypeScript file and names the file, the line and the escape', () => {
        const run = lint({[path.join(CLIENT, 'key.ts')]: '\nconst key = `${a}\u0000${b}`;\n'});

        assert.equal(run.status, 1, run.stderr);
        assert.match(run.stderr, /key\.ts:2 {2}a raw control character - write \\u0000/);
    });

    it('fails on one in a C# file', () => {
        const run = lint({[path.join('Server', 'Key.cs')]: "var key = a + '\u001e' + b;\n"});

        assert.equal(run.status, 1, run.stderr);
        assert.match(run.stderr, /Key\.cs:1 {2}a raw control character - write \\u001e/);
    });

    it('fails on one in a test and in a script, where a non-ASCII string is allowed', () => {
        const run = lint({
            [path.join(CLIENT, 'key.test.ts')]: 'const umlaut = "\u00e4";\nconst key = "\u0000";\n',
            [path.join('Server.Tests', 'KeyTest.cs')]: 'var key = "\u0003";\n',
            [path.join('scripts', 'make.js')]: 'const key = "\u0000";\n',
        });

        assert.equal(run.status, 1, run.stderr);
        assert.match(run.stderr, /key\.test\.ts:2/);
        assert.match(run.stderr, /KeyTest\.cs:1/);
        assert.match(run.stderr, /make\.js:1/);
        assert.doesNotMatch(run.stderr, /key\.test\.ts:1/);
    });

    it('passes on escapes and still fails on a non-ASCII string', () => {
        assert.equal(lint({[path.join(CLIENT, 'key.ts')]: 'const key = "\\u0000";\n'}).status, 0);
        assert.equal(lint({[path.join(CLIENT, 'key.ts')]: 'const arrow = "\u2192";\n'}).status, 1);
    });
});

describe('a non-ASCII character in a comment', () => {
    it('fails in either tree, a test and a script included, and says what to write', () => {
        const run = lint({
            [path.join('Server', 'Index.cs')]: '/// <summary>Merged (baseline \u2192 workspace).</summary>\n',
            [path.join('Server.Tests', 'IndexTest.cs')]: '// a \u2014 b\n',
            [path.join(CLIENT, 'grid.ts')]: '/** Loading\u2026 */\nexport const a = 1;\n',
            [path.join('scripts', 'make.js')]: '// a \u2192 b\n',
        });

        assert.equal(run.status, 1, run.stderr);
        assert.match(run.stderr, /Index\.cs:1 {2}'\u2192' in a comment - write '->'/);
        assert.match(run.stderr, /IndexTest\.cs:1 {2}'\u2014' in a comment/);
        assert.match(run.stderr, /grid\.ts:1 {2}'\u2026' in a comment - write '\.\.\.'/);
        assert.match(run.stderr, /make\.js:1/);
    });

    it('passes on the section divider', () => {
        const run = lint({[path.join('Server', 'Index.cs')]: '// \u2500\u2500 Queries \u2500\u2500\n'});

        assert.equal(run.status, 0, run.stderr);
    });
});

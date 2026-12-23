// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {spawnSync} = require('child_process');

const {docCommentOffences} = require('./docCommentRules');

/** The findings for a file, as `line rule` pairs. */
function found(lines, lang) {
    return docCommentOffences(lines.join('\n'), {lang}).map(o => `${o.line} ${o.rule}`);
}

describe('a C# doc comment', () => {
    it('reports a second summary above one member, at the second', () => {
        assert.deepEqual(found([
            '/// <summary>The simulator.</summary>',
            '/// <summary>How a session treats media.</summary>',
            'public sealed record StorySimOptions;',
        ], 'cs'), ['2 doubled']);
    });

    it('reports two summaries apart by a blank line and an attribute, which the compiler still joins', () => {
        assert.deepEqual(found([
            '    /// <summary>Takes a tile out of the layout.</summary>',
            '',
            '    /// <summary>Keeps a layout.</summary>',
            '    [Pure]',
            '    public void Save() { }',
        ], 'cs'), ['3 doubled']);
    });

    it('reports a doc comment with no member under it', () => {
        assert.deepEqual(found([
            'public sealed class A',
            '{',
            '    /// <summary>Gone.</summary>',
            '}',
        ], 'cs'), ['3 nothing']);
    });

    it('accepts one summary with its remarks, params and attributes', () => {
        assert.deepEqual(found([
            '/// <summary>A.</summary>',
            '/// <remarks>B.</remarks>',
            '/// <param name="x">C.</param>',
            '[Theory]',
            '// ReSharper disable once UnusedParameter.Global',
            'public void M(int x) { }',
            '',
            '/// <summary>D.</summary>',
            'public int N;',
        ], 'cs'), []);
    });
});

describe('a TypeScript doc block', () => {
    it('reports two blocks above one declaration, at the first', () => {
        assert.deepEqual(found([
            'export class Panel {',
            '    /** Opens a localisation page. */',
            '    /** Opens the project\'s text file. */',
            '    private async openTextFile(): Promise<void> {}',
            '}',
        ], 'ts'), ['2 doubled']);
    });

    it('reports a block with no declaration under it, at the end of the file or of a block', () => {
        assert.deepEqual(found(['const a = 1;', '', '/** " (change N)" for the refused command. */', ''], 'ts'),
            ['3 nothing']);
        assert.deepEqual(found(['function f() {', '    const a = 1;', '    /** Gone. */', '}'], 'ts'),
            ['3 nothing']);
    });

    it('reports a blank line between a block and the code under it', () => {
        assert.deepEqual(found([
            'const ref = useRef(false);',
            '/** The clip last handed to the viewport. */',
            '',
            'const player = useAnimationTransport();',
        ], 'ts'), ['2 apart']);
    });

    it('accepts a file header that no code stands above, a blank line after it included', () => {
        assert.deepEqual(found([
            '// Copyright (c) Alamo Engine Tools and contributors.',
            '',
            '/**',
            ' * What this module is for.',
            ' */',
            '',
            'import { a } from "./a";',
            '',
            '/** One. */',
            '// eslint-disable-next-line no-console -- the reason',
            'export const one = 1;',
        ], 'ts'), []);
    });

    it('takes a header written below the imports as a block above code', () => {
        assert.deepEqual(found([
            'import { a } from "./a";',
            '/**',
            ' * What this module is for.',
            ' */',
            '',
            '/** One. */',
            'export const one = 1;',
        ], 'ts'), ['2 doubled']);
    });
});

describe('the lint run', () => {
    it('names the file, the line and what is wrong, in either tree', () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-comments-'));
        try {
            fs.mkdirSync(path.join(root, 'Server'));
            fs.writeFileSync(path.join(root, 'Server', 'A.cs'),
                '/// <summary>A.</summary>\n/// <summary>B.</summary>\npublic int A;\n');
            fs.writeFileSync(path.join(root, 'b.ts'), 'const b = 1;\n/** Gone. */\n');

            const run = spawnSync(process.execPath, [path.join(__dirname, 'lint-doc-comments.js'), root],
                {encoding: 'utf8'});

            assert.equal(run.status, 1, run.stderr);
            assert.match(run.stderr, /A\.cs:2 {2}a second summary above one member/);
            assert.match(run.stderr, /b\.ts:2 {2}a doc block with no declaration under it/);
        } finally {
            fs.rmSync(root, {recursive: true, force: true});
        }
    });
});

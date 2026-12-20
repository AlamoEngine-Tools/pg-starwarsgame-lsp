// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Fails the build on a non-ASCII character inside a string literal or a comment, and on a raw
// control character anywhere, in either tree.
//
// The rules it enforces are in `asciiStringRules`, with their own tests. This is the walk: which files
// are scanned, and which are deliberately not.
//
// It reaches out of the client package and into the server's C#, because this is the only check
// that runs over both and the rule is one rule. A server-side equivalent would have to be kept in
// step with this one by hand, and the first thing to drift would be the exemption list.
//
//   node scripts/lint-ascii-strings.js          the repository
//   node scripts/lint-ascii-strings.js <root>   another tree laid out as it is, for the tests

const fs = require('fs');
const path = require('path');

const {commentOffences, controlCharacters, stringOffences, LANGS} = require('./asciiStringRules');
const {sources, SOURCE_EXTENSIONS} = require('./repoSources');

const REPO = path.resolve(process.argv[2] ?? path.join(__dirname, '..', '..', '..'));
const CLIENT = path.join(REPO, 'PG.StarWarsGame.LSP.Client.VSCode', 'aet-eaw-edit', 'src');

/**
 * Test sources, where a non-ASCII literal is usually the point.
 *
 * `translationNewRow.test.ts` folds `TEST_A-umlaut` to the engine's `TEST_?` and cannot assert that
 * without the umlaut; the localisation tests read real game strings. A test string is never shown
 * to anyone.
 */
function isTest(file) {
    return /\.test\.tsx?$/.test(file) || /Test/.test(file);
}

const shown = file => !isTest(path.relative(REPO, file));
const files = [
    ...sources(CLIENT, ['.ts', '.tsx'], shown).map(file => [file, LANGS.ts]),
    ...sources(REPO, ['.cs'], shown).map(file => [file, LANGS.cs]),
];

let failed = 0;

for (const [file, lang] of files) {
    const text = fs.readFileSync(file, 'utf8');
    const where = path.relative(REPO, file);

    for (const offence of stringOffences(text, {lang})) {
        const hint = offence.suggestion === null ? '' : ` - write ${offence.suggestion}`;

        console.error(`${where}:${offence.line}  '${offence.char}' in a string literal${hint}`);
        failed++;
    }
}

// Every source file, the tests and the scripts with it: a comment is read in a test as much as
// anywhere, and what makes git read a file as binary does so there as well.
let commented = 0;
let raw = 0;

for (const file of sources(REPO, SOURCE_EXTENSIONS)) {
    const text = fs.readFileSync(file, 'utf8');
    const where = path.relative(REPO, file);
    const lang = file.endsWith('.cs') ? LANGS.cs : LANGS.ts;

    for (const offence of commentOffences(text, {lang})) {
        const hint = offence.suggestion === null ? '' : ` - write ${offence.suggestion}`;

        console.error(`${where}:${offence.line}  '${offence.char}' in a comment${hint}`);
        commented++;
    }

    for (const offence of controlCharacters(text)) {
        console.error(`${where}:${offence.line}  a raw control character - write ${offence.escape}`);
        raw++;
    }
}

if (failed > 0) {
    console.error(`\n${failed} non-ASCII character${failed === 1 ? '' : 's'} in strings a reader sees.`);
    console.error('Labels, tooltips, diagnostics, hover text and log messages are ASCII: use');
    console.error("'-', '...' and '->'.");
}

if (commented > 0) {
    console.error(`\n${commented} non-ASCII character${commented === 1 ? '' : 's'} in comments. Comments are ASCII`);
    console.error("too: use '-', '...' and '->', and name a glyph rather than quoting it. The section");
    console.error('divider run is the one exception.');
}

if (raw > 0) {
    console.error(`\n${raw} raw control character${raw === 1 ? '' : 's'}. Git reads a file with a NUL as binary`);
    console.error('and shows no diff of it, and grep skips it. An escape has the same value.');
}

if (failed + commented + raw > 0) {
    process.exit(1);
}

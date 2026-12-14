// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Fails the build on a non-ASCII character inside a string literal, and on a raw control character
// anywhere, in either tree.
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

const {controlCharacters, stringOffences, LANGS} = require('./asciiStringRules');

const REPO = path.resolve(process.argv[2] ?? path.join(__dirname, '..', '..', '..'));
const CLIENT = path.join(REPO, 'PG.StarWarsGame.LSP.Client.VSCode', 'aet-eaw-edit', 'src');

/** Build output, dependencies, other checkouts, the game's own data and the vendored schema repository. */
const SKIP_DIRS = new Set([
    'node_modules', 'out', 'obj', 'bin', '.git', '.vs', 'dist', '.claude',
    'schema', 'foc', 'eaw', 'logs', 'resources',
]);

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

function sources(dir, extensions, accept) {
    let entries;

    try {
        entries = fs.readdirSync(dir, {withFileTypes: true});
    } catch {
        return [];
    }

    return entries.flatMap(entry => {
        const full = path.join(dir, entry.name);

        if (entry.isDirectory()) {
            return SKIP_DIRS.has(entry.name) ? [] : sources(full, extensions, accept);
        }

        return extensions.some(ext => entry.name.endsWith(ext)) && accept(full) ? [full] : [];
    });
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

// Every source file, the tests and the scripts with it: what makes git read a file as binary does so there
// as well.
let raw = 0;

for (const file of sources(REPO, ['.cs', '.ts', '.tsx', '.js', '.mjs'], () => true)) {
    for (const offence of controlCharacters(fs.readFileSync(file, 'utf8'))) {
        console.error(
            `${path.relative(REPO, file)}:${offence.line}  a raw control character - write ${offence.escape}`);
        raw++;
    }
}

if (failed > 0) {
    console.error(`\n${failed} non-ASCII character${failed === 1 ? '' : 's'} in strings a reader sees.`);
    console.error('Labels, tooltips, diagnostics, hover text and log messages are ASCII: use');
    console.error("'-', '...' and '->'. Comments are not scanned, so a divider run is fine.");
}

if (raw > 0) {
    console.error(`\n${raw} raw control character${raw === 1 ? '' : 's'}. Git reads a file with a NUL as binary`);
    console.error('and shows no diff of it, and grep skips it. An escape has the same value.');
}

if (failed + raw > 0) {
    process.exit(1);
}

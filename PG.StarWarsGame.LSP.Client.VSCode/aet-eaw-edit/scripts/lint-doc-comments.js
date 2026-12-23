// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Fails the build on a doc comment that no longer describes the declaration under it, in either tree.
//
// The rules are in `docCommentRules`, with their own tests. This is the walk: every source file,
// tests and scripts included, since a misplaced comment misleads there as much as anywhere. It
// reads the server's C# for the reason `lint-ascii-strings` does: the rule is one rule.
//
//   node scripts/lint-doc-comments.js          the repository
//   node scripts/lint-doc-comments.js <root>   another tree laid out as it is, for the tests

const fs = require('fs');
const path = require('path');

const {docCommentOffences, LANGS} = require('./docCommentRules');
const {sources, SOURCE_EXTENSIONS} = require('./repoSources');

const REPO = path.resolve(process.argv[2] ?? path.join(__dirname, '..', '..', '..'));

let failed = 0;

for (const file of sources(REPO, SOURCE_EXTENSIONS)) {
    const lang = file.endsWith('.cs') ? LANGS.cs : LANGS.ts;

    for (const offence of docCommentOffences(fs.readFileSync(file, 'utf8'), {lang})) {
        console.error(`${path.relative(REPO, file)}:${offence.line}  ${offence.says}`);
        failed++;
    }
}

if (failed > 0) {
    console.error(`\n${failed} misplaced doc comment${failed === 1 ? '' : 's'}. Move each to its declaration,`);
    console.error('correct it, or delete it.');
    process.exit(1);
}

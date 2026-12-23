// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The repository's source files, for the lints that read both trees: which folders hold sources
// and which are deliberately passed over.

const fs = require('fs');
const path = require('path');

/** Build output, dependencies, other checkouts, the game's own data and the vendored schema repository. */
const SKIP_DIRS = new Set([
    'node_modules', 'out', 'obj', 'bin', '.git', '.vs', 'dist', '.claude',
    'schema', 'foc', 'eaw', 'logs', 'resources',
]);

/** Every file below `dir` with one of the extensions that `accept` takes, the skipped folders left out. */
function sources(dir, extensions, accept = () => true) {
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

/** The extensions of every source either tree holds, its tests and scripts included. */
const SOURCE_EXTENSIONS = ['.cs', '.ts', '.tsx', '.js', '.mjs'];

module.exports = {sources, SKIP_DIRS, SOURCE_EXTENSIONS};

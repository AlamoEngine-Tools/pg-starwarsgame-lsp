// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// How a script test reads a source file. A missing file fails the test that reads it: read as an
// empty text, it would pass every doesNotMatch written against it.

const fs = require("node:fs");

/**
 * The text of a source file.
 *
 * @param {string} file The file's path.
 * @returns {string} Its text.
 * @throws {Error} When the file does not exist: it moved or was removed, and the test has to follow.
 */
function sourceText(file) {
    if (!fs.existsSync(file)) {
        throw new Error(`${file} does not exist. The test reads a file that moved or was removed.`);
    }
    return fs.readFileSync(file, "utf8");
}

module.exports = {sourceText};

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A doc comment describes the declaration under it, in C# and in TypeScript.
//
// It stops doing so in two ways, both left by an edit to the code rather than to its comment: the
// declaration it described is deleted or moved and the comment stays behind, or a second comment
// is written above a declaration that already had one. The compiler joins two C# summaries and
// TypeScript shows every block above a declaration, so the reader is told about something that is
// not there. Neither language warns about either.
//
// Read line by line: a doc comment opens a line in both languages, and a string that opens a line
// with one does not occur in either tree.

/** How the doc comments of each language read. */
const LANGS = {cs: 'cs', ts: 'ts'};

/** A line that stands between a doc comment and its declaration without being either. */
function isBetween(trimmed, lang) {
    return trimmed === ''
        || (trimmed.startsWith('//') && !(lang === LANGS.cs && trimmed.startsWith('///')))
        || (lang === LANGS.cs && (trimmed.startsWith('[') || trimmed.startsWith('#')));
}

/** A line that ends the block the comment stands in, so that nothing follows it there. */
function closesBlock(trimmed) {
    return /^[}\])]/.test(trimmed);
}

/**
 * C#: two summaries in the `///` lines above one member, and a doc comment with no member under it.
 *
 * Attributes, blank lines and plain comments may stand between the lines and their member, as the
 * compiler allows; every `///` line up to the member is one doc comment to it.
 */
function csharpOffences(text) {
    const lines = text.split('\n').map(line => line.trim());
    const found = [];

    for (let i = 0; i < lines.length; i++) {
        if (!lines[i].startsWith('///')) {
            continue;
        }

        const start = i;
        const summaries = [];
        let k = i;

        while (k < lines.length && (lines[k].startsWith('///') || isBetween(lines[k], LANGS.cs))) {
            if (lines[k].startsWith('///') && lines[k].includes('<summary>')) {
                summaries.push(k);
            }
            k++;
        }

        if (k === lines.length || closesBlock(lines[k])) {
            found.push({line: start + 1, rule: 'nothing'});
        } else if (summaries.length > 1) {
            found.push({line: summaries[1] + 1, rule: 'doubled'});
        }

        i = k;
    }

    return found;
}

/**
 * TypeScript and JavaScript: a `/**` block followed by another, by nothing, or by a blank line.
 *
 * The blank line is allowed to the file's header, a block that no code stands above.
 */
function typescriptOffences(text) {
    const lines = text.split('\n').map(line => line.trim());
    const found = [];
    let code = false;

    for (let i = 0; i < lines.length; i++) {
        if (!lines[i].startsWith('/**')) {
            if (lines[i] !== '' && !lines[i].startsWith('//') && !lines[i].startsWith('/*')
                && !lines[i].startsWith('*')) {
                code = true;
            }
            continue;
        }

        let end = i;
        while (end < lines.length && !lines[end].includes('*/')) {
            end++;
        }

        let k = end + 1;
        let blank = false;
        while (k < lines.length && isBetween(lines[k], LANGS.ts)) {
            blank ||= lines[k] === '';
            k++;
        }

        if (k === lines.length || closesBlock(lines[k])) {
            found.push({line: i + 1, rule: 'nothing'});
        } else if (lines[k].startsWith('/**')) {
            found.push({line: i + 1, rule: 'doubled'});
        } else if (blank && code) {
            found.push({line: i + 1, rule: 'apart'});
        }

        i = end;
    }

    return found;
}

/** What each finding says, in the lint's output. */
const SAYS = {
    doubled: {
        cs: 'a second summary above one member - one of them describes a member that is gone',
        ts: 'two doc blocks above one declaration - this one describes a declaration that is gone',
    },
    nothing: {
        cs: 'a doc comment with no member under it',
        ts: 'a doc block with no declaration under it',
    },
    apart: {
        ts: 'a blank line between a doc block and the declaration under it',
    },
};

/**
 * Every misplaced doc comment in a file.
 *
 * @param text the whole file.
 * @param options.lang `cs` or `ts`.
 * @returns findings in file order, each with its line, its rule and what it says.
 */
function docCommentOffences(text, {lang}) {
    const found = lang === LANGS.cs ? csharpOffences(text) : typescriptOffences(text);

    return found.map(offence => ({...offence, says: SAYS[offence.rule][lang]}));
}

module.exports = {docCommentOffences, LANGS};

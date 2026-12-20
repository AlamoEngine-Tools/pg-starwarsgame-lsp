// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Non-ASCII inside a string literal or a comment, in C# and in TypeScript.
//
// Every string a reader sees is ASCII: no arrows, dashes, ellipses or emoji. It is a rule because
// each of those has cost something real - a `-` rendered as a box in the output panel, a hover
// whose emoji pushed the path off the line, a diagnostic whose en dash could not be pasted back
// into the XML it was quoting.
//
// It is a TEXT check rather than a compiler one for the same reason `lint-styled-css` is: no
// language reports a legal character it merely dislikes, and a review cannot see the difference
// between `-` and `-` on the screen it is being reviewed on.
//
// Comments are held to the same rule, with one character let through: the box-drawing run of the
// repo's section dividers, 62,000 characters that reach nobody. A comment about a glyph the UI
// draws names the glyph rather than quoting it.

/** The one character allowed through anywhere: the section-divider run used in comments. */
const DIVIDER = '─';

/** How each language spells a comment and a string, which is the whole of what this needs. */
const LANGS = {cs: 'cs', ts: 'ts'};

/** What to write instead, where there is an obvious answer. Advice only; the check is the same. */
const SUGGESTIONS = new Map([
    ['→', "'->'"],
    ['←', "'<-'"],
    ['–', "'-'"],
    ['—', "'-'"],
    ['…', "'...'"],
    ['·', "' - '"],
    ['×', "'x'"],
    ['≥', "'>='"],
    ['≤', "'<='"],
    ['▲', "'^'"],
    ['▽', "'v'"],
    ['↔', "'<->'"],
    ['•', "'-'"],
]);

/**
 * Blanks out every comment, so the literal scan cannot see into one.
 *
 * Walks the file once rather than matching, because a `//` inside a string and a quote inside a
 * comment are both ordinary and neither can be told apart by a regex. The characters are replaced
 * with spaces rather than removed, so every offset still points at the real line. The text is
 * split into UTF-16 units, the units the walk counts in: split into characters, an emoji earlier
 * in the file moved every later blank one place off its comment.
 */
function withoutComments(text, lang) {
    const out = text.split('');
    const n = text.length;
    let i = 0;

    const blank = (from, to) => {
        for (let k = from; k < to && k < n; k++) {
            if (out[k] !== '\n') {
                out[k] = ' ';
            }
        }
    };

    while (i < n) {
        // A C# verbatim or raw string, where a backslash is not an escape.
        if (lang === LANGS.cs && text.startsWith('"""', i)) {
            const end = text.indexOf('"""', i + 3);
            i = end === -1 ? n : end + 3;
            continue;
        }

        if (lang === LANGS.cs && (text.startsWith('@"', i) || text.startsWith('$@"', i)
            || text.startsWith('@$"', i))) {
            i = text.indexOf('"', i) + 1;
            while (i < n) {
                if (text[i] === '"') {
                    // A doubled quote is one quote, not the end.
                    if (text[i + 1] === '"') {
                        i += 2;
                        continue;
                    }
                    i++;
                    break;
                }
                i++;
            }
            continue;
        }

        const c = text[i];

        if (c === '"' || c === "'" || (lang === LANGS.ts && c === '`')) {
            const quote = c;
            i++;
            while (i < n) {
                if (text[i] === '\\') {
                    i += 2;
                    continue;
                }
                if (text[i] === quote) {
                    i++;
                    break;
                }
                // A single-quoted string does not span lines in either language; a template does.
                if (quote !== '`' && text[i] === '\n') {
                    break;
                }
                i++;
            }
            continue;
        }

        if (text.startsWith('//', i)) {
            const end = text.indexOf('\n', i);
            blank(i, end === -1 ? n : end);
            i = end === -1 ? n : end;
            continue;
        }

        if (text.startsWith('/*', i)) {
            const end = text.indexOf('*/', i + 2);
            blank(i, end === -1 ? n : end + 2);
            i = end === -1 ? n : end + 2;
            continue;
        }

        i++;
    }

    return out.join('');
}

/**
 * Every string literal in the file, as [body, offset of the body] pairs.
 *
 * A template literal's body keeps its CSS comments blanked: the styled stylesheets carry comments
 * that name the glyph a button draws, and those are comments however they are nested.
 */
function literals(text, lang) {
    const found = [];
    const n = text.length;
    let i = 0;

    while (i < n) {
        if (lang === LANGS.cs && text.startsWith('"""', i)) {
            const end = text.indexOf('"""', i + 3);
            const stop = end === -1 ? n : end;
            found.push([text.slice(i + 3, stop), i + 3]);
            i = end === -1 ? n : end + 3;
            continue;
        }

        if (lang === LANGS.cs && (text.startsWith('@"', i) || text.startsWith('$@"', i)
            || text.startsWith('@$"', i))) {
            const start = text.indexOf('"', i) + 1;
            let k = start;
            while (k < n) {
                if (text[k] === '"') {
                    if (text[k + 1] === '"') {
                        k += 2;
                        continue;
                    }
                    break;
                }
                k++;
            }
            found.push([text.slice(start, k), start]);
            i = k + 1;
            continue;
        }

        const c = text[i];

        if (c === '"' || c === "'" || (lang === LANGS.ts && c === '`')) {
            const quote = c;
            const start = i + 1;
            let k = start;
            let closed = false;

            while (k < n) {
                if (text[k] === '\\') {
                    k += 2;
                    continue;
                }
                if (text[k] === quote) {
                    closed = true;
                    break;
                }
                if (quote !== '`' && text[k] === '\n') {
                    break;
                }
                k++;
            }

            const body = quote === '`' ? blankCssComments(text.slice(start, k)) : text.slice(start, k);
            found.push([body, start]);
            i = closed ? k + 1 : k;
            continue;
        }

        if (text.startsWith('//', i)) {
            const end = text.indexOf('\n', i);
            i = end === -1 ? n : end;
            continue;
        }

        if (text.startsWith('/*', i)) {
            const end = text.indexOf('*/', i + 2);
            i = end === -1 ? n : end + 2;
            continue;
        }

        i++;
    }

    return found;
}

/** A styled template's own comments, blanked in place so offsets survive. */
function blankCssComments(body) {
    return body.replace(/\/\*[\s\S]*?\*\//g, run => run.replace(/[^\n]/g, ' '));
}

/**
 * Every non-ASCII character sitting in a string literal.
 *
 * @param text the whole file.
 * @param options.lang `cs` or `ts`.
 * @returns offences in file order, each with the character, its index and the line it is on.
 */
function stringOffences(text, {lang}) {
    const scanned = withoutComments(text, lang);
    const inLiteral = new Uint8Array(text.length);

    for (const [body, offset] of literals(scanned, lang)) {
        for (let k = 0; k < body.length; k++) {
            // A blanked CSS comment is a comment, not part of the string.
            if (body[k] === scanned[offset + k]) {
                inLiteral[offset + k] = 1;
            }
        }
    }

    return offences(text, inLiteral);
}

/**
 * Every non-ASCII character sitting in a comment, the divider excepted.
 *
 * A comment is what {@link withoutComments} blanks and, in a template literal, the CSS comment
 * {@link literals} blanks: a stylesheet's comment is a comment however it is nested.
 *
 * @param text the whole file.
 * @param options.lang `cs` or `ts`.
 * @returns offences in file order, each with the character, its index and the line it is on.
 */
function commentOffences(text, {lang}) {
    const scanned = withoutComments(text, lang);
    const inComment = new Uint8Array(text.length);

    for (let i = 0; i < text.length; i++) {
        if (scanned[i] !== text[i]) {
            inComment[i] = 1;
        }
    }

    for (const [body, offset] of literals(scanned, lang)) {
        for (let k = 0; k < body.length; k++) {
            if (body[k] !== scanned[offset + k]) {
                inComment[offset + k] = 1;
            }
        }
    }

    return offences(text, inComment);
}

/** The non-ASCII characters at the marked places, the divider excepted. */
function offences(text, marked) {
    const found = [];

    for (let i = 0; i < text.length; i++) {
        if (marked[i] !== 1 || text.charCodeAt(i) <= 126 || text[i] === DIVIDER) {
            continue;
        }

        // A surrogate pair is one character to a reader, so report it as one.
        const char = String.fromCodePoint(text.codePointAt(i));

        found.push({
            char,
            index: i,
            line: text.slice(0, i).split('\n').length,
            suggestion: SUGGESTIONS.get(char) ?? null,
        });
        i += char.length - 1;
    }

    return found;
}

/**
 * Every raw control character in a file, tab and line ends excepted, with the escape to write for it.
 *
 * The whole text is scanned, comments included: one NUL anywhere makes git read the file as binary, so
 * a change to it shows no diff, and grep passes over it.
 */
function controlCharacters(text) {
    return text.split('\n').flatMap((content, at) =>
        [...content]
            .map(char => char.charCodeAt(0))
            .filter(code => (code < 32 && code !== 9 && code !== 13) || code === 127)
            .map(code => ({line: at + 1, escape: `\\u${code.toString(16).padStart(4, '0')}`})));
}

module.exports = {
    stringOffences, commentOffences, controlCharacters, literals, withoutComments, LANGS, DIVIDER, SUGGESTIONS,
};

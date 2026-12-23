// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The rules every user-facing text follows, as one check over a catalogue entry. CLAUDE.md states
// them; each was a correction before it was a rule. They run over the TEXTS, wherever they are
// kept - the manifest catalogue, the l10n bundle and the server's ServerMessages.resx - so a
// translator's source and the English a reader sees are held to the same thing.
//
// Code is not text: a span in backticks, a quoted value and a `{0}` placeholder are replaced before
// the word rules run, so `yourSetting` or 'aet-eaw-edit.lsp.locale' never trips them.

/**
 * Code spans, quoted values, placeholders and link targets, which carry no prose of their own. A
 * quote opens after anything but a letter: the apostrophe of "the game's" is a possessive, and two
 * of those used to pair up as one quoted value and hide every rule's view of the text between them.
 */
const CODE = /`[^`]*`|(?<![A-Za-z])'[^']*'|"[^"]*"|\{\d+[^}]*\}|\]\([^)]*\)|https?:\/\/\S+/g;

/** The reader addressed directly. */
const SECOND_PERSON = /\b(you|your|yours|yourself|yourselves)\b/i;

/** A colon followed by a lower-case word that is plain prose rather than an identifier. */
const LOWER_AFTER_COLON = /: ([a-z]+)(?![\w.\-/<])/;

/** A sentence boundary before the last character: the text runs to more than one clause. */
const INNER_BOUNDARY = /[.!?;:]\s/;

/** A sentence that ends before the text does: a stop, then a capital, a quote, a tag or a bracket. */
const SENTENCE_BOUNDARY = /[.!?]\s+(?=[A-Z'"<(\[])/;

/** An abbreviation's stops, which end no sentence. */
const ABBREVIATION = /\b(?:e\.g|i\.e)\./g;

/**
 * An ending that owes no full stop: one is there, or an ellipsis, a question, an exclamation, a
 * colon - closing markup or a closing bracket after it included.
 */
const CLOSED = /[.?!:][_*)'"]*$/;

/**
 * A value at the end, after `: ` or ` - `: a path or a nested error. A full stop after it would be
 * copied with the path, or double the nested error's own.
 */
const VALUE_AT_END = /(?:: | - )(?:\{\d+(?:[,:][^{}]*)?\})+$/;

/** An inserted part at the end that follows a full stop, and so carries its own. */
const PART_AFTER_STOP = /\.\s?(?:\{\d+(?:[,:][^{}]*)?\})+$/;

/**
 * A count of the game's own data: a grouped number, or a number of things the game holds. A limit,
 * a port or a range is a number too, but it says what the author may write, not how many of
 * something shipped - which is what reaches nobody and goes stale with every patch.
 */
const COUNT =
    /(?<![\w.])(\d{1,3}(?:,\d{3})+|\d+ (?:files|objects|units|entries|scripts|models|particles|emitters|diagnostics|declarations|tags|types|events|threads|plots))\b/;

/** A clip, where the reader's word is animation. */
const CLIP = /\bclips?\b/i;

/** A part of a model, which belongs to, is skinned to or is anchored on something - never "attached to". */
const PART = /\b(?:bones?|mesh(?:es)?|sub-mesh(?:es)?|hardpoints?|parts?|models?)\b/i;

/** The phrase that says so. A debugger attached to the game or a plot attached to a campaign names no part. */
const ATTACHED_TO = /\battach(?:ed|es) to\b/i;

/** The American spelling in prose. A tag or type name of the game's is one word and never matches. */
const ARMOR = /\barmor\b/i;

/**
 * Words of the tool's inside, which a reader of the interface never meets: the process, its
 * protocol, its caches and its type names. Each has a word of the reader's - the game, the project,
 * loaded, EaWEdit. `catalogue-texts.js` holds the catalogues to this list; `tool-words.allowed.json`
 * names the few texts where one of them is the reader's word, each with its reason.
 */
const TOOL_WORDS = [
    ["LSP", /\bLSP\b/],
    ["server", /\bservers?\b/i],
    ["aet-eaw-edit", /\baet-eaw-edit\b/],
    ["baseline", /\bbaselines?\b/i],
    ["index", /\bindex(?:ed|ing|es)?\b/i],
    ["layer", /\blayers?\b/i],
    ["data channel", /\bdata channel\b/i],
    ["content hash", /\bcontent hash\b/i],
    ["handshake", /\bhandshake\b/i],
    ["adapter", /\badapters?\b/i],
    ["sync handler", /\bsync handler\b/i],
    ["packet", /\bpackets?\b/i],
    ["archetype", /\barchetypes?\b/i],
    ["sampler", /\bsamplers?\b/i],
    ["Float", /\bFloat[234]\b/],
    // A name in camel case outside code: a field of a request, never a word.
    ["request field", /\b[a-z]+(?:[A-Z][a-z0-9]+)+\b/],
];

/**
 * The rules a text breaks.
 *
 * @param {string} text The text as the catalogue holds it.
 * @param {{label?: boolean, sentence?: boolean}} [options] `label`: the text is a label or a
 *     one-clause tooltip, where a full stop decorates rather than separates. `sentence`: the text is
 *     a message, whose every sentence ends in a full stop, the only one included.
 * @returns {{rule: string, detail: string}[]} One entry per broken rule.
 */
function textProblems(text, options = {}) {
    const problems = [];
    const prose = text.replace(CODE, "X");

    const foreign = [...text].find((c) => c.charCodeAt(0) > 127);
    if (foreign !== undefined) {
        problems.push({rule: "ascii", detail: `'${foreign}' is not ASCII`});
    }

    const second = SECOND_PERSON.exec(prose);
    if (second) {
        problems.push({rule: "second-person", detail: `'${second[1]}' addresses the reader`});
    }

    const lower = LOWER_AFTER_COLON.exec(prose);
    if (lower) {
        problems.push({rule: "capital-after-colon", detail: `'${lower[1]}' after ': '`});
    }

    // A context the gateway shows after "EaWEdit: " owes the same capital as text after a colon.
    if (options.afterColon && /^[a-z]/.test(text)) {
        problems.push({rule: "capital-after-colon", detail: `'${text[0]}' follows 'EaWEdit: '`});
    }

    if (
        options.label &&
        /[^.]\.$/.test(text) &&
        !INNER_BOUNDARY.test(prose.slice(0, -1))
    ) {
        problems.push({rule: "label-stop", detail: "a one-clause label ends in a full stop"});
    }

    const end = text.trimEnd();
    const open = end.length > 0 && !CLOSED.test(end) && !VALUE_AT_END.test(end) && !PART_AFTER_STOP.test(end);
    // A text that starts in lower case is a part of another sentence, which carries the stop.
    const part = /^[a-z]/.test(end);
    if (open && !part && SENTENCE_BOUNDARY.test(prose.replace(ABBREVIATION, "eg"))) {
        problems.push({rule: "final-stop", detail: "the last sentence ends without a full stop"});
    } else if (open && options.sentence) {
        problems.push({rule: "sentence-stop", detail: "a message ends without a full stop"});
    }

    const count = COUNT.exec(prose);
    if (count) {
        problems.push({rule: "corpus-count", detail: `'${count[1]}' counts the game's data`});
    }

    const clip = CLIP.exec(prose);
    if (clip) {
        problems.push({rule: "animation-term", detail: `'${clip[0]}' names an animation`});
    }

    if (PART.test(prose) && ATTACHED_TO.test(prose)) {
        problems.push({rule: "attached-part", detail: "a part or bone is said to be attached to something"});
    }

    const armor = ARMOR.exec(prose);
    if (armor) {
        problems.push({rule: "spelling", detail: `'${armor[0]}' is written armour in prose`});
    }

    return problems;
}

/**
 * The tool words a text holds, by the names `TOOL_WORDS` gives them.
 *
 * @param {string} text The text as the catalogue holds it.
 * @returns {string[]} One name per word found, in the list's order.
 */
function toolWords(text) {
    const prose = text.replace(CODE, "X");
    return TOOL_WORDS.filter(([, pattern]) => pattern.test(prose)).map(([name]) => name);
}

module.exports = {textProblems, toolWords};

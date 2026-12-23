// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Holds the entries of a test protocol to the interface they describe, in two directions.
//
//   asserted   What an entry's test asserts and the entry does not say: the texts, the diagnostic IDs and
//              the counts a tester would look for and not find in the entry. Its test is the UI spec named
//              by its ID, or the server's protocol tests whose names start with it.
//   gone       What an entry quotes and the interface no longer says: a text some commit since the
//              given one held in a catalogue and none holds today.
//
// The entries are not in the repository; they come as the protocol page's own `tests.json`.
//
//   node scripts/protocol-entries.js <tests.json> [--since <commit>] [--only <ID>,...]
//
// It exits with 1 while it lists anything.

const {execFileSync} = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ts = require("typescript");

const {resxEntries} = require("./catalogue-texts");

/** The matchers whose arguments say what must be seen. */
const MATCHERS = new Set([
    "toBe",
    "toEqual",
    "toStrictEqual",
    "toContain",
    "toContainEqual",
    "toHaveLength",
    "toMatch",
    "toMatchObject",
    "toHaveText",
    "toHaveTitle",
]);

/** Fields of an entry a tester reads. Its basis names code and is left out. */
const READ = ["title", "steps", "expected", "notes", "setup"];

/** What a spec reads from the editor's own API and no window shows: a severity's number, an editor's id. */
const UNSEEN = /\b(severity|viewType)\b[^.]*$/;

/** A text in the form it is compared in: one space, no code marks, no case. */
function folded(text) {
    return text
        .replace(/[`*_]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
}

/** A text without its last full stop: the stop was added to every message at once, and no reader looks for it. */
const unstopped = (text) => folded(text).replace(/\.$/, "");

/** Whether a string reads as words on screen rather than as a path, a class or an id. */
function readsAsWords(text) {
    const t = text.trim();
    if (t.length < 4 || !/[A-Za-z]{3}/.test(t)) return false;
    if (/[\\/]/.test(t) && !/ /.test(t)) return false;
    if (/^[a-z][\w-]*$/.test(t) || /^[.#\[]/.test(t)) return false;
    if (/^[A-Z0-9_]+$/.test(t)) return false;
    // A heading and its count, run together as the page's text is.
    if (/^[A-Z][a-z]+\d+$/.test(t)) return false;
    // An element or a name in quotes on its own; a message that begins with one goes on for some words.
    if (/^[<>{'"]/.test(t) && (/[>}]$/.test(t) || t.split(/\s+/).length < 4)) return false;
    // A line of a file, a call's arguments, a key and its value, a place in a script, a row of cells, a pattern.
    if (/--|=| \| |\w:\w+$|\\$|^\^|\$$/.test(t)) return false;
    return !/^(file|https?):\/\//.test(t);
}

/** A diagnostic's ID: the Problems view shows it beside the message. */
const isDiagnosticId = (text) => /^aetswg-\d{3}-\d{4}$/.test(text.trim());

/** A finding a spec writes as "line ID message": an entry says the three in its own order. */
const FINDING = /^\d+ (aetswg-\d{3}-\d{4}) /;

/** Whether a string is one a tester sees. */
const isSeen = (text) => readsAsWords(text) || isDiagnosticId(text);

/** The strings and numbers constants of a file hold, by name; lists and objects as their members. */
function constants(source) {
    const known = new Map();
    const visit = (node) => {
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
            known.set(node.name.text, node.initializer);
        }
        ts.forEachChild(node, visit);
    };
    visit(source);
    return known;
}

/** Whether a matcher call is a negated one: `expect(x).not.toBe(y)` asserts what is NOT seen. */
function chain(node) {
    let at = node.expression;
    let negated = false;
    while (ts.isPropertyAccessExpression(at) || ts.isCallExpression(at) || ts.isAwaitExpression(at)) {
        if (ts.isPropertyAccessExpression(at)) {
            if (at.name.text === "not") negated = true;
            at = at.expression;
        } else if (ts.isCallExpression(at)) {
            if (ts.isIdentifier(at.expression) && at.expression.text === "expect") return {expects: true, negated};
            at = at.expression;
        } else {
            at = at.expression;
        }
    }
    return {expects: false, negated};
}

/**
 * What a spec asserts to be seen.
 *
 * @param {string} text The spec's source.
 * @returns {{texts: string[][], counts: number[]}} The strings that read as words, each with the wordings the spec
 *     takes for it, and the numbers of two and more.
 */
function asserted(text) {
    const source = ts.createSourceFile("spec.ts", text, ts.ScriptTarget.Latest, true);
    const known = constants(source);
    const texts = new Map();
    const counts = new Set();
    const add = (...wordings) => texts.set(wordings.join("\n"), wordings);

    const gather = (node, matcher, depth) => {
        if (depth > 6) return;
        if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
            const id = FINDING.exec(node.text)?.[1];
            if (id) add(id);
            const words = node.text.replace(FINDING, "").replace(/^\$\([\w~-]+\) /, "").trim();
            if (isSeen(words)) add(words);
            return;
        }
        if (ts.isTemplateExpression(node)) {
            const id = FINDING.exec(node.head.text)?.[1];
            if (id) add(id);
            const head = node.head.text.replace(FINDING, "");
            for (const part of [head, ...node.templateSpans.map((s) => s.literal.text)]) {
                const words = part.replace(/^[^A-Za-z0-9]+|[\s()[\]{}'":|-]+$/g, "");
                if (words.length >= 8 && readsAsWords(words)) add(words);
            }
            return;
        }
        if (ts.isNumericLiteral(node)) {
            const n = Number(node.text);
            if ((matcher === "toHaveLength" || matcher === "toBe") && Number.isInteger(n) && n >= 2) counts.add(n);
            return;
        }
        if (ts.isRegularExpressionLiteral(node)) {
            const body = node.text.replace(/^\/|\/[a-z]*$/g, "").replace(/^\^|\$$/g, "");
            const wordsOf = (pattern) =>
                pattern
                    .split(/\\d[+*]?|\[[^\]]*\][+*?]?|\([^)]*\)[+*?]?|\.[+*]|\\s[+*]?|\\S[+*]?|\\w[+*]?|\\[bnrt]/)
                    .map((part) => part.replace(/\\(.)/g, "$1").replace(/[?+*]$/, ""))
                    .map((part) => part.replace(/^[\W_]+|[\s([{:-]+$/g, ""))
                    .filter((words) => words.length >= 6 && readsAsWords(words));
            // Alternatives of whole patterns: one of them is what is seen, so the entry says one of them.
            const alternatives = body.replace(/\([^)]*\)/g, "").includes("|") ? body.split("|").map(wordsOf) : [];
            if (alternatives.length > 0) {
                if (alternatives.every((words) => words.length > 0)) add(...alternatives.flat());
            } else wordsOf(body).forEach((words) => add(words));
            return;
        }
        if (ts.isIdentifier(node)) {
            const value = known.get(node.text);
            if (value) gather(value, matcher, depth + 1);
            return;
        }
        if (ts.isArrayLiteralExpression(node)) node.elements.forEach((e) => gather(e, matcher, depth + 1));
        else if (ts.isObjectLiteralExpression(node)) {
            node.properties.forEach((p) => {
                if (ts.isPropertyAssignment(p)) gather(p.initializer, matcher, depth + 1);
            });
        } else if (ts.isCallExpression(node)) {
            // A number a call takes is not the one that is compared.
            node.arguments.forEach((a) => gather(a, "", depth + 1));
        } else if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) {
            gather(node.expression, matcher, depth + 1);
        } else if (ts.isBinaryExpression(node)) {
            gather(node.left, "", depth + 1);
            gather(node.right, "", depth + 1);
        }
    };

    const visit = (node) => {
        if (
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression) &&
            MATCHERS.has(node.expression.name.text)
        ) {
            const {expects, negated} = chain(node);
            const subject = node.expression.expression;
            const unseen = ts.isCallExpression(subject) && UNSEEN.test(subject.arguments[0]?.getText(source) ?? "");
            if (expects && !negated && !unseen) {
                for (const arg of node.arguments) gather(arg, node.expression.name.text, 0);
            }
        }
        ts.forEachChild(node, visit);
    };
    visit(source);
    return {texts: [...texts.values()], counts: [...counts]};
}

/** What a tester reads of an entry, in one folded string. */
function entryText(entry) {
    return folded(READ.flatMap((f) => entry[f] ?? []).join(" \n "));
}

/** Where the text in brackets that opens at an index ends; the strings and comments inside are stepped over. */
function closes(text, open) {
    let depth = 0;
    for (let i = open; i < text.length; i++) {
        if (text.startsWith("//", i)) {
            i = text.indexOf("\n", i);
            if (i < 0) return text.length;
        } else if (text[i] === '"') i = stringAt(text, i).end - 1;
        else if (text[i] === "'") i = text.indexOf("'", i + (text[i + 1] === "\\" ? 3 : 1));
        else if ("([{".includes(text[i])) depth++;
        else if (")]}".includes(text[i]) && --depth === 0) return i + 1;
    }
    return text.length;
}

/** The C# string literal that opens at an index: its text and where it ends. */
function stringAt(text, open) {
    const raw = /^"{3,}/.exec(text.slice(open, open + 8));
    if (raw) {
        const end = text.indexOf(raw[0], open + raw[0].length);
        return {value: text.slice(open + raw[0].length, end), end: end + raw[0].length};
    }
    const verbatim = /@\$?$|\$@$/.test(text.slice(Math.max(0, open - 2), open));
    let value = "";
    let i = open + 1;
    for (; i < text.length && text[i] !== '"'; i++) {
        if (!verbatim && text[i] === "\\") value += {n: "\n", t: "\t"}[text[++i]] ?? text[i];
        else value += text[i];
    }
    return {value, end: i + 1};
}

/** The assertions of the server's tests that say what must be seen; `DoesNotContain` and `Empty` say what must not. */
const SERVER_ASSERTION = /\bAssert\.(Equal|Contains|StartsWith|EndsWith|Single|All|Collection)(<[^(]*>)?\(/g;

/**
 * What the server's protocol tests of one entry assert to be seen.
 *
 * @param {string} text A test class's source.
 * @param {string} id The entry's ID, `XML-21`; its tests are named `XML_21_...`.
 * @returns {{tests: string[], texts: string[][], counts: number[]}} The tests' names and what they assert.
 */
function assertedByServer(text, id) {
    const tests = [];
    const texts = new Set();
    const method = new RegExp(`\\bTask (${id.replace("-", "_")}_\\w+)\\(`, "g");
    for (const found of text.matchAll(method)) {
        tests.push(found[1]);
        const start = text.indexOf("{", closes(text, found.index + found[0].length - 1));
        const body = text.slice(start, closes(text, start));
        for (const call of body.matchAll(SERVER_ASSERTION)) {
            const open = call.index + call[0].length - 1;
            const args = body.slice(open, closes(body, open));
            let joined = "";
            let last = -1;
            for (let i = 0; i < args.length; i++) {
                if (args[i] !== '"') continue;
                const literal = stringAt(args, i);
                // Literals a `+` joins are one text; a value between two of them parts it.
                if (last < 0 || !/^\s*\+\s*\$?$/.test(args.slice(last, i))) {
                    if (isSeen(joined)) texts.add(joined.trim());
                    joined = "";
                }
                joined += literal.value;
                last = literal.end;
                i = literal.end - 1;
            }
            if (isSeen(joined)) texts.add(joined.trim());
        }
    }
    return {tests, texts: [...texts].map((t) => [t]), counts: []};
}

const NUMBER_WORDS = "zero one two three four five six seven eight nine ten eleven twelve".split(" ");

/** What of a spec's assertions its entry does not say. */
function missing(entry, spec) {
    const text = entryText(entry);
    const says = (t) => (/\{\d+\}/.test(t) ? onScreen(unstopped(t)).test(text) : text.includes(unstopped(t)));
    const out = spec.texts
        .filter((wordings) => !wordings.some(says))
        .map((wordings) => wordings.join(" or "));
    for (const n of spec.counts) {
        const word = NUMBER_WORDS[n];
        const said =
            new RegExp(`(^|[^\\d.])${n}($|[^\\d])`).test(text) ||
            (word !== undefined && new RegExp(`\\b${word}\\b`).test(text));
        if (!said) out.push(String(n));
    }
    return [...new Set(out)];
}

/** A catalogue text as the pattern of what is on screen: a `{0}` is any value, or an ending a word runs into. */
function onScreen(text) {
    const parts = folded(text).split(/\{\d+[^}]*\}/);
    const pattern = parts.map((p, i) => {
        const own = p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (i === parts.length - 1) return own;
        return own + (/\w$/.test(p) ? "\\w{0,4}" : ".{0,80}?");
    });
    return new RegExp(pattern.join(""));
}

/** The words of a text that are its own rather than a value's. */
const ownWords = (text) => folded(text).replace(/\{\d+[^}]*\}/g, " ").trim();

/** How many characters of a text are its own. */
const ownLength = (text) => ownWords(text).length;

/** Whether a text is its own proof wherever it is met; a shorter one is also what prose says by itself. */
const isTelling = (text) => ownLength(text) >= 16 && ownWords(text).split(/\s+/).length >= 3;

/**
 * What an entry quotes that no catalogue holds any more.
 *
 * @param {object} entry The entry.
 * @param {string[]} gone Texts a catalogue held once and none holds today.
 * @param {string[]} today Today's texts.
 */
function stale(entry, gone, today) {
    const text = entryText(entry);
    const quotes = [...text.matchAll(/'([^']{3,}?)'(?![a-z])|"([^"]{3,}?)"/g)].map((m) => unstopped(m[1] ?? m[2]));
    const whole = (t, q) => new RegExp(`^${onScreen(unstopped(t)).source}$`).test(q);
    const same = new Set(today.map(unstopped));
    return gone.filter((g) => {
        if (same.has(unstopped(g))) return false;
        // A short text counts only where the entry quotes it whole, and no text of today reads the same there.
        if (!isTelling(g)) {
            const said = quotes.filter((q) => whole(g, q));
            return ownLength(g) >= 6 && said.some((q) => !today.some((t) => ownLength(t) >= 4 && whole(t, q)));
        }
        // A long text is its own proof, unless a text of today covers the same words.
        const met = onScreen(unstopped(g)).exec(text);
        if (met === null) return false;
        const covers = (t) => (onScreen(unstopped(t)).exec(text)?.[0] ?? "").includes(met[0]);
        return !today.some((t) => ownLength(t) >= 16 && covers(t));
    });
}

module.exports = {asserted, assertedByServer, missing, stale, readsAsWords, folded};

/** Every text the three catalogues hold in one tree. */
function textsOf(read) {
    const texts = [];
    const nls = read("nls");
    if (nls) texts.push(...Object.values(JSON.parse(nls)));
    const bundle = read("bundle");
    if (bundle) texts.push(...Object.keys(JSON.parse(bundle)));
    const resx = read("resx");
    if (resx) texts.push(...resxEntries(resx).map((e) => e.text));
    return texts;
}

if (require.main === module) {
    const args = process.argv.slice(2);
    const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
    const file = args[0];
    if (!file || file.startsWith("--")) {
        console.error("usage: node scripts/protocol-entries.js <tests.json> [--since <commit>] [--only <ID>,...]");
        process.exit(2);
    }
    const client = path.join(__dirname, "..");
    const repo = path.join(client, "..", "..");
    const at = {
        nls: "PG.StarWarsGame.LSP.Client.VSCode/aet-eaw-edit/package.nls.json",
        bundle: "PG.StarWarsGame.LSP.Client.VSCode/aet-eaw-edit/l10n/bundle.l10n.json",
        resx: "PG.StarWarsGame.LSP.Core/Resources/ServerMessages.resx",
    };
    const quiet = {cwd: repo, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"]};
    const git = (...a) => execFileSync("git", a, quiet);

    const today = textsOf((k) => fs.readFileSync(path.join(repo, at[k]), "utf8"));
    const now = new Set(today);
    const since = option("--since") ?? "v0.5.0";
    const once = new Set();
    for (const [kind, name] of Object.entries(at)) {
        const blobs = new Set([git("rev-parse", `${since}:${name}`).trim()]);
        for (const line of git("log", "--format=", "--raw", "--no-abbrev", `${since}..HEAD`, "--", name).split("\n")) {
            const m = /^:\d+ \d+ ([0-9a-f]{40}) ([0-9a-f]{40}) /.exec(line);
            if (m) for (const sha of [m[1], m[2]]) if (!/^0+$/.test(sha)) blobs.add(sha);
        }
        for (const sha of blobs) {
            try {
                const held = textsOf((k) => (k === kind ? git("cat-file", "blob", sha) : null));
                for (const t of held) if (!now.has(t)) once.add(t);
            } catch {
                // A blob a merge left unreadable says nothing about the interface.
            }
        }
    }

    const only = option("--only")?.split(",");
    const entries = JSON.parse(fs.readFileSync(file, "utf8")).tests.filter((t) => !only || only.includes(t.id));
    const specs = path.join(client, "ui-test", "specs");
    const all = fs.readdirSync(specs).filter((f) => f.endsWith(".spec.ts"));
    const server = path.join(repo, "PG.StarWarsGame.LSP.E2E.Tests", "Protocol");
    const classes = fs.readdirSync(server).map((f) => fs.readFileSync(path.join(server, f), "utf8"));
    let flagged = 0;
    for (const entry of entries) {
        const own = all.filter((f) => f.split(".")[0] === entry.id);
        const spec = {texts: [], counts: []};
        const tests = [
            ...own.map((f) => asserted(fs.readFileSync(path.join(specs, f), "utf8"))),
            ...classes.map((text) => assertedByServer(text, entry.id)),
        ];
        for (const found of tests) {
            spec.texts.push(...found.texts);
            spec.counts.push(...found.counts);
        }
        const lines = [
            ...missing(entry, spec).map((t) => `  asserted  ${t}`),
            ...stale(entry, [...once], today).map((t) => `  gone      ${t}`),
        ];
        if (lines.length === 0) continue;
        flagged++;
        console.log(`${entry.id} (${entry.release}) ${entry.title}`);
        for (const line of lines) console.log(line.replace(/\s*\n\s*/g, " ").slice(0, 260));
    }
    console.log(`${flagged} of ${entries.length} entries differ from their spec or the interface`);
    process.exit(flagged > 0 ? 1 : 0);
}

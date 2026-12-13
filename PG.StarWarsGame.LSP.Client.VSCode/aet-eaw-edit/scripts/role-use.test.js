// Colour roles that the stylesheets may only use for what they are (#488).
//
// --colour-faint is the editor's DISABLED foreground. A theme is free to make it unreadable - a
// disabled control is held to no contrast - and several do: it reaches 1.84:1 on the dock in the
// light default themes. Drawn on something a reader acts on or reads, such as an idle column
// filter or the count beside a tree row, it was simply invisible there. Support text and quiet
// marks take --colour-muted instead. A border in that colour is a line, and not this test's
// business.
//
// --colour-action is a GROUND, the fill of a primary button; what is drawn on it is
// --colour-action-ink. As the colour of a glyph it reached 1.00:1 in the dark high-contrast theme,
// whose button fill is the page's own black. A glyph that says "set" takes --colour-link.
//
// --colour-selected, --colour-selected-inactive and --colour-hover are the grounds a row takes on.
// What is inside the row was coloured for another ground, so each is laid down together with the
// colours that read on it: see src/webview/shared/grounds.ts.
//
// What is switched on - a chosen segment, a latched button, a set filter, the current card - is
// drawn in --colour-action. The dark high-contrast theme's button colour is the page's own black,
// so there the fill stood 1.14:1 against what lay beside it and the chosen segment read as the one
// that was off; in Dark+ it stood 2.17:1. A rule that draws a state in that colour also lays
// --colour-action-edge: the editor's mark for the active item where a theme has one, the focus
// colour where it has none.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");

const webview = path.join(__dirname, "..", "src", "webview");

const DISABLED = /:disabled|\.disabled\b|\[disabled\]|\[aria-disabled/;
const FAINT_KEPT = new Map([
    [".node.inert", "inert: an entry of the tree that cannot be opened"],
    [".data-table tbody tr.inert td", "inert: a row of a table that cannot be opened"],
    [".node .twisty.at-limit", "inert: the tree goes no deeper here"],
]);
const FAINT_INK = /(^|[\s;{])(color|fill|stroke):\s*var\(--colour-faint\)/;

/** Every non-test source of the webviews. */
function sources(dir = webview) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return sources(full);
        return /\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [full] : [];
    });
}

/** Each line matching `pattern`, with the selector of the rule it sits in, or the line itself outside one. */
function uses(pattern) {
    const found = [];
    for (const file of sources()) {
        if (file.endsWith(path.join("shared", "tokens.ts")) || file.endsWith(path.join("shared", "rolePairs.ts"))) continue;
        if (file.endsWith(path.join("shared", "grounds.ts"))) continue;
        const lines = fs.readFileSync(file, "utf8").split("\n");
        lines.forEach((line, i) => {
            if (!pattern.test(line) || /^\s*(\/\/|\*|\/\*)/.test(line)) return;
            let selector = line.trim();
            if (line.includes("{")) {
                selector = line.split("{")[0].trim();
            } else if (/^\s+[a-z-]+:/.test(line)) {
                for (let j = i - 1; j >= 0; j--) {
                    if (!lines[j].includes("{")) continue;
                    selector = lines[j].split("{")[0].trim();
                    for (let k = j - 1; k >= 0 && /,\s*$/.test(lines[k]); k--) selector = `${lines[k].trim()} ${selector}`;
                    break;
                }
            }
            found.push({ where: `${path.relative(webview, file).replace(/\\/g, "/")}:${i + 1}`, selector });
        });
    }
    return found;
}

describe("the disabled colour", () => {
    it("is drawn only on a disabled control and the named few", () => {
        const stray = uses(FAINT_INK)
            .filter(({ selector }) => !DISABLED.test(selector) && !FAINT_KEPT.has(selector))
            .map(({ where, selector }) => `${where}  ${selector}`);

        assert.deepEqual(stray, []);
    });

    it("names no rule that no longer uses it", () => {
        const selectors = new Set(uses(FAINT_INK).map(({ selector }) => selector));

        for (const selector of FAINT_KEPT.keys()) {
            assert.ok(selectors.has(selector), `${selector} is named as kept and does not use the colour`);
        }
    });
});

describe("a button's fill colour", () => {
    it("is never the colour of a text or a glyph", () => {
        const stray = uses(/(^|[\s;{])color:\s*var\(--colour-action(-2)?(-hover)?\)/).map(
            ({ where, selector }) => `${where}  ${selector}`,
        );

        assert.deepEqual(stray, []);
    });
});

const STATE = /\.active\b|\.selected\b|\.set\b|\[aria-pressed="true"\]/;
const EDGE_KEPT = new Map([
    [".rotary-pos.active", "lit by a glow in the focus colour"],
    [".stage-chrome .ability-key.active", "edged in the focus colour"],
    [".search-plate .search-plate-modes .mode-selector button.active", "a segment of a mode selector, which lays the edge"],
    [".anim-set-pill.active", "its fill; the rule before it lays the edge"],
    [".several .selected .clip-wave", "a wash inside the selected clip, whose border is the edge"],
]);

/** Every rule that names a state in its selector and draws in the action's colour: where, selector, text. */
function stateRules() {
    const found = new Map();
    for (const file of sources()) {
        if (/shared[\\/](tokens|rolePairs|grounds)\.ts$/.test(file)) continue;
        const lines = fs.readFileSync(file, "utf8").split("\n");
        lines.forEach((line, i) => {
            if (!/var\(--colour-action\)/.test(line) || /^\s*(\/\/|\*|\/\*)/.test(line)) return;
            let start = i;
            while (start > 0 && !/\{\s*$/.test(lines[start])) start--;
            let end = i;
            while (end < lines.length - 1 && !/^\s*\}/.test(lines[end])) end++;
            let selector = lines[start].split("{")[0].trim();
            for (let k = start - 1; k >= 0 && /,\s*$/.test(lines[k]); k--) selector = `${lines[k].trim()} ${selector}`;
            if (!STATE.test(selector)) return;
            const where = `${path.relative(webview, file).replace(/\\/g, "/")}:${start + 1}`;
            found.set(where, { where, selector, text: lines.slice(start, end + 1).join("\n") });
        });
    }
    return [...found.values()];
}

describe("a state drawn in the action's colour", () => {
    it("lays the active edge round it", () => {
        const rules = stateRules();
        assert.ok(rules.length > 0, "no rule draws a state in the action's colour");

        const stray = rules
            .filter(({ selector, text }) => !EDGE_KEPT.has(selector) && !text.includes("var(--colour-action-edge)"))
            .map(({ where, selector }) => `${where}  ${selector}`);

        assert.deepEqual(stray, []);
    });

    it("names no rule that no longer draws one", () => {
        const selectors = new Set(stateRules().map(({ selector }) => selector));

        for (const selector of EDGE_KEPT.keys()) {
            assert.ok(selectors.has(selector), `${selector} is named as kept and draws no state in the action's colour`);
        }
    });
});

describe("a lifecycle colour of the story graph", () => {
    // Nothing sets --lifecycle-fired or --lifecycle-armed, so what the reader gets is the fallback:
    // a literal green or amber read off a dark theme, 1.80:1 as text on a light dock.
    it("falls back to a colour role, never a literal", () => {
        const stray = uses(/var\(--lifecycle-[a-z]+,\s*#[0-9a-fA-F]+\)/).map(({ where, selector }) => `${where}  ${selector}`);

        assert.deepEqual(stray, []);
    });
});

describe("a row's ground", () => {
    it("is never laid down without the colours that read on it", () => {
        const stray = [];
        for (const file of sources()) {
            if (/shared[\\/](tokens|rolePairs|grounds)\.ts$/.test(file)) continue;
            const lines = fs.readFileSync(file, "utf8").split("\n");
            lines.forEach((line, i) => {
                if (!/var\(--colour-(selected|selected-inactive|hover)\)/.test(line) || /^\s*(\/\/|\*|\/\*)/.test(line)) return;
                let start = i;
                while (start > 0 && !lines[start].includes("{")) start--;
                let end = i;
                while (end < lines.length - 1 && !lines[end].includes("}")) end++;
                const rule = lines.slice(start, end + 1).join("\n");
                if (!/\$\{(onSelected|onWash)\}/.test(rule)) {
                    stray.push(`${path.relative(webview, file).replace(/\\/g, "/")}:${i + 1}  ${lines[start].split("{")[0].trim()}`);
                }
            });
        }

        assert.deepEqual(stray, []);
    });
});

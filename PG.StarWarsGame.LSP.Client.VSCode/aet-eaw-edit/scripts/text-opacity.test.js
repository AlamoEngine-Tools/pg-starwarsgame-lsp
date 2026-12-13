// No rule of the shared chrome dims a text or an icon with opacity (#488).
//
// An opacity is not a colour: what the reader gets is the text's colour mixed with whatever lies
// under it, so the contrast it reaches belongs to no colour role and no test can hold it. Measured
// in the audit before this rule, 152 of the 247 places that fell short in a default theme did so
// through an opacity. Support text takes --colour-muted instead; a value takes the reading colour.
//
// What may still be dimmed: a disabled control, which is held to no ratio, and the few rules named
// below, each with its reason.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");

const webview = path.join(__dirname, "..", "src", "webview");
const SHARED_CHROME = ["shared/dockChrome.ts", "preview/previewShell.ts", "loc/locGridStyles.ts"];

const DISABLED = /:disabled|\.disabled\b|\[disabled\]|\[aria-disabled/;
const KEPT = new Map([
    [".bone-row.scaffold", "a lens: a row the tree's filter kept only to reach a match steps back whole"],
    [".bone-row .row-eye.eye-inherited", "inert: the eye of a row an ancestor hides cannot be pressed"],
    [".detent-track::after", "decoration: a tick on a slider's track, nothing to read"],
    [".layout-grid.arranging .panel-body", "a mode: while tiles are arranged their content steps back"],
    [".spacer-rule", "decoration: the rule beside a spacer row's label"],
]);

/** Every `opacity` below 1 in a stylesheet, with the selector of the rule it sits in. */
function dimmed(file) {
    const lines = fs.readFileSync(path.join(webview, file), "utf8").split("\n");
    const found = [];
    lines.forEach((line, i) => {
        const match = /opacity:\s*(0?\.\d+)/.exec(line);
        if (!match) return;
        let selector = "";
        if (line.includes("{")) {
            selector = line.split("{")[0].trim();
        } else {
            for (let j = i - 1; j >= 0; j--) {
                if (!lines[j].includes("{")) continue;
                selector = lines[j].split("{")[0].trim();
                // A selector list written over several lines.
                for (let k = j - 1; k >= 0 && /,\s*$/.test(lines[k]); k--) selector = `${lines[k].trim()} ${selector}`;
                break;
            }
        }
        found.push({ where: `${file}:${i + 1}`, selector, opacity: match[1] });
    });
    return found;
}

describe("opacity in the shared chrome", () => {
    for (const file of SHARED_CHROME) {
        it(`dims nothing in ${file} but a disabled control and the named few`, () => {
            const stray = dimmed(file)
                .filter(({ selector }) => !DISABLED.test(selector) && !KEPT.has(selector))
                .map(({ where, selector, opacity }) => `${where}  ${selector} { opacity: ${opacity} }`);

            assert.deepEqual(stray, []);
        });
    }

    it("names no rule that no longer dims anything", () => {
        const selectors = new Set(SHARED_CHROME.flatMap((file) => dimmed(file).map(({ selector }) => selector)));

        for (const selector of KEPT.keys()) {
            assert.ok(selectors.has(selector), `${selector} is named as kept and is not dimmed`);
        }
    });
});

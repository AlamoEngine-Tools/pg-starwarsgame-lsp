// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The rule for a class a stylesheet names and no component renders.

const assert = require('node:assert/strict');
const {describe, it} = require('node:test');

const {classesOf, unrendered} = require('./classUse');

const SHEET = 'export const Shell = styled.div`\n    .row {\n        color: red;\n    }\n    .row .ghost {\n        color: blue;\n    }\n`;\n';

/** The names reported for a stylesheet and one component beside it. */
function reported(component, sheet = SHEET) {
    return unrendered([
        {file: 'shell.ts', text: sheet},
        {file: 'panel.tsx', text: component},
    ]).map(u => u.name);
}

describe('the classes of a stylesheet', () => {
    it('are named by its selectors, each where it first stands', () => {
        assert.deepEqual(classesOf('\n    .a.b > .c-d:hover {\n    }\n    .a {\n    }\n'),
            [{name: 'a', index: 5}, {name: 'b', index: 7}, {name: 'c-d', index: 12}]);
    });

    it('are not read from a comment or a number', () => {
        assert.deepEqual(classesOf('/* .old */ .a { opacity: .5; }').map(c => c.name), ['a']);
    });

    it('are not read from an interpolation, whatever it nests', () => {
        const sheet = 'const Shell = styled.div`\n    .row { width: ${size.wide}; }\n'
            + '    ${names.map(n => `${n} {}`).join("\\n")}\n`;\n';
        assert.deepEqual(reported('const c = "row";', sheet), []);
    });
});

describe('a class no component renders', () => {
    it('is reported with its file and line', () => {
        assert.deepEqual(unrendered([
            {file: 'shell.ts', text: SHEET},
            {file: 'panel.tsx', text: 'export const X = <div className="row" />;\n'},
        ]), [{file: 'shell.ts', line: 5, name: 'ghost'}]);
    });

    it('is rendered by a word of a class list, however the list is put together', () => {
        assert.deepEqual(reported('export const X = <div className={on ? "row ghost" : "row"} />;'), []);
        assert.deepEqual(reported('const all = ["row", on && "ghost"].join(" ");'), []);
        assert.deepEqual(reported('const all = `row ${on} ghost`;'), []);
        assert.deepEqual(reported('document.body.classList.add("row", "ghost");'), []);
    });

    it('is rendered by a name whose end is filled in at run time', () => {
        const sheet = SHEET.replace('.ghost', '.sev-ghost');
        assert.deepEqual(reported('const c = `row sev-${severity}`;', sheet), []);
        assert.deepEqual(reported('const c = "row sev-" + severity;', sheet), []);
        assert.deepEqual(reported('const c = base + " row sev-" + severity + " on";', sheet), []);
    });

    it('is rendered by a name whose start is filled in at run time', () => {
        assert.deepEqual(reported('const c = `row ${kind}-ghost`;', SHEET.replace('.ghost', '.big-ghost')), []);
    });

    it('is not rendered by the same word in another place', () => {
        for (const other of [
            '// the ghost class',
            'import x from "./ghost";',
            'type K = "ghost" | "other";',
            'post({ type: "ghost" });',
            'if (kind === "ghost") {}',
            'switch (kind) { case "ghost": break; }',
            'l10n.t("a ghost appears");',
            'ghost();',
        ]) {
            assert.deepEqual(reported('const c = "row";\n' + other), ['ghost'], other);
        }
    });

    it('is not looked for in a test', () => {
        assert.deepEqual(unrendered([
            {file: 'shell.ts', text: SHEET},
            {file: 'panel.tsx', text: 'const c = "row";'},
            {file: 'panel.test.ts', text: 'const c = "ghost";'},
        ]).map(u => u.name), ['ghost']);
    });
});

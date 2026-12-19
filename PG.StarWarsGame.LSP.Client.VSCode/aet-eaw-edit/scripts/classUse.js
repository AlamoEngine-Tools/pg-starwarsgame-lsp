// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Which classes a stylesheet names that no component renders.
//
// A rule left behind when its component went is invisible: it matches nothing, so nothing looks
// wrong, and whoever reads the sheet takes it for a part of the page. The other direction is not a
// fault - a class without a rule is a hook for a test or a query.
//
// The sheets are style templates, the same three forms lint-styled-css.js reads. What a component can
// render is every word of every string that may end up in a class list. Strings that cannot - an
// import's path, a type, a message's type, the two sides of a comparison, a text for the reader - are
// left out, or a class named like a message would never be reported.

const ts = require('typescript');

/**
 * Classes the page gets from elsewhere, and why each stays.
 * VS Code puts `vscode-*` on the body; a codicon is named by the icon seam out of a table.
 */
const FROM_OUTSIDE = /^(vscode-|codicon)/;

/** Classes that are a value whole, so no string in the code spells them, and where each comes from. */
const FROM_A_VALUE = new Map([
    ['won', 'a battle\'s outcome as the server sends it, on the simulator\'s status'],
]);

/** The tagged templates and constants that hold a stylesheet. */
const SHEET_NAME = /(Css|Styles)$/;

/** Blanks what `pattern` matches, keeping every offset and line break. */
function blank(text, pattern) {
    return text.replace(pattern, m => m.replace(/[^\n]/g, ' '));
}

/** The class names a stylesheet's selectors name, each once, with the offset it first stands at. */
function classesOf(body) {
    const css = blank(body, /\/\*[\s\S]*?\*\//g);
    const found = new Map();
    for (const m of css.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) {
        if (!found.has(m[1])) {
            found.set(m[1], m.index);
        }
    }

    return [...found].map(([name, index]) => ({name, index}));
}

/** A stylesheet's own text and where it starts, with what is filled into it blanked. */
function sheetOf(node, text) {
    const start = node.getStart() + 1;
    let body = text.slice(start, node.getEnd() - 1);
    for (const span of ts.isTemplateExpression(node) ? node.templateSpans : []) {
        const from = span.expression.getFullStart() - start;
        const to = span.literal.getStart() - start;
        body = body.slice(0, from) + blank(body.slice(from, to), /[\s\S]+/) + body.slice(to);
    }

    return {start, body};
}

/** Whether a value is joined onto a string's left or right end by a chain of +. */
function joined(node) {
    const plus = n => ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken;
    const {parent} = node;
    if (!plus(parent)) {
        return {left: false, right: false};
    }
    const last = parent.right === node;

    return {left: last, right: !last || (plus(parent.parent) && parent.parent.left === parent)};
}

/** Whether a template literal is a stylesheet: styled.x, createGlobalStyle, or a constant named for one. */
function isSheet(node) {
    const parent = node.parent;
    if (ts.isTaggedTemplateExpression(parent)) {
        return /^(styled\b|createGlobalStyle$|css$|keyframes$)/.test(parent.tag.getText());
    }

    return ts.isVariableDeclaration(parent) && SHEET_NAME.test(parent.name.getText());
}

/** Whether a string stands where no class list is made. */
function isElsewhere(node) {
    const parent = node.parent;
    if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent) || ts.isLiteralTypeNode(parent) ||
        ts.isCaseClause(parent) || ts.isExternalModuleReference(parent)) {
        return true;
    }
    if (ts.isBinaryExpression(parent)) {
        const kind = parent.operatorToken.kind;
        return kind === ts.SyntaxKind.EqualsEqualsEqualsToken || kind === ts.SyntaxKind.ExclamationEqualsEqualsToken;
    }
    if (ts.isPropertyAssignment(parent)) {
        return parent.initializer !== node || parent.name.getText() === 'type';
    }

    return ts.isCallExpression(parent) && parent.expression.getText() === 'l10n.t';
}

/** Adds what one string can put in a class list: its words, and the open ends of a built name. */
function collect(text, opensLeft, opensRight, into) {
    const words = text.split(/[^\w-]+/);
    words.forEach((word, i) => {
        if (word === '') {
            return;
        }
        into.words.add(word);
        // The first word after a value and the last one before it are a name's two halves.
        if (opensRight && i === words.length - 1 && word.endsWith('-')) {
            into.starts.add(word);
        }
        if (opensLeft && i === 0 && word.startsWith('-')) {
            into.ends.add(word);
        }
    });
}

/** One source's stylesheets, and what its code can render. */
function read(file, text, into) {
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true,
        file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const sheets = [];

    const visit = node => {
        if (ts.isTemplateExpression(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
            if (isSheet(node)) {
                sheets.push(sheetOf(node, text));
                return;
            }
        }
        if (ts.isTemplateExpression(node) && !isElsewhere(node)) {
            collect(node.head.text, false, true, into);
            for (const span of node.templateSpans) {
                collect(span.literal.text, true, !ts.isTemplateTail(span.literal), into);
            }
        } else if (ts.isStringLiteralLike(node) && !isElsewhere(node)) {
            const {left, right} = joined(node);
            collect(node.text, left, right, into);
        }
        ts.forEachChild(node, visit);
    };
    visit(source);

    return sheets;
}

/** The classes the sheets of `sources` name and none of their components renders. */
function unrendered(sources) {
    const rendered = {words: new Set(), starts: new Set(), ends: new Set()};
    const named = [];
    for (const {file, text} of sources) {
        if (/\.test\.tsx?$/.test(file)) {
            continue;
        }
        for (const {start, body} of read(file, text, rendered)) {
            for (const {name, index} of classesOf(body)) {
                named.push({file, line: text.slice(0, start + index).split('\n').length, name});
            }
        }
    }

    const starts = [...rendered.starts];
    const ends = [...rendered.ends];
    return named.filter(({name}) => !FROM_OUTSIDE.test(name) && !FROM_A_VALUE.has(name) && !rendered.words.has(name) &&
        !starts.some(s => name.startsWith(s)) && !ends.some(s => name.endsWith(s)));
}

module.exports = {classesOf, unrendered};

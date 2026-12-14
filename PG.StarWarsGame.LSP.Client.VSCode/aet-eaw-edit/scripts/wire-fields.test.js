// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Every field of the protocol is named by the code that uses it. A field nobody reads is computed and
// sent with every answer, and one nobody writes is a question the server never gets asked; neither
// fails to compile on either side.
//
// By name, not by type: a field whose name another field shares passes although nobody reads it. The
// other way round there is no false alarm, so a name listed here is always worth a look.

const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const SRC = path.join(__dirname, '..', 'src');
const PROTOCOL = path.join(SRC, 'protocol');

/** Fields no client code names, and why each is sent all the same. */
const CARD = 'a mod places the encyclopedia card\'s rows with it, and the card does not follow that yet';
const NAMED_NOWHERE = new Map([
    ['iconY', CARD],
    ['classY', CARD],
    ['alignment', CARD],
]);

function sources(dir) {
    return fs.readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            return sources(full);
        }

        return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
    });
}

/** The fields a protocol file declares: name, and the interface or type that has it. */
function fieldsOf(file) {
    const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const found = [];
    const visit = (node, owner) => {
        const name = ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) ? node.name.text : owner;
        // A quoted name is a method in the map of requests, which ProtocolMethodContractTest holds.
        if (ts.isPropertySignature(node) && ts.isIdentifier(node.name)) {
            found.push({name: node.name.text, owner});
        }
        ts.forEachChild(node, child => visit(child, name));
    };
    visit(source, '');

    return found;
}

/** Every identifier and string in a source, which is every way to name a field. */
function namesIn(file) {
    const names = new Set();
    const visit = node => {
        if (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) {
            names.add(node.text);
        }
        ts.forEachChild(node, visit);
    };
    visit(ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true,
        file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS));

    return names;
}

describe('the protocol', () => {
    it('has no field that no client code names', () => {
        const used = new Set();
        for (const file of sources(SRC).filter(f => !f.startsWith(PROTOCOL + path.sep))) {
            for (const name of namesIn(file)) {
                used.add(name);
            }
        }
        const unused = sources(PROTOCOL).flatMap(fieldsOf).filter(f => !used.has(f.name));

        assert.deepEqual([...new Set(unused.filter(f => !NAMED_NOWHERE.has(f.name))
            .map(f => `${f.owner}.${f.name}`))].sort(), []);
        // A reason left behind after its field went, or found a reader, would excuse the next one.
        assert.deepEqual([...NAMED_NOWHERE.keys()].filter(name => !unused.some(f => f.name === name)), []);
    });
});

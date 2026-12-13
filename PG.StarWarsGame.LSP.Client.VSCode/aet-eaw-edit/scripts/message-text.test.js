// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A message is a type (#530): what shows one takes a `MessageText`, so a text that was not written as a
// message fails the type check, however it travelled. The lint read only a text written inside the
// call that shows it, and one passed through a variable - the mod path refusal - kept no full stop.
// Planted sources are checked beside the real ones, with the compiler the build uses.

const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const path = require('path');
const ts = require('typescript');

const CLIENT = path.join(__dirname, '..');

/** The type errors of one source, as if it stood in `src/`. */
function errorsOf(text) {
    const config = ts.getParsedCommandLineOfConfigFile(
        path.join(CLIENT, 'tsconfig.json'),
        {noEmit: true},
        {...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => assert.fail(String(d.messageText))},
    );
    const planted = path.join(CLIENT, 'src', 'planted.ts').replace(/\\/g, '/');
    const host = ts.createCompilerHost(config.options);
    const {getSourceFile, fileExists, readFile} = host;
    host.fileExists = (file) => file.replace(/\\/g, '/') === planted || fileExists(file);
    host.readFile = (file) => (file.replace(/\\/g, '/') === planted ? text : readFile(file));
    host.getSourceFile = (file, ...rest) =>
        file.replace(/\\/g, '/') === planted
            ? ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true)
            : getSourceFile(file, ...rest);
    const program = ts.createProgram([planted], config.options, host);
    return ts
        .getPreEmitDiagnostics(program, program.getSourceFile(planted))
        .map((d) => `TS${d.code} line ${d.file.getLineAndCharacterOfPosition(d.start).line + 1}`);
}

describe('a notification', () => {
    it('takes a marked text, through a variable too', () => {
        assert.deepEqual(
            errorsOf(
                'import * as vscode from "vscode";\n' +
                'import { notifyError } from "./notify";\n' +
                'import { sentence } from "./shared/messageText";\n' +
                'const text = sentence(vscode.l10n.t("The mod path has a space."));\n' +
                'void notifyError(text, { modal: true }, vscode.l10n.t("Open"));\n',
            ),
            [],
        );
    });

    it('refuses a text that was not marked, passed through a variable', () => {
        assert.deepEqual(
            errorsOf(
                'import * as vscode from "vscode";\n' +
                'import { notifyError } from "./notify";\n' +
                'const chain = { message: vscode.l10n.t("The mod path has a space") };\n' +
                'void notifyError(chain.message);\n',
            ),
            ['TS2345 line 4'],
        );
    });
});

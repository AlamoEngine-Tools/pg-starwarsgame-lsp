// Tests for scripts/third-party-notices.js. Run: node --test scripts/third-party-notices.test.js

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const SCRIPT = path.join(__dirname, 'third-party-notices.js');
const {HEADING, components, generate} = require('./third-party-notices.js');

function entry(kind, name, version, licence = 'MIT', more = {}) {
    const refs = kind === null
        ? []
        : [{referenceCategory: 'PACKAGE-MANAGER', referenceType: 'purl', referenceLocator: `pkg:${kind}/${name.replaceAll('@', '%40')}@${version}`}];
    return {name, versionInfo: version, licenseDeclared: licence, copyrightText: 'NOASSERTION', externalRefs: refs, ...more};
}

const SERVER = {
    packages: [
        entry(null, 'bin/Release', undefined, 'NOASSERTION'),
        entry('nuget', 'PG.StarWarsGame.LSP.Server', '0.6.0', 'NOASSERTION'),
        entry('nuget', 'YamlDotNet', '16.3.0'),
        entry('nuget', 'Serilog', '4.3.0', 'Apache-2.0', {copyrightText: 'Copyright (c) Serilog Contributors'}),
        entry('nuget', 'JsonSchema.Net', '9.1.3', 'LicenseRef-NuGet-JsonSchema.Net-9.1.3'),
        entry('nuget', 'Json.More.Net', '3.0.1', 'LicenseRef-NuGet-Json.More.Net-3.0.1'),
        entry('nuget', 'Pfim', '0.11.4', 'NOASSERTION'),
    ],
    hasExtractedLicensingInfos: [
        {licenseId: 'LicenseRef-NuGet-JsonSchema.Net-9.1.3', extractedText: 'MIT License\r\n\r\nCopyright (c) Greg Dennis\r\n'},
        {licenseId: 'LicenseRef-NuGet-Json.More.Net-3.0.1', extractedText: 'MIT License\n\nCopyright (c) Greg Dennis\n'},
    ],
};

const EXTENSION = {
    packages: [
        entry(null, 'sbom-extension', undefined, 'NOASSERTION'),
        entry('npm', 'react', '19.2.0'),
        entry('npm', 'elkjs', '0.8.2', 'EPL-2.0'),
        entry('npm', '@vscode/codicons', '0.0.45', 'CC-BY-4.0'),
    ],
};

/** A node_modules folder with the licence files the packages ship. */
function modules() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'notices-'));
    const write = (rel, text) => {
        fs.mkdirSync(path.dirname(path.join(root, rel)), {recursive: true});
        fs.writeFileSync(path.join(root, rel), text);
    };
    write('react/LICENSE', 'MIT License\n\nCopyright (c) Meta Platforms, Inc.\n');
    write('react/package.json', '{}');
    write('elkjs/LICENSE.md', 'Eclipse Public License - v 2.0\n');
    write('@vscode/codicons/LICENSE', 'Attribution 4.0 International\n');
    write('@vscode/codicons/LICENSE-CODE', 'MIT License\n\nCopyright (c) Microsoft Corporation.\n');
    return root;
}

const BY_HAND = 'Third-party software shipped with Empire at War Edit\n====================================================\n\nWritten by hand.\n';

test('components are the entries with an npm or a NuGet purl, the server itself left out, by name', () => {
    assert.deepEqual(components(SERVER).map(c => `${c.name} ${c.version}`),
        ['Json.More.Net 3.0.1', 'JsonSchema.Net 9.1.3', 'Pfim 0.11.4', 'Serilog 4.3.0', 'YamlDotNet 16.3.0']);
    assert.deepEqual(components(EXTENSION).map(c => `${c.name} ${c.version}`),
        ['@vscode/codicons 0.0.45', 'elkjs 0.8.2', 'react 19.2.0']);
});

test('every component gets a line of its own that begins with its name and version and goes on to its licence', () => {
    const root = modules();
    const lines = generate(BY_HAND, SERVER, EXTENSION, root).split('\n');
    fs.rmSync(root, {recursive: true, force: true});
    for (const expected of [
        '@vscode/codicons 0.0.45 - CC-BY-4.0',
        'elkjs 0.8.2 - EPL-2.0',
        'react 19.2.0 - MIT',
        'Serilog 4.3.0 - Apache-2.0',
        'YamlDotNet 16.3.0 - MIT',
        'JsonSchema.Net 9.1.3 - licence file of the package',
    ]) assert.ok(lines.includes(expected), `no line "${expected}"`);
    assert.ok(lines.some(line => line.startsWith('Pfim 0.11.4 - no licence named in the package')), 'Pfim');
    assert.ok(!lines.some(line => line.startsWith('PG.StarWarsGame.LSP.Server ')), 'the server is no third party');
});

test('what was written by hand stays in front, and a second run writes the same text', () => {
    const root = modules();
    const once = generate(BY_HAND, SERVER, EXTENSION, root);
    const twice = generate(once, SERVER, EXTENSION, root);
    fs.rmSync(root, {recursive: true, force: true});
    assert.ok(once.startsWith(BY_HAND.trimEnd()), 'the hand-written part is not in front');
    assert.equal(once.split('\n').filter(line => line === HEADING).length, 1);
    assert.equal(twice, once);
});

test('a package brings the licence files it ships, each under its name where there are several', () => {
    const root = modules();
    const text = generate(BY_HAND, SERVER, EXTENSION, root);
    fs.rmSync(root, {recursive: true, force: true});
    assert.match(text, /react 19\.2\.0 - MIT\nhttps:\/\/www\.npmjs\.com\/package\/react\/v\/19\.2\.0\n\nMIT License\n\nCopyright \(c\) Meta Platforms, Inc\./);
    assert.match(text, /elkjs 0\.8\.2 - EPL-2\.0\n[^\n]+\n\nEclipse Public License - v 2\.0/);
    assert.match(text, /LICENSE:\n\nAttribution 4\.0 International\n\nLICENSE-CODE:\n\nMIT License\n\nCopyright \(c\) Microsoft Corporation\./);
});

test('a NuGet package brings the licence file the SBOM holds, its copyright line, and a text once', () => {
    const root = modules();
    const text = generate(BY_HAND, SERVER, EXTENSION, root);
    fs.rmSync(root, {recursive: true, force: true});
    assert.match(text, /Serilog 4\.3\.0 - Apache-2\.0\nhttps:\/\/www\.nuget\.org\/packages\/Serilog\/4\.3\.0\nCopyright \(c\) Serilog Contributors\n/);
    // Json.More.Net comes first by name and carries the text; JsonSchema.Net has it word for word.
    assert.match(text, /Json\.More\.Net 3\.0\.1 - licence file of the package\n[^\n]+\n\nMIT License\n\nCopyright \(c\) Greg Dennis\n/);
    assert.match(text, /JsonSchema\.Net 9\.1\.3 - licence file of the package\n[^\n]+\n\nLicence text: as for Json\.More\.Net 3\.0\.1 above\.\n/);
    assert.equal(text.split('Copyright (c) Greg Dennis').length - 1, 1);
});

test('the command writes the file in place and fails on an SBOM without components', () => {
    const root = modules();
    const notices = path.join(root, 'ThirdPartyNotices.txt');
    const server = path.join(root, 'server.json');
    const extension = path.join(root, 'extension.json');
    fs.writeFileSync(notices, BY_HAND);
    fs.writeFileSync(server, JSON.stringify(SERVER));
    fs.writeFileSync(extension, JSON.stringify(EXTENSION));
    const run = () => spawnSync(process.execPath,
        [SCRIPT, '--notices', notices, '--server', server, '--extension', extension, '--modules', root], {encoding: 'utf8'});

    const written = run();
    assert.equal(written.status, 0, written.stderr);
    assert.ok(fs.readFileSync(notices, 'utf8').includes('elkjs 0.8.2 - EPL-2.0'));

    fs.writeFileSync(extension, JSON.stringify({packages: [entry(null, 'sbom-extension', undefined)]}));
    const empty = run();
    fs.rmSync(root, {recursive: true, force: true});
    assert.notEqual(empty.status, 0);
    assert.match(empty.stderr, /extension/);
});

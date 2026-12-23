// Tests for scripts/check-vsix.ps1. Run: node --test scripts/check-vsix.test.js
//
// The package the Marketplace serves is all a reader gets: the SBOMs are attached to the GitHub
// release, not to it. So the notices inside the package have to name every component the two
// SBOMs list, and the check holds a package to that.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const SCRIPT = path.join(__dirname, 'check-vsix.ps1');

function findPwsh() {
    const probe = spawnSync('pwsh', ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.Major'], {encoding: 'utf8'});
    return probe.status === 0 ? 'pwsh' : null;
}

const PWSH = findPwsh();
const skip = PWSH === null ? 'pwsh is not installed' : false;

// An SBOM entry as Syft writes one: a name, a version and, for a package, its purl.
function entry(kind, name, version) {
    const refs = kind === null
        ? []
        : [{referenceCategory: 'PACKAGE-MANAGER', referenceType: 'purl', referenceLocator: `pkg:${kind}/${encodeURIComponent(name)}@${version}`}];
    return {name, SPDXID: `SPDXRef-${name}`, versionInfo: version, licenseDeclared: 'MIT', externalRefs: refs};
}

const SERVER = [entry(null, 'bin/Release', undefined), entry('nuget', 'PG.StarWarsGame.LSP.Server', '0.6.0'), entry('nuget', 'Serilog', '4.3.0'), entry('nuget', 'YamlDotNet', '16.3.0')];
const EXTENSION = [entry(null, 'sbom-extension', undefined), entry('npm', 'elkjs', '0.8.2'), entry('npm', '@vscode/codicons', '0.0.45'), entry('npm', 'react', '19.2.0'), entry('npm', 'react-dom', '19.2.0')];

const EVERY_COMPONENT = [
    'Serilog 4.3.0 - Apache-2.0',
    'YamlDotNet 16.3.0 - MIT',
    'elkjs 0.8.2 - EPL-2.0',
    '@vscode/codicons 0.0.45 - CC-BY-4.0',
    'react 19.2.0 - MIT',
    'react-dom 19.2.0 - MIT',
];

/** A package with the given notices, or without a file `leaveOut` names, and the two SBOMs beside it. */
function fixture(notices, leaveOut = null) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'checkvsix-'));
    const files = {
        'extension/server/PG.StarWarsGame.LSP.Server.exe': 'server',
        'extension/server/emmylua/emmylua_ls.exe': 'analyzer',
        'extension/server/dotnet/LICENSE.TXT': 'The MIT License (MIT)',
        'extension/server/dotnet/THIRD-PARTY-NOTICES.TXT': 'notices of the runtime',
        'extension/ThirdPartyNotices.txt': notices,
    };
    for (const [rel, text] of Object.entries(files)) {
        if (rel === leaveOut) continue;
        fs.mkdirSync(path.dirname(path.join(root, rel)), {recursive: true});
        fs.writeFileSync(path.join(root, rel), text);
    }
    const vsix = path.join(root, 'package.zip');
    const zipped = spawnSync(PWSH, ['-NoProfile', '-NonInteractive', '-Command',
        `Compress-Archive -Path '${path.join(root, 'extension')}' -DestinationPath '${vsix}'`], {encoding: 'utf8', timeout: 60000});
    assert.equal(zipped.status, 0, zipped.stderr);
    const sbom = (name, packages) => {
        const file = path.join(root, name);
        fs.writeFileSync(file, JSON.stringify({spdxVersion: 'SPDX-2.3', SPDXID: 'SPDXRef-DOCUMENT', packages}));
        return file;
    };
    return {root, vsix, server: sbom('server.sbom.spdx.json', SERVER), extension: sbom('extension.sbom.spdx.json', EXTENSION)};
}

function run(fx) {
    const args = ['-NoProfile', '-NonInteractive', '-File', SCRIPT, fx.vsix, '-ServerSbom', fx.server, '-ExtensionSbom', fx.extension];
    const result = spawnSync(PWSH, args, {encoding: 'utf8', timeout: 60000});
    fs.rmSync(fx.root, {recursive: true, force: true});
    return {status: result.status, output: `${result.stdout}\n${result.stderr}`};
}

test('a package whose notices name every component of the two SBOMs passes', {skip}, () => {
    const result = run(fixture(['Written by hand', '', ...EVERY_COMPONENT].join('\n')));
    assert.equal(result.status, 0, result.output);
});

test('the server itself and an entry that is no package are not asked for', {skip}, () => {
    const notices = EVERY_COMPONENT.join('\r\n');
    assert.doesNotMatch(notices, /PG\.StarWarsGame\.LSP\.Server|sbom-extension|bin\/Release/);
    assert.equal(run(fixture(notices)).status, 0);
});

test('a package whose notices leave a component of the extension out fails, and says which', {skip}, () => {
    const result = run(fixture(EVERY_COMPONENT.filter(line => !line.startsWith('elkjs')).join('\n')));
    assert.notEqual(result.status, 0);
    assert.match(result.output, /elkjs 0\.8\.2/);
    assert.doesNotMatch(result.output, /react 19\.2\.0/);
});

test('a package whose notices leave a library of the server out fails, and says which', {skip}, () => {
    const result = run(fixture(EVERY_COMPONENT.filter(line => !line.startsWith('YamlDotNet')).join('\n')));
    assert.notEqual(result.status, 0);
    assert.match(result.output, /YamlDotNet 16\.3\.0/);
});

test('a component is named by a line of its own: another name that begins like it does not count', {skip}, () => {
    // "react-dom 19.2.0" names no "react 19.2.0", and a sentence that mentions a package names none.
    const notices = [...EVERY_COMPONENT.filter(line => !line.startsWith('react ')), 'This bundles react 19.2.0 too.'].join('\n');
    const result = run(fixture(notices));
    assert.notEqual(result.status, 0);
    assert.match(result.output, /react 19\.2\.0/);
    assert.doesNotMatch(result.output, /react-dom/);
});

test('another version of a component does not count', {skip}, () => {
    const result = run(fixture(EVERY_COMPONENT.map(line => line.replace('Serilog 4.3.0', 'Serilog 4.2.0')).join('\n')));
    assert.notEqual(result.status, 0);
    assert.match(result.output, /Serilog 4\.3\.0/);
});

test('a package without the bundled server still fails', {skip}, () => {
    const result = run(fixture(EVERY_COMPONENT.join('\n'), 'extension/server/PG.StarWarsGame.LSP.Server.exe'));
    assert.notEqual(result.status, 0);
    assert.match(result.output, /PG\.StarWarsGame\.LSP\.Server\.exe/);
});

test('a package without the notices of the .NET runtime the server carries fails', {skip}, () => {
    const result = run(fixture(EVERY_COMPONENT.join('\n'), 'extension/server/dotnet/THIRD-PARTY-NOTICES.TXT'));
    assert.notEqual(result.status, 0);
    assert.match(result.output, /dotnet\/THIRD-PARTY-NOTICES\.TXT/);
});

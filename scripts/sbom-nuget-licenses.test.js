// Tests for scripts/sbom-nuget-licenses.ps1. Run: node --test scripts/sbom-nuget-licenses.test.js

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const SCRIPT = path.join(__dirname, 'sbom-nuget-licenses.ps1');

function findPwsh() {
    const probe = spawnSync('pwsh', ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.Major'], {encoding: 'utf8'});
    return probe.status === 0 ? 'pwsh' : null;
}

const PWSH = findPwsh();
const skip = PWSH === null ? 'pwsh is not installed' : false;

// An entry as Syft writes one it found through a deps.json: a nuget purl and no licence.
function entry(name, version) {
    return {
        name,
        SPDXID: `SPDXRef-Package-dotnet-${name}-${version}`,
        versionInfo: version,
        licenseConcluded: 'NOASSERTION',
        licenseDeclared: 'NOASSERTION',
        externalRefs: [{referenceCategory: 'PACKAGE-MANAGER', referenceType: 'purl', referenceLocator: `pkg:nuget/${name}@${version}`}],
    };
}

// The NuGet global packages folder lays a package out as <id>/<version>/<id>.nuspec, all lower case.
function cachePackage(fx, id, version, licenseXml, files = {}) {
    const dir = path.join(fx.cache, id.toLowerCase(), version.toLowerCase());
    fs.mkdirSync(dir, {recursive: true});
    const nuspec =
        '<?xml version="1.0" encoding="utf-8"?>\n' +
        '<package xmlns="http://schemas.microsoft.com/packaging/2013/05/nuspec.xsd">\n' +
        `  <metadata>\n    <id>${id}</id>\n    <version>${version}</version>\n    ${licenseXml}\n  </metadata>\n</package>\n`;
    fs.writeFileSync(path.join(dir, `${id.toLowerCase()}.nuspec`), nuspec);
    for (const [rel, text] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), {recursive: true});
        fs.writeFileSync(path.join(dir, rel), text);
    }
}

// entries: SBOM entries. libraries: deps.json "libraries", keyed "<name>/<version>", value its type.
// Every entry is a package library unless `libraries` says otherwise or leaves it out with null.
function fixture(entries, libraries = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sbomlic-'));
    const fx = {cache: path.join(root, 'packages'), build: path.join(root, 'bin', 'Release'), sbom: path.join(root, 'server.sbom.spdx.json')};
    fs.mkdirSync(fx.cache, {recursive: true});
    fs.mkdirSync(path.join(fx.build, 'net10.0'), {recursive: true});
    const libs = {};
    for (const e of entries) libs[`${e.name}/${e.versionInfo}`] = {type: 'package'};
    for (const [key, type] of Object.entries(libraries)) {
        if (type === null) delete libs[key];
        else libs[key] = {type};
    }
    fs.writeFileSync(path.join(fx.build, 'net10.0', 'App.deps.json'), JSON.stringify({targets: {}, libraries: libs}));
    const doc = {
        spdxVersion: 'SPDX-2.3',
        SPDXID: 'SPDXRef-DOCUMENT',
        packages: [{name: 'bin/Release', SPDXID: 'SPDXRef-DocumentRoot', licenseConcluded: 'NOASSERTION', licenseDeclared: 'NOASSERTION'}, ...entries],
        relationships: [],
    };
    fs.writeFileSync(fx.sbom, JSON.stringify(doc));
    return fx;
}

function run(fx) {
    const args = ['-NoProfile', '-NonInteractive', '-File', SCRIPT, '-Sbom', fx.sbom, '-BuildOutput', fx.build, '-PackagesRoot', fx.cache];
    const r = spawnSync(PWSH, args, {encoding: 'utf8', timeout: 60000});
    return {status: r.status, out: r.stdout + r.stderr, doc: JSON.parse(fs.readFileSync(fx.sbom, 'utf8'))};
}

const byName = (doc, name, version) => doc.packages.find((p) => p.name === name && (!version || p.versionInfo === version));

test('a licence expression becomes the declared licence', {skip}, () => {
    const fx = fixture([entry('Some.Package', '1.2.3')]);
    cachePackage(fx, 'Some.Package', '1.2.3', '<license type="expression">MIT OR Apache-2.0</license>');
    const r = run(fx);
    assert.equal(r.status, 0, r.out);
    const p = byName(r.doc, 'Some.Package');
    assert.equal(p.licenseDeclared, 'MIT OR Apache-2.0');
    assert.equal(p.licenseConcluded, 'NOASSERTION');
    assert.match(r.out, /Declared licence set on 1 of 1 NuGet packages/);
});

test('the cache folder is found by lower-case id and version', {skip}, () => {
    const fx = fixture([entry('Mixed.Case', '2.0.0-Beta1')]);
    cachePackage(fx, 'Mixed.Case', '2.0.0-Beta1', '<license type="expression">BSD-3-Clause</license>');
    const r = run(fx);
    assert.equal(r.status, 0, r.out);
    assert.equal(byName(r.doc, 'Mixed.Case').licenseDeclared, 'BSD-3-Clause');
});

// A licence asks that its copyright notice travels with its text. The package names the line in its
// .nuspec; the notices inside the VSIX are written from this SBOM and take it from here.
test('the copyright line of a package becomes its copyright text, and one without stays as it was', {skip}, () => {
    const fx = fixture([{...entry('With.Line', '1.0.0'), copyrightText: 'NOASSERTION'}, {...entry('Without.Line', '1.0.0'), copyrightText: 'NOASSERTION'},
        {...entry('No.License', '1.0.0'), copyrightText: 'NOASSERTION'}]);
    cachePackage(fx, 'With.Line', '1.0.0', '<license type="expression">MIT</license>\n    <copyright>  Copyright (c) 2026 Some Author  </copyright>');
    cachePackage(fx, 'Without.Line', '1.0.0', '<license type="expression">MIT</license>');
    cachePackage(fx, 'No.License', '1.0.0', '<copyright>Some Author</copyright>');
    const r = run(fx);
    assert.equal(r.status, 0, r.out);
    assert.equal(byName(r.doc, 'With.Line').copyrightText, 'Copyright (c) 2026 Some Author');
    assert.equal(byName(r.doc, 'Without.Line').copyrightText, 'NOASSERTION');
    assert.equal(byName(r.doc, 'No.License').copyrightText, 'Some Author');
});

test('a licence file becomes a LicenseRef carrying the file text', {skip}, () => {
    const fx = fixture([entry('File.Licensed', '4.5.6')]);
    cachePackage(fx, 'File.Licensed', '4.5.6', '<license type="file">docs/LICENSE.txt</license>', {
        'docs/LICENSE.txt': 'Custom terms.\n',
    });
    const r = run(fx);
    assert.equal(r.status, 0, r.out);
    const p = byName(r.doc, 'File.Licensed');
    assert.equal(p.licenseDeclared, 'LicenseRef-NuGet-File.Licensed-4.5.6');
    const info = r.doc.hasExtractedLicensingInfos.find((i) => i.licenseId === p.licenseDeclared);
    assert.ok(info, 'no hasExtractedLicensingInfos entry for the LicenseRef');
    assert.equal(info.extractedText, 'Custom terms.\n');
});

test('a licenseUrl alone stays NOASSERTION and is reported', {skip}, () => {
    const fx = fixture([entry('Url.Only', '1.0.0')]);
    cachePackage(fx, 'Url.Only', '1.0.0', '<licenseUrl>https://example.org/license</licenseUrl>');
    const r = run(fx);
    assert.equal(r.status, 0, r.out);
    assert.equal(byName(r.doc, 'Url.Only').licenseDeclared, 'NOASSERTION');
    assert.match(r.out, /Url\.Only 1\.0\.0 - https:\/\/example\.org\/license/);
});

test('a package missing from the cache fails the run and leaves the SBOM untouched', {skip}, () => {
    const fx = fixture([entry('Not.Restored', '1.0.0')]);
    const before = fs.readFileSync(fx.sbom, 'utf8');
    const r = run(fx);
    assert.notEqual(r.status, 0);
    assert.match(r.out, /Not\.Restored 1\.0\.0/);
    assert.equal(fs.readFileSync(fx.sbom, 'utf8'), before);
});

test('project and reference libraries are not NuGet packages: left alone and reported', {skip}, () => {
    const fx = fixture([entry('My.App', '0.5.2'), entry('Sibling.Assembly', '0.0.0.0')], {
        'My.App/0.5.2': 'project',
        'Sibling.Assembly/0.0.0.0': 'reference',
    });
    const r = run(fx);
    assert.equal(r.status, 0, r.out);
    assert.equal(byName(r.doc, 'My.App').licenseDeclared, 'NOASSERTION');
    assert.equal(byName(r.doc, 'Sibling.Assembly').licenseDeclared, 'NOASSERTION');
    assert.match(r.out, /My\.App 0\.5\.2 - project/);
    assert.match(r.out, /Sibling\.Assembly 0\.0\.0\.0 - reference/);
    assert.match(r.out, /Declared licence set on 0 of 0 NuGet packages/);
});

test('an entry deps.json does not list is left alone and reported', {skip}, () => {
    // Syft also lists a package's runtimeTargets asset under the DLL's file version.
    const fx = fixture([entry('Some.Package', '11.0.1'), entry('Some.Package', '11.0.126.57004')], {
        'Some.Package/11.0.126.57004': null,
    });
    cachePackage(fx, 'Some.Package', '11.0.1', '<license type="expression">MIT</license>');
    const r = run(fx);
    assert.equal(r.status, 0, r.out);
    assert.equal(byName(r.doc, 'Some.Package', '11.0.1').licenseDeclared, 'MIT');
    assert.equal(byName(r.doc, 'Some.Package', '11.0.126.57004').licenseDeclared, 'NOASSERTION');
    assert.match(r.out, /Some\.Package 11\.0\.126\.57004 - not in any deps\.json/);
});

test('packages that are not NuGet packages are left alone', {skip}, () => {
    const fx = fixture([entry('Some.Package', '1.0.0')]);
    cachePackage(fx, 'Some.Package', '1.0.0', '<license type="expression">MIT</license>');
    const r = run(fx);
    assert.equal(r.status, 0, r.out);
    assert.equal(byName(r.doc, 'bin/Release').licenseDeclared, 'NOASSERTION');
    assert.equal(r.doc.packages.length, 2);
});

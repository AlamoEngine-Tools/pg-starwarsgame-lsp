// Completes the extension's ThirdPartyNotices.txt with every component the two SBOMs list.
//
//   node scripts/third-party-notices.js --notices <ThirdPartyNotices.txt> --server <spdx.json>
//        --extension <spdx.json> --modules <node_modules>
//
// The SBOMs are attached to the GitHub release; the package the Marketplace serves holds the
// notices alone. So the build writes the components into them: for each, a line
// "<name> <version> - <licence>", where the package can be found, its copyright line where the
// SBOM has one, and the licence text the package ships. scripts/check-vsix.ps1 holds a package to
// that line for every component.
//
// What a generator cannot produce is written by hand, in the tracked file: the entries of the
// bundled analyzer and the icon sets, what a licence asks for beyond its text, and the libraries
// built from source. That part stays in front; everything from the heading below is written new
// on every run.

'use strict';

const fs = require('node:fs');
const path = require('node:path');

/** The heading the generated part begins with. Everything before it is written by hand. */
const HEADING = 'Components of this build';

/** The artifact the server SBOM describes is in its own list; it is no third party's. */
const OWN = new Set(['PG.StarWarsGame.LSP.Server']);

const RULE = '-'.repeat(72);

function purlOf(entry) {
    return (entry.externalRefs ?? []).find(ref => ref.referenceType === 'purl')?.referenceLocator ?? '';
}

/** The components of an SBOM: its entries with an npm or a NuGet purl, the server itself left out, by name. */
function components(sbom) {
    const found = [];
    for (const entry of sbom.packages ?? []) {
        const kind = /^pkg:(npm|nuget)\//.exec(purlOf(entry))?.[1];
        if (!kind || OWN.has(entry.name)) continue;
        const declared = entry.licenseDeclared && entry.licenseDeclared !== 'NOASSERTION' ? entry.licenseDeclared : null;
        const copyright = entry.copyrightText && entry.copyrightText !== 'NOASSERTION' ? entry.copyrightText.trim() : null;
        found.push({kind, name: entry.name, version: entry.versionInfo, licence: declared, copyright});
    }
    return found.sort((a, b) =>
        a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1
            : String(a.version).localeCompare(String(b.version)));
}

/** The licence files a package ships in a node_modules folder, by file name. */
function licenceFiles(modules, name) {
    const dir = path.join(modules, ...name.split('/'));
    if (!modules || !fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, {withFileTypes: true})
        .filter(file => file.isFile() && /^licen[sc]e/i.test(file.name))
        .map(file => file.name)
        .sort()
        .map(file => ({file, text: fs.readFileSync(path.join(dir, file), 'utf8')}));
}

function tidy(text) {
    return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n').map(line => line.trimEnd()).join('\n').trim();
}

/** One component's entry: its line, where it is found, its copyright line and its licence texts. */
function entryOf(component, texts, seen) {
    const label = `${component.name} ${component.version}`;
    const fromFile = component.licence?.startsWith('LicenseRef-');
    const licence = fromFile ? 'licence file of the package'
        : component.licence ?? 'no licence named in the package, see the entries written by hand';
    const where = component.kind === 'npm'
        ? `https://www.npmjs.com/package/${component.name}/v/${component.version}`
        : `https://www.nuget.org/packages/${component.name}/${component.version}`;
    const lines = [`${label} - ${licence}`, where];
    if (component.copyright) lines.push(component.copyright);

    for (const {file, text} of texts) {
        const body = tidy(text);
        if (body === '') continue;
        lines.push('');
        if (texts.length > 1) lines.push(`${file}:`, '');
        // A text another package has word for word is said once.
        const first = seen.get(body);
        if (first) {
            lines.push(`Licence text: as for ${first} above.`);
        } else {
            seen.set(body, label);
            lines.push(body);
        }
    }
    return lines.join('\n');
}

function section(title, list, textsOf, seen) {
    return [title, '-'.repeat(title.length), '', list.map(c => entryOf(c, textsOf(c), seen)).join(`\n\n${RULE}\n\n`)].join('\n');
}

/**
 * The notices: what was written by hand, then every component of the two SBOMs.
 * @param {string} notices The notices as they are; a generated part from an earlier run is replaced.
 * @param {object} server The server's SPDX document.
 * @param {object} extension The extension's SPDX document.
 * @param {string} modules The node_modules folder the extension's licence files are read from.
 */
function generate(notices, server, extension, modules) {
    const lines = notices.replace(/\r\n?/g, '\n').split('\n');
    const at = lines.indexOf(HEADING);
    const byHand = (at < 0 ? lines : lines.slice(0, at)).join('\n').trimEnd();

    const extracted = new Map((server.hasExtractedLicensingInfos ?? []).map(info => [info.licenseId, info.extractedText]));
    const seen = new Map();
    const ofExtension = component => licenceFiles(modules, component.name);
    const ofServer = component => extracted.has(component.licence)
        ? [{file: 'licence file', text: extracted.get(component.licence)}]
        : [];

    return [
        byHand,
        '',
        '',
        HEADING,
        '='.repeat(HEADING.length),
        '',
        'Every package the software bills of materials of this build list, for the extension and for',
        'the language server: the licence each declares, where the package is found, and the licence',
        'text where the package ships one. A text that another package has word for word is given',
        'once.',
        '',
        section('The extension', components(extension), ofExtension, seen),
        '',
        '',
        section('The language server', components(server), ofServer, seen),
        '',
    ].join('\n');
}

function main(argv) {
    const options = {};
    for (let i = 0; i < argv.length; i += 2) {
        if (!/^--(notices|server|extension|modules)$/.test(argv[i]) || argv[i + 1] === undefined)
            throw new Error(`unexpected argument ${argv[i]}; see the head of this script`);
        options[argv[i].slice(2)] = argv[i + 1];
    }
    for (const name of ['notices', 'server', 'extension', 'modules'])
        if (!options[name]) throw new Error(`--${name} is missing`);

    const read = name => {
        const sbom = JSON.parse(fs.readFileSync(options[name], 'utf8'));
        const count = components(sbom).length;
        if (count === 0) throw new Error(`the ${name} SBOM ${options[name]} lists no component`);
        return {sbom, count};
    };
    const server = read('server');
    const extension = read('extension');
    if (!fs.existsSync(options.modules)) throw new Error(`no folder ${options.modules}`);

    const text = generate(fs.readFileSync(options.notices, 'utf8'), server.sbom, extension.sbom, options.modules);
    fs.writeFileSync(options.notices, text);
    console.log(`${options.notices}: ${extension.count} components of the extension, ${server.count} of the server`);
}

if (require.main === module) {
    try {
        main(process.argv.slice(2));
    } catch (error) {
        console.error(`third-party-notices: ${error.message}`);
        process.exit(1);
    }
}

module.exports = {HEADING, components, generate};

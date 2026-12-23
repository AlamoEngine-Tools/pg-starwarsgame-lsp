// Guards what the workflows run. Run: node --test scripts/workflows.test.js
//
// A job that fetches its tool when it runs gets whatever the registry serves that day, and the
// publish job would do so with the Marketplace token in reach. An action named by a tag runs
// whatever the tag points at when the job starts. So no tool is downloaded by npx - it comes from
// the extension's lock file - and every action is named by its commit, with the release that
// commit is in a comment beside it, which is the form Dependabot keeps current.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const WORKFLOWS = path.resolve(__dirname, '..', '.github', 'workflows');

/** Every workflow file, as its name and its lines. */
function workflows() {
    return fs.readdirSync(WORKFLOWS)
        .filter(file => /\.ya?ml$/.test(file))
        .map(file => ({file, lines: fs.readFileSync(path.join(WORKFLOWS, file), 'utf8').split(/\r?\n/)}));
}

/** A line's place, for a message a reader can go to. */
function at(file, index) {
    return `${file}:${index + 1}`;
}

/** The lines of a workflow that are no comment, each with its index. */
function commands(lines) {
    return lines.map((text, index) => ({text, index})).filter(line => !/^\s*#/.test(line.text));
}

/** The jobs of a workflow: each job's name and its lines, comments left out. */
function jobs(lines) {
    const found = [];
    let inJobs = false;
    for (const line of commands(lines)) {
        if (/^jobs:\s*$/.test(line.text)) {
            inJobs = true;
            continue;
        }
        if (!inJobs) continue;
        if (/^\S/.test(line.text)) break;
        const name = /^ {2}([\w-]+):\s*$/.exec(line.text);
        if (name) found.push({name: name[1], lines: []});
        else if (found.length > 0) found[found.length - 1].lines.push(line);
    }
    return found;
}

test('there are workflows to read, and each has jobs', () => {
    const all = workflows();
    assert.ok(all.length >= 3, `expected the three workflows under ${WORKFLOWS}, found ${all.length}`);
    for (const {file, lines} of all) assert.ok(jobs(lines).length > 0, `${file} has no job this test can read`);
});

test('no workflow downloads a tool with npx', () => {
    const offenders = [];
    for (const {file, lines} of workflows())
        for (const {text, index} of commands(lines))
            if (/\bnpx\b/.test(text) && (!/\bnpx\s+--no-install\b/.test(text) || /\s(--yes|-y)\b/.test(text)))
                offenders.push(`${at(file, index)}: ${text.trim()}`);
    assert.deepEqual(offenders, [], 'npx must run with --no-install, on what npm ci put there from the lock file');
});

test('a job that runs a tool with npx has installed from the lock file before', () => {
    const offenders = [];
    for (const {file, lines} of workflows())
        for (const job of jobs(lines)) {
            let installed = false;
            for (const {text, index} of job.lines) {
                if (/\bnpm ci\b/.test(text)) installed = true;
                if (/\bnpx\b/.test(text) && !installed) offenders.push(`${at(file, index)} (job ${job.name})`);
            }
        }
    assert.deepEqual(offenders, [], 'npm ci must come before npx in the same job');
});

test('the job that holds the Marketplace token runs no install script', () => {
    const offenders = [];
    let holders = 0;
    for (const {file, lines} of workflows())
        for (const job of jobs(lines)) {
            if (!job.lines.some(line => /\bVSCE_PAT\b/.test(line.text))) continue;
            holders++;
            for (const {text, index} of job.lines)
                if (/\bnpm (ci|install)\b/.test(text) && !/--ignore-scripts\b/.test(text))
                    offenders.push(`${at(file, index)} (job ${job.name})`);
        }
    assert.equal(holders, 1, 'expected exactly one job that names VSCE_PAT');
    assert.deepEqual(offenders, [], 'an install in that job must pass --ignore-scripts');
});

test('every action is named by a commit, with its release in a comment', () => {
    const offenders = [];
    let seen = 0;
    for (const {file, lines} of workflows())
        for (const {text, index} of commands(lines)) {
            const use = /^\s*(?:-\s+)?uses:\s*(\S+)(.*)$/.exec(text);
            if (!use) continue;
            const [, action, rest] = use;
            // A workflow of this repository, called as it is at this commit.
            if (action.startsWith('./')) continue;
            seen++;
            if (!/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/.test(action) || !/^\s+#\s*v\d+(\.\d+){2}\s*$/.test(rest))
                offenders.push(`${at(file, index)}: ${text.trim()}`);
        }
    assert.ok(seen > 0, 'no action found - did the form of a uses line change?');
    assert.deepEqual(offenders, [], 'expected "uses: owner/name@<40 hex digits> # v1.2.3"');
});

// The package check takes the two SBOMs as it likes for a package built by hand; a workflow has both,
// and a call without them would leave the notices of a released package unchecked.
test('every workflow call of the package check passes both SBOMs', () => {
    const offenders = [];
    let calls = 0;
    for (const {file, lines} of workflows())
        for (const {text, index} of commands(lines)) {
            if (!/check-vsix\.ps1/.test(text)) continue;
            calls++;
            if (!/-ServerSbom\s+\S+/.test(text) || !/-ExtensionSbom\s+\S+/.test(text)) offenders.push(at(file, index));
        }
    assert.equal(calls, 2, 'expected the package check in the test and in the release workflow');
    assert.deepEqual(offenders, []);
});

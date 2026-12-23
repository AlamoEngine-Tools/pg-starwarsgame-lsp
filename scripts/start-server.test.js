// Tests for scripts/start-server.js. Run: node --test scripts/start-server.test.js
//
// The script is the one automated start the shipped server gets in CI, so what it lets through
// matters as much as what it stops: each way a start can go wrong is played by a stand-in server.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const SCRIPT = path.join(__dirname, 'start-server.js');
const FAKE = path.join(__dirname, 'start-server.fake-server.js');

/** Runs the script on a workspace and a schema folder of its own, against the stand-in in the given mode. */
function start(mode, more = []) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'start-server-test-'));
    fs.mkdirSync(path.join(root, 'workspace', 'Data', 'XML'), {recursive: true});
    fs.writeFileSync(path.join(root, 'workspace', 'Data', 'XML', 'Units.xml'), '<Units/>');
    fs.mkdirSync(path.join(root, 'schema'));
    const args = [SCRIPT, '--server', process.execPath, '--server-arg', FAKE, '--server-arg', mode,
        '--workspace', path.join(root, 'workspace'), '--schema', path.join(root, 'schema'), ...more];
    const result = spawnSync(process.execPath, args, {encoding: 'utf8', timeout: 60000});
    const kept = fs.readdirSync(path.join(root, 'workspace', 'Data', 'XML'));
    fs.rmSync(root, {recursive: true, force: true});
    return {status: result.status, out: result.stdout, err: result.stderr, kept};
}

test('a server that starts, reads the workspace and ends with 0 passes', () => {
    const result = start('good');
    assert.equal(result.status, 0, result.err);
    assert.match(result.out, /ended with exit code 0/);
    assert.deepEqual(result.kept, ['Units.xml'], 'the workspace given was written to');
});

test('a question the server asks is answered, so it does not wait for one', () => {
    const result = start('asks');
    assert.equal(result.status, 0, result.err);
});

test('there is no executable at the path: it fails and says where it looked', () => {
    const missing = path.join(os.tmpdir(), 'no-such-server.exe');
    const result = spawnSync(process.execPath, [SCRIPT, '--server', missing], {encoding: 'utf8', timeout: 60000});
    assert.equal(result.status, 1);
    assert.match(result.stderr, /no executable at .*no-such-server\.exe/);
});

test('a server that ends with another exit code fails', () => {
    const result = start('exit3');
    assert.equal(result.status, 1);
    assert.match(result.err, /exit code 3, expected 0/);
});

test('a server that never answers fails at the limit, and says what it was waiting for', () => {
    const result = start('silent', ['--limit', '2']);
    assert.equal(result.status, 1);
    assert.match(result.err, /no end within 2 s: still waiting for the answer to initialize/);
});

test('a server that never reports the workspace as read fails at the limit, with what it had sent and written', () => {
    const result = start('noscan', ['--limit', '2']);
    assert.equal(result.status, 1);
    assert.match(result.err, /still waiting for the end of the workspace scan/);
    assert.match(result.err, /\(answer to initialize\)/);
    assert.match(result.err, /\[LSP\] fake server/);
});

test('a server that answers initialize with an error fails with that error', () => {
    const result = start('refuse');
    assert.equal(result.status, 1);
    assert.match(result.err, /no schema/);
});

test('a server that ends before it was asked to fails', () => {
    const result = start('dies');
    assert.equal(result.status, 1);
    assert.match(result.err, /ended while this waited for the answer to initialize \(exit code 1/);
});

// Found on the first real run: pointed at a folder with no schema in it, the server starts, reads
// the workspace and ends with 0. What it shows the reader is the only sign.
test('a server that shows the reader an error fails with it, and one that shows a warning passes', () => {
    const failed = start('errs');
    assert.equal(failed.status, 1);
    assert.match(failed.err, /the server showed an error: No schema in the folder\./);
    assert.equal(start('warns').status, 0);
});

test('an argument it does not know is refused', () => {
    const result = spawnSync(process.execPath, [SCRIPT, '--servr', 'x'], {encoding: 'utf8', timeout: 60000});
    assert.equal(result.status, 2);
    assert.match(result.stderr, /unexpected argument --servr/);
});

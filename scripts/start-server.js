// Starts a language server executable once and talks to it: the start a release never had in CI.
//
//   node scripts/start-server.js --server <executable> [--server-arg <argument>]...
//        [--workspace <folder>] [--schema <folder>] [--baseline <folder>] [--limit <seconds>]
//
// CI builds the single-file server the package ships and ran no step that starts it; the suites
// that do need the game's files and run locally. This step needs none: it starts the executable on
// a copy of a tracked test workspace with the local schema, sends initialize and initialized,
// waits until the server says it has read the workspace, sends shutdown and exit, and expects exit
// code 0. A wrong exit code, an error answer, an error the server shows the reader - a schema it
// cannot load is one - or no end within the limit (60 s) fails it, with what the server wrote and
// what it had sent until then.
//
// The workspace is copied and the user's home is a folder of this run's own, so the checkout and
// the machine's own state stay as they were.

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {pathToFileURL} = require('node:url');

const REPO = path.resolve(__dirname, '..');

function parse(argv) {
    const options = {
        serverArgs: [],
        workspace: path.join(REPO, 'e2e-workspace'),
        // The folder that holds _index.json: the game's schema inside the schema repository.
        schema: path.join(REPO, 'schema', 'eaw'),
        baseline: null,
        limit: 60,
    };
    for (let i = 0; i < argv.length; i += 2) {
        const [name, value] = [argv[i], argv[i + 1]];
        if (value === undefined) throw new Error(`${name} has no value`);
        if (name === '--server') options.server = value;
        else if (name === '--server-arg') options.serverArgs.push(value);
        else if (name === '--workspace') options.workspace = value;
        else if (name === '--schema') options.schema = value;
        else if (name === '--baseline') options.baseline = value;
        else if (name === '--limit') options.limit = Number(value);
        else throw new Error(`unexpected argument ${name}; see the head of this script`);
    }
    if (!options.server) throw new Error('--server is missing');
    if (!(options.limit > 0)) throw new Error('--limit must be a number of seconds above 0');
    return options;
}

/** Splits what the server writes into its messages: a Content-Length header, a blank line, the JSON. */
function reader(onMessage) {
    let buffer = Buffer.alloc(0);
    return chunk => {
        buffer = Buffer.concat([buffer, chunk]);
        for (;;) {
            const head = buffer.indexOf('\r\n\r\n');
            if (head < 0) return;
            const length = /Content-Length: *(\d+)/i.exec(buffer.subarray(0, head).toString('ascii'));
            if (!length) throw new Error(`a message without Content-Length: ${buffer.subarray(0, head).toString('ascii')}`);
            const end = head + 4 + Number(length[1]);
            if (buffer.length < end) return;
            onMessage(JSON.parse(buffer.subarray(head + 4, end).toString('utf8')));
            buffer = buffer.subarray(end);
        }
    };
}

function run(options) {
    return new Promise((resolve, reject) => {
        for (const [what, folder] of [['executable', options.server], ['workspace', options.workspace], ['schema', options.schema]])
            if (!fs.existsSync(folder)) return reject(new Error(`no ${what} at ${folder}`));

        const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'aet-start-server-'));
        const workspace = path.join(scratch, 'workspace');
        fs.cpSync(options.workspace, workspace, {recursive: true});

        const started = Date.now();
        const heard = [];
        let written = '';
        let stage = 'the answer to initialize';
        let done = false;

        const server = spawn(options.server, options.serverArgs, {
            env: {...process.env, AETSWG_USER_HOME: path.join(scratch, 'home')},
            stdio: ['pipe', 'pipe', 'pipe'],
        });

        const finish = error => {
            if (done) return;
            done = true;
            clearTimeout(limit);
            if (server.exitCode === null) server.kill();
            fs.rmSync(scratch, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
            if (!error) return resolve({seconds: (Date.now() - started) / 1000, heard});
            const tail = written.trim().split(/\r?\n/).slice(-15).join('\n');
            const sent = [...new Set(heard)].join(', ') || 'nothing';
            reject(new Error(`${error}\n  the server had sent: ${sent}\n  it wrote:\n${tail || '(nothing)'}`));
        };

        const limit = setTimeout(
            () => finish(`no end within ${options.limit} s: still waiting for ${stage}`), options.limit * 1000);

        const send = message => {
            const body = Buffer.from(JSON.stringify({jsonrpc: '2.0', ...message}), 'utf8');
            server.stdin.write(Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'ascii'), body]));
        };

        const onMessage = message => {
            if (message.method !== undefined && message.id !== undefined) {
                // The server asks the client: every question gets an answer, so nothing waits on this side.
                heard.push(message.method);
                const result = message.method === 'workspace/configuration'
                    ? (message.params?.items ?? []).map(() => null)
                    : null;
                send({id: message.id, result});
            } else if (message.method !== undefined) {
                heard.push(message.method);
                // What the server shows the reader as an error is one here: a schema that does not
                // load leaves a server that starts, answers and ends with 0 all the same.
                if (message.method === 'window/showMessage' && message.params?.type === 1) {
                    finish(`the server showed an error: ${message.params.message}`);
                } else if (message.method === '$/workspaceScanComplete' && stage === 'the end of the workspace scan') {
                    stage = 'the answer to shutdown';
                    send({id: 2, method: 'shutdown'});
                }
            } else if (message.error) {
                finish(`the server answered request ${message.id} with an error: ${JSON.stringify(message.error)}`);
            } else if (message.id === 1) {
                if (!message.result?.capabilities) return finish('the answer to initialize names no capabilities');
                heard.push('(answer to initialize)');
                stage = 'the end of the workspace scan';
                send({method: 'initialized', params: {}});
            } else if (message.id === 2) {
                heard.push('(answer to shutdown)');
                stage = 'the process to end';
                send({method: 'exit'});
            }
        };

        const read = reader(onMessage);
        server.stdout.on('data', chunk => {
            try {
                read(chunk);
            } catch (error) {
                finish(error.message);
            }
        });
        server.stderr.on('data', chunk => (written += chunk.toString('utf8')));
        server.stdin.on('error', () => undefined);
        server.on('error', error => finish(`the executable did not start: ${error.message}`));
        server.on('exit', (code, signal) => {
            if (stage !== 'the process to end') return finish(`the server ended while this waited for ${stage} (exit code ${code}, signal ${signal})`);
            finish(code === 0 ? null : `the server ended with exit code ${code}, expected 0`);
        });

        const root = pathToFileURL(workspace).href;
        send({
            id: 1,
            method: 'initialize',
            params: {
                processId: process.pid,
                rootUri: root,
                workspaceFolders: [{uri: root, name: 'workspace'}],
                capabilities: {},
                initializationOptions: {
                    schemaLocalPath: options.schema,
                    baselineLocalPath: options.baseline,
                    locale: 'en',
                },
            },
        });
    });
}

if (require.main === module) {
    let options;
    try {
        options = parse(process.argv.slice(2));
    } catch (error) {
        console.error(`start-server: ${error.message}`);
        process.exit(2);
    }
    run(options).then(
        ({seconds}) => console.log(`The server started, read ${options.workspace} and ended with exit code 0, in ${seconds.toFixed(1)} s.`),
        error => {
            console.error(`start-server: ${error.message}`);
            process.exit(1);
        });
}

module.exports = {run};

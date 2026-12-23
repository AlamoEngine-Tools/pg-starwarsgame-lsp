// A stand-in for the language server, for scripts/start-server.test.js: it speaks the first and the
// last words of the protocol, or fails to in the way its argument names.
//
//   good     answers initialize, reports the workspace scan, answers shutdown, ends with 0
//   exit3    the same, and ends with exit code 3
//   silent   reads and never answers
//   noscan   answers initialize and never reports the scan
//   refuse   answers initialize with an error
//   asks     like good, and first asks the client for its configuration and waits for the answer
//   dies     ends with exit code 1 as soon as it is asked to initialize
//   errs     like good, and shows the reader an error before it reports the scan
//   warns    like good, and shows the reader a warning before it reports the scan

'use strict';

const mode = process.argv[2];
let buffer = Buffer.alloc(0);

function send(message) {
    const body = Buffer.from(JSON.stringify({jsonrpc: '2.0', ...message}), 'utf8');
    process.stdout.write(Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'ascii'), body]));
}

function on(message) {
    if (mode === 'silent') return;
    if (message.method === 'initialize') {
        if (mode === 'dies') process.exit(1);
        if (mode === 'refuse') return send({id: message.id, error: {code: -32603, message: 'no schema'}});
        process.stderr.write('[LSP] fake server\n');
        return send({id: message.id, result: {capabilities: {hoverProvider: true}}});
    }
    if (message.method === 'initialized') {
        if (mode === 'noscan') return;
        if (mode === 'asks') return send({id: 900, method: 'workspace/configuration', params: {items: [{section: 'a'}, {section: 'b'}]}});
        if (mode === 'errs') send({method: 'window/showMessage', params: {type: 1, message: 'No schema in the folder.'}});
        if (mode === 'warns') send({method: 'window/showMessage', params: {type: 2, message: 'No game folder is set.'}});
        return send({method: '$/workspaceScanComplete'});
    }
    if (message.id === 900) {
        if (!Array.isArray(message.result) || message.result.length !== 2) process.exit(9);
        return send({method: '$/workspaceScanComplete'});
    }
    if (message.method === 'shutdown') return send({id: message.id, result: null});
    if (message.method === 'exit') process.exit(mode === 'exit3' ? 3 : 0);
}

process.stdin.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
        const head = buffer.indexOf('\r\n\r\n');
        if (head < 0) return;
        const length = Number(/Content-Length: *(\d+)/i.exec(buffer.subarray(0, head).toString('ascii'))[1]);
        if (buffer.length < head + 4 + length) return;
        const message = JSON.parse(buffer.subarray(head + 4, head + 4 + length).toString('utf8'));
        buffer = buffer.subarray(head + 4 + length);
        on(message);
    }
});

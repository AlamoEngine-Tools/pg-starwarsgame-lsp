// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import * as assert from "node:assert/strict";
import * as net from "net";
import * as os from "os";
import * as path from "path";
import { test } from "node:test";

import {
    collectTransfer,
    PreviewTransferError,
    standsUnchanged,
    TRANSFER_GONE,
    TRANSFER_OK,
    TRANSFER_UNKNOWN,
    TransferFrame,
    transferPayload,
    transferRequest,
} from "./previewTransfer";

const id = "000102030405060708090a0b0c0d0e0f";

/** The one text the preview shows for every way a transfer fails. */
const NOT_LOADED = "A model or texture was not loaded. Reopen the preview.";

/** Whether a failure is the one text for the reader, with which way it failed for the log. */
function failedBy(detail: RegExp): (error: unknown) => boolean {
    return (error) =>
        error instanceof PreviewTransferError &&
        error.message === NOT_LOADED &&
        detail.test(error.detail);
}

test("a reply with the version asked with, no transfer and no error leaves the copy standing", () => {
    assert.equal(standsUnchanged("v1", { version: "v1" }), true);
    assert.equal(
        standsUnchanged("v1", { version: "v1", transfer: null, error: null }),
        true,
    );
});

test("a reply stands for nothing when it is another version, an error, a transfer, or was not asked with a version", () => {
    const transfer = { pipe: "p", id, length: 1, format: "glb" };

    assert.equal(standsUnchanged("v1", { version: "v2" }), false);
    assert.equal(
        standsUnchanged("v1", { version: "v1", error: "gone" }),
        false,
    );
    assert.equal(standsUnchanged("v1", { version: "v1", transfer }), false);
    assert.equal(standsUnchanged(undefined, { version: "v1" }), false);
    assert.equal(standsUnchanged("", { version: "" }), false);
    // A model that did not resolve has no transfer either - and no version.
    assert.equal(standsUnchanged("v1", {}), false);
});

/** A response frame as the server writes it: status, the length little-endian, the payload. */
function response(status: number, payload: number[]): Buffer {
    const frame = Buffer.alloc(9 + payload.length);
    frame[0] = status;
    frame.writeBigUInt64LE(BigInt(payload.length), 1);
    Buffer.from(payload).copy(frame, 9);
    return frame;
}

/** A pipe that answers each request with what `answer` returns, split into chunks of `step` bytes. */
async function serve(
    answer: (request: Buffer, socket: net.Socket) => Buffer | null,
    step = Number.MAX_SAFE_INTEGER,
): Promise<{ pipe: string; close: () => void; requests: Buffer[] }> {
    const name = `aet-transfer-test-${process.pid}-${Math.random().toString(16).slice(2)}`;
    const pipe =
        process.platform === "win32"
            ? `\\\\.\\pipe\\${name}`
            : path.join(os.tmpdir(), name);
    const requests: Buffer[] = [];
    const server = net.createServer((socket) => {
        socket.on("error", () => undefined);
        socket.on("data", (chunk) => {
            const request = Buffer.from(chunk);
            requests.push(request);
            const frame = answer(request, socket);
            if (frame === null) {
                return;
            }
            for (let at = 0; at < frame.length; at += step) {
                socket.write(frame.subarray(at, at + step));
            }
        });
    });
    await new Promise<void>((resolve) => server.listen(pipe, resolve));
    return { pipe, close: () => server.close(), requests };
}

test("the request is the sixteen bytes the id's hex digits spell", () => {
    assert.deepEqual(
        [...transferRequest(id)],
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    );
    assert.throws(() => transferRequest("not-an-id"));
});

test("a frame is read whole from one chunk", () => {
    const frame = new TransferFrame();

    frame.push(response(TRANSFER_OK, [7, 8, 9]));

    assert.equal(frame.status, TRANSFER_OK);
    assert.equal(frame.length, 3);
    assert.equal(frame.complete, true);
    assert.deepEqual([...frame.payload], [7, 8, 9]);
});

test("a frame is read from chunks that split the header and the payload anywhere", () => {
    const bytes = response(TRANSFER_OK, [1, 2, 3, 4, 5]);

    for (let step = 1; step <= bytes.length; step++) {
        const frame = new TransferFrame();
        for (let at = 0; at < bytes.length; at += step) {
            assert.equal(frame.complete, false);
            frame.push(bytes.subarray(at, at + step));
        }

        assert.equal(frame.complete, true, `step ${step}`);
        assert.deepEqual([...frame.payload], [1, 2, 3, 4, 5], `step ${step}`);
    }
});

test("a frame knows nothing until its header is whole", () => {
    const frame = new TransferFrame();

    frame.push(response(TRANSFER_OK, [1]).subarray(0, 8));

    assert.equal(frame.status, null);
    assert.equal(frame.length, null);
    assert.equal(frame.complete, false);
});

test("a transfer is collected: the id goes out, the bytes come back", async () => {
    const server = await serve(() => response(TRANSFER_OK, [5, 6, 7, 8]), 3);
    try {
        const bytes = await collectTransfer({
            pipe: server.pipe,
            id,
            length: 4,
            format: "glb",
        });

        assert.deepEqual([...bytes], [5, 6, 7, 8]);
        assert.deepEqual(
            [...Buffer.concat(server.requests)],
            [...transferRequest(id)],
        );
    } finally {
        server.close();
    }
});

test("a payload is the transfer's bytes, the word that the copy stands, or why there is neither", async () => {
    const transfer = { pipe: "p", id, length: 3, format: "dds" };
    const bytes = new Uint8Array([1, 2, 3]);

    assert.deepEqual(
        await transferPayload(
            undefined,
            { transfer, version: "v2" },
            () => undefined,
            async () => bytes,
        ),
        { data: bytes, error: null, version: "v2", unchanged: false },
    );
    assert.deepEqual(
        await transferPayload(
            "v1",
            { version: "v1" },
            () => undefined,
            async () => bytes,
        ),
        { data: null, error: null, version: "v1", unchanged: true },
    );
    const logged: string[] = [];
    assert.deepEqual(
        await transferPayload(
            undefined,
            { transfer },
            (line) => logged.push(line),
            async () => {
                throw new PreviewTransferError("the pipe closed");
            },
        ),
        {
            data: null,
            error: NOT_LOADED,
            version: null,
            unchanged: false,
        },
    );
    // Which way it failed is for the log: the reader's remedy is the same for all of them.
    assert.deepEqual(logged, ["A preview transfer failed: the pipe closed."]);
    assert.deepEqual(
        await transferPayload(
            undefined,
            { error: "Not found" },
            () => undefined,
            async () => bytes,
        ),
        { data: null, error: "Not found", version: null, unchanged: false },
    );
});

test("a large transfer arrives whole", async () => {
    const payload = Array.from({ length: 300_000 }, (_, i) => (i * 31) & 0xff);
    const server = await serve(() => response(TRANSFER_OK, payload), 4096);
    try {
        const bytes = await collectTransfer({
            pipe: server.pipe,
            id,
            length: payload.length,
            format: "glb",
        });

        assert.equal(bytes.byteLength, payload.length);
        assert.deepEqual([...bytes.subarray(0, 64)], payload.slice(0, 64));
        assert.deepEqual([...bytes.subarray(-64)], payload.slice(-64));
    } finally {
        server.close();
    }
});

for (const status of [TRANSFER_UNKNOWN, TRANSFER_GONE]) {
    test(`a transfer the server no longer holds (status ${status}) is an error for the reader`, async () => {
        const server = await serve(() => response(status, []));
        try {
            await assert.rejects(
                collectTransfer({
                    pipe: server.pipe,
                    id,
                    length: 4,
                    format: "glb",
                }),
                failedBy(/no longer holds the transfer/),
            );
        } finally {
            server.close();
        }
    });
}

test("a pipe that closes before the payload is whole is an error for the reader", async () => {
    const server = await serve((_request, socket) => {
        socket.write(response(TRANSFER_OK, [1, 2, 3, 4]).subarray(0, 11));
        socket.end();
        return null;
    });
    try {
        await assert.rejects(
            collectTransfer({
                pipe: server.pipe,
                id,
                length: 4,
                format: "glb",
            }),
            failedBy(/closed before the payload was whole/),
        );
    } finally {
        server.close();
    }
});

test("a pipe that is not there is an error for the reader", async () => {
    const gone =
        process.platform === "win32"
            ? "\\\\.\\pipe\\aet-transfer-test-nobody-listens"
            : path.join(os.tmpdir(), "aet-transfer-test-nobody-listens");

    await assert.rejects(
        collectTransfer({ pipe: gone, id, length: 4, format: "glb" }),
        failedBy(/could not be reached/),
    );
});

test("a payload of another length than the reply announced is an error for the reader", async () => {
    const server = await serve(() => response(TRANSFER_OK, [1, 2]));
    try {
        await assert.rejects(
            collectTransfer({
                pipe: server.pipe,
                id,
                length: 4,
                format: "glb",
            }),
            failedBy(/2 bytes where 4 were announced/),
        );
    } finally {
        server.close();
    }
});

// A pipe that takes the connection and never answers - its server stopped accepting, or stalled -
// left the part loading for as long as the panel stayed open.
test("a pipe that never answers is an error for the reader once the wait is over", async () => {
    const server = await serve(() => null);
    try {
        await assert.rejects(
            collectTransfer(
                { pipe: server.pipe, id, length: 4, format: "glb" },
                undefined,
                50,
            ),
            failedBy(/sent nothing for 50 ms/),
        );
    } finally {
        server.close();
    }
});

test("a pipe that stops part way through a payload is an error for the reader once the wait is over", async () => {
    const server = await serve((_request, socket) => {
        socket.write(response(TRANSFER_OK, [1, 2, 3, 4]).subarray(0, 11));
        return null;
    });
    try {
        await assert.rejects(
            collectTransfer(
                { pipe: server.pipe, id, length: 4, format: "glb" },
                undefined,
                50,
            ),
            failedBy(/sent nothing for 50 ms/),
        );
    } finally {
        server.close();
    }
});

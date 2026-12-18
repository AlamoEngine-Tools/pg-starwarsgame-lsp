// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createReadings, READINGS_KEPT } from "./modBrowserReadings";
import type { Transport } from "./shared/vscodeApi";

/** A transport that records what the page posts and lets the test answer as the host. */
function fakeTransport(): {
    transport: Transport;
    posted: unknown[];
    fromHost: (message: unknown) => void;
} {
    const posted: unknown[] = [];
    const handlers = new Set<(message: unknown) => void>();
    return {
        transport: {
            post: (message) => posted.push(message),
            listen(handler) {
                handlers.add(handler);
                return () => handlers.delete(handler);
            },
        },
        posted,
        fromHost: (message) => handlers.forEach((handler) => handler(message)),
    };
}

/** Timers the test fires by hand. */
function fakeTimers(): {
    setTimer(fn: () => void, ms: number): number;
    clearTimer(handle: unknown): void;
    fire(): void;
} {
    const timers = new Map<number, () => void>();
    let next = 1;
    return {
        setTimer(fn) {
            timers.set(next, fn);
            return next++;
        },
        clearTimer: (handle) => void timers.delete(handle as number),
        fire() {
            const due = [...timers.values()];
            timers.clear();
            due.forEach((fn) => fn());
        },
    };
}

/**
 * A picture or a sound whose answer never came left its tile waiting for ever: the bytes were asked
 * for by hand, past the requester that gives every other request of the page up in time.
 */
describe("the Mod Browser's pictures and sounds", () => {
    it("gives a picture whose answer never comes its reason, after the timeout", async () => {
        const host = fakeTransport();
        const timers = fakeTimers();
        const readings = createReadings(host.transport, timers);

        const reading = readings.texture("hull.dds");
        assert.deepEqual(host.posted, [
            { type: "requestTexture", name: "hull.dds", request: 1 },
        ]);
        timers.fire();

        assert.deepEqual(await reading, {
            texture: null,
            facts: null,
            reason: "No answer in time",
        });
    });

    it("gives a sound whose answer never comes its reason, after the timeout", async () => {
        const host = fakeTransport();
        const timers = fakeTimers();
        const readings = createReadings(host.transport, timers);

        const reading = readings.sound("Audio/SFX/blaster.wav");
        assert.deepEqual(host.posted, [
            { type: "requestSound", path: "Audio/SFX/blaster.wav", request: 1 },
        ]);
        timers.fire();

        assert.deepEqual(await reading, {
            audio: null,
            facts: null,
            reason: "No answer in time",
        });
    });

    it("takes the answer to its own request only", async () => {
        const host = fakeTransport();
        const readings = createReadings(host.transport, fakeTimers());

        const reading = readings.texture("hull.dds");
        host.fromHost({
            type: "texture",
            name: "hull.dds",
            request: 7,
            format: null,
            data: null,
            error: "Not this one",
        });
        host.fromHost({
            type: "texture",
            name: "hull.dds",
            request: 1,
            format: null,
            data: null,
            error: "Not in the archives",
        });

        assert.deepEqual(await reading, {
            texture: null,
            facts: null,
            reason: "Not in the archives",
        });
    });

    it("asks once for a picture, however its name is cased", () => {
        const host = fakeTransport();
        const readings = createReadings(host.transport, fakeTimers());

        const first = readings.texture("Hull.dds");
        const second = readings.texture("hull.DDS");

        assert.equal(first, second);
        assert.equal(host.posted.length, 1);
    });

    it("keeps the newest readings and asks again for one let go", () => {
        const host = fakeTransport();
        const readings = createReadings(host.transport, fakeTimers());

        for (let n = 0; n <= READINGS_KEPT; n++) {
            void readings.texture(`t${n}.dds`);
        }
        void readings.texture(`t${READINGS_KEPT}.dds`);
        assert.equal(host.posted.length, READINGS_KEPT + 1);

        void readings.texture("t0.dds");
        assert.equal(host.posted.length, READINGS_KEPT + 2);
    });

    it("asks again for everything once the index changed", () => {
        const host = fakeTransport();
        const readings = createReadings(host.transport, fakeTimers());

        void readings.texture("hull.dds");
        void readings.sound("Audio/SFX/blaster.wav");
        readings.forget();
        void readings.texture("hull.dds");
        void readings.sound("Audio/SFX/blaster.wav");

        assert.equal(host.posted.length, 4);
    });
});

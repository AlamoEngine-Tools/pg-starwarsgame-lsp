// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { FileChange } from "../protocol/requests";
import { FILE_CHANGE_WINDOW_MS, FileChangeBatch } from "./fileChangeBatch";

/** A timer the test fires by hand, and the batches the code under test sent. */
function rig() {
    const sent: (readonly FileChange[])[] = [];
    const timers: { run: () => void; ms: number; cancelled: boolean }[] = [];
    const batch = new FileChangeBatch(
        (changes) => sent.push(changes),
        (run, ms) => {
            const timer = { run, ms, cancelled: false };
            timers.push(timer);
            return () => {
                timer.cancelled = true;
            };
        },
    );
    /** Lets the window that is open run out. */
    const elapse = () => {
        const timer = timers.at(-1);
        assert.ok(timer, "no window was opened");
        if (!timer.cancelled) {
            timer.run();
        }
    };
    return { batch, sent, timers, elapse };
}

const created = (name: string): FileChange => ({
    uri: `file:///mod/${name}`,
    type: 1,
});
const deleted = (name: string): FileChange => ({
    uri: `file:///mod/${name}`,
    type: 3,
});

// A checkout that creates files a registry lists cost the server one reload of the whole project per
// file: each event went out as a message of its own.
describe("FileChangeBatch", () => {
    it("sends the events of one window as one batch, in the order they came", () => {
        const { batch, sent, elapse } = rig();

        batch.add(created("a.xml"));
        batch.add(created("b.xml"));
        batch.add(deleted("c.xml"));
        assert.deepEqual(sent, []);
        elapse();

        assert.deepEqual(sent, [
            [created("a.xml"), created("b.xml"), deleted("c.xml")],
        ]);
    });

    // A window, not a pause: a build that writes for seconds must not hold its first event back that long.
    it("opens one window with the first event and none with those that follow", () => {
        const { batch, timers } = rig();

        batch.add(created("a.xml"));
        batch.add(created("b.xml"));

        assert.deepEqual(
            timers.map((t) => t.ms),
            [FILE_CHANGE_WINDOW_MS],
        );
    });

    // A file two watched patterns match is reported once by each.
    it("holds an event once however often it is reported in a window", () => {
        const { batch, sent, elapse } = rig();

        batch.add(created("a.xml"));
        batch.add(created("a.xml"));
        elapse();

        assert.deepEqual(sent, [[created("a.xml")]]);
    });

    it("keeps what happened to one file apart: created, then deleted", () => {
        const { batch, sent, elapse } = rig();

        batch.add(created("a.xml"));
        batch.add(deleted("a.xml"));
        elapse();

        assert.deepEqual(sent, [[created("a.xml"), deleted("a.xml")]]);
    });

    // A tool that writes a file, removes it and writes it again: without the last event the server
    // drops a file that is there.
    it("ends with what happened last: created, deleted and created again", () => {
        const { batch, sent, elapse } = rig();

        batch.add(created("a.xml"));
        batch.add(deleted("a.xml"));
        batch.add(created("a.xml"));
        elapse();

        assert.deepEqual(sent, [
            [created("a.xml"), deleted("a.xml"), created("a.xml")],
        ]);
    });

    it("opens the next window with the first event after a batch went out", () => {
        const { batch, sent, timers, elapse } = rig();

        batch.add(created("a.xml"));
        elapse();
        batch.add(created("b.xml"));
        elapse();

        assert.equal(timers.length, 2);
        assert.deepEqual(sent, [[created("a.xml")], [created("b.xml")]]);
    });

    // The server it was collecting for is stopping.
    it("sends nothing once it is disposed, and stops its timer", () => {
        const { batch, sent, timers } = rig();

        batch.add(created("a.xml"));
        batch.dispose();
        timers[0].run();

        assert.equal(timers[0].cancelled, true);
        assert.deepEqual(sent, []);
    });
});

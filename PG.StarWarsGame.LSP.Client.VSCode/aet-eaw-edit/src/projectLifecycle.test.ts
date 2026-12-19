// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ownFileWatchers, releaseProject, runPhases } from "./projectLifecycle";

/** A watcher that counts its disposals. */
function watcher(): { dispose(): void; disposed: number } {
    const made = { disposed: 0, dispose: () => void made.disposed++ };
    return made;
}

const GLOBS = Array.from({ length: 16 }, (_, i) => `**/*.${i}`);

/**
 * Every start made sixteen watchers and handed them to the extension's own lifetime, so each
 * restart left sixteen more OS watchers running behind it.
 */
describe("a project's file watchers", () => {
    it("belong to the project, and a restart disposes all of them", async () => {
        const made: ReturnType<typeof watcher>[] = [];
        const project = {
            owned: [] as { dispose(): void }[],
            dependencyWatchers: [],
        };

        ownFileWatchers(project, GLOBS, () => {
            const w = watcher();
            made.push(w);
            return w;
        });
        await releaseProject(project, async () => undefined);

        assert.equal(made.length, 16);
        assert.ok(made.every((w) => w.disposed === 1));
        assert.deepEqual(project.owned, []);
    });

    it("are disposed when the stop itself fails", async () => {
        const made = [watcher(), watcher()];
        const project = { owned: [...made], dependencyWatchers: [] };

        await assert.rejects(
            releaseProject(project, async () => {
                throw new Error("Stopping the server timed out");
            }),
        );

        assert.ok(made.every((w) => w.disposed === 1));
    });
});

/**
 * Each loading phase set the state back to loading, so a stop during one was overwritten before the
 * check after the last phase could see it, and the project came back as ready.
 */
describe("a project's loading phases", () => {
    it("stop at the next phase once the project was stopped", async () => {
        let stopped = false;
        const begun: string[] = [];

        const finished = await runPhases(
            [
                ["campaigns", async () => void (stopped = true)],
                ["translations", async () => undefined],
                ["assets", async () => undefined],
            ],
            {
                stillCurrent: () => !stopped,
                begin: (phase) => begun.push(phase),
                failed: () => undefined,
            },
        );

        assert.equal(finished, false);
        assert.deepEqual(begun, ["campaigns"]);
    });

    it("run every phase, a failed one included, while the project runs", async () => {
        const begun: string[] = [];
        const failures: string[] = [];

        const finished = await runPhases(
            [
                ["campaigns", async () => undefined],
                [
                    "translations",
                    async () => {
                        throw new Error("offline");
                    },
                ],
                ["assets", () => undefined],
            ],
            {
                stillCurrent: () => true,
                begin: (phase) => begun.push(phase),
                failed: (phase) => failures.push(phase),
            },
        );

        assert.equal(finished, true);
        assert.deepEqual(begun, ["campaigns", "translations", "assets"]);
        assert.deepEqual(failures, ["translations"]);
    });
});

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The file events the extension forwards to one server by hand: those of a dependency's directories
// outside the workspace folders, and with several projects those of the shared workspace watchers.
//
// The language client batches the events of the watchers it owns; these never pass through it. Sent
// one by one, each cost the server a pass over its reactions - one reload of the whole project per
// file, when a checkout created or deleted files a registry lists.

import type { FileChange } from "../protocol/requests";

/** How long the events of one burst are collected before they are sent. */
export const FILE_CHANGE_WINDOW_MS = 100;

/** Runs `run` after `ms`, and returns what cancels it. */
export type Schedule = (run: () => void, ms: number) => () => void;

const onTimer: Schedule = (run, ms) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
};

export class FileChangeBatch {
    private _pending: FileChange[] = [];
    /** The last event of each file in the window that is open, by its address. */
    private readonly _last = new Map<string, FileChange["type"]>();
    private _cancel: (() => void) | undefined;
    private _disposed = false;

    /**
     * @param _send Takes the events of one window, in the order they came.
     * @param _schedule The timer; a test supplies its own.
     */
    constructor(
        private readonly _send: (changes: readonly FileChange[]) => void,
        private readonly _schedule: Schedule = onTimer,
    ) {}

    /** Takes one event; it is sent with the others of its window. */
    add(change: FileChange): void {
        if (this._disposed) {
            return;
        }

        // A file two watched patterns match is reported by each of them, so an event that repeats the
        // file's last one is dropped. Only the last one counts: a file created, deleted and created
        // again is there, and the server would take it for deleted without the third event.
        if (this._last.get(change.uri) !== change.type) {
            this._last.set(change.uri, change.type);
            this._pending.push(change);
        }

        // A window, not a pause: it opens with the first event and those that follow do not push it
        // back, so a build that writes for seconds still reports as it goes.
        this._cancel ??= this._schedule(
            () => this.flush(),
            FILE_CHANGE_WINDOW_MS,
        );
    }

    /** Drops what is waiting and sends nothing more: the server it was for is stopping. */
    dispose(): void {
        this._disposed = true;
        this._cancel?.();
        this.take();
    }

    private flush(): void {
        const changes = this.take();
        if (changes.length > 0) {
            this._send(changes);
        }
    }

    /** Closes the window and hands out what it held. */
    private take(): FileChange[] {
        const changes = this._pending;
        this._pending = [];
        this._last.clear();
        this._cancel = undefined;
        return changes;
    }
}

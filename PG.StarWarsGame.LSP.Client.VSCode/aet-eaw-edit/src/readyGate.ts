// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

/**
 * Holds a panel's message until its page says it is ready.
 *
 * A page posts "ready" once it listens; a message posted before that is lost. What waits is the
 * latest message only, since what a page shows is the latest subject: a viewer retargeted twice
 * before its page loaded shows the second texture, not both in turn.
 */
export class ReadyGate<T> {
    private _ready = false;
    private held: { message: T } | null = null;
    /**
     * A method rather than a function-typed field: a panel of any message type stands in a list of
     * panels of all of them, which a field would forbid.
     */
    private readonly target: { post(message: T): void };

    constructor(post: (message: T) => void) {
        this.target = { post };
    }

    get ready(): boolean {
        return this._ready;
    }

    /** Posts the message now, or holds it until the page is ready. */
    send(message: T): void {
        if (this._ready) {
            this.target.post(message);
        } else {
            this.held = { message };
        }
    }

    /** The page said it is ready: the held message goes, once. */
    open(): void {
        this._ready = true;
        const held = this.held;
        this.held = null;
        if (held !== null) {
            this.target.post(held.message);
        }
    }
}

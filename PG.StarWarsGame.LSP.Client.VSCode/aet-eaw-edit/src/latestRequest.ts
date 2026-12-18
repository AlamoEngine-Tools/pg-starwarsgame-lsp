// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

/**
 * Which of a run of requests is the latest, so the answer shown is the answer to what was asked
 * last, not whichever arrived last. A panel that asks again before the last answer came - a new
 * texture, a refreshed scene, another filter - drops the older answer when it arrives late.
 */
export class LatestRequest {
    private latest = 0;

    /** Starts a request: what it returns says, once its answer arrives, whether it is still the latest. */
    begin(): () => boolean {
        const mine = ++this.latest;
        return () => mine === this.latest;
    }
}

/**
 * A {@link LatestRequest} for each of several keys - the pages of one panel - that a close can also
 * end: what was asked for a page closed since, or asked for again, is dropped when it arrives.
 */
export class LatestRequests {
    private readonly latest = new Map<string, number>();
    private generation = 0;

    /** Starts a request for `key`: what it returns says whether it is still the one wanted. */
    begin(key: string): () => boolean {
        const mine = (this.latest.get(key) ?? 0) + 1;
        this.latest.set(key, mine);
        const generation = this.generation;
        return () =>
            generation === this.generation && mine === this.latest.get(key);
    }

    /** Ends what was asked for `key`. */
    cancel(key: string): void {
        this.latest.set(key, (this.latest.get(key) ?? 0) + 1);
    }

    /** Ends what was asked for every key. */
    cancelAll(): void {
        this.generation++;
    }
}

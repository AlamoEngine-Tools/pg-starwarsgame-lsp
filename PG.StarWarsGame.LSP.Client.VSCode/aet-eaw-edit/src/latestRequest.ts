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

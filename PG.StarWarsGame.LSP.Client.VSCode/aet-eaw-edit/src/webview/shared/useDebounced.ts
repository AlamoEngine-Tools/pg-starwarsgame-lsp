// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import { useEffect, useState } from "react";

/**
 * Follows `value`, but only after it has stopped changing for `delayMs`.
 *
 * The filter box is the reason this exists. Every keystroke re-filtered the whole document, and on
 * the 19,000-row MasterTextFile that is long enough to be felt as the editor locking up mid-word.
 * The box itself stays immediate - what it shows is never delayed - and only the *applied* pattern
 * waits, so the stall lands once at the end of a word instead of once per letter.
 */
export function useDebounced<T>(value: T, delayMs: number): T {
    const [settled, setSettled] = useState(value);

    useEffect(() => {
        const timer = window.setTimeout(() => setSettled(value), delayMs);
        return () => window.clearTimeout(timer);
    }, [value, delayMs]);

    return settled;
}

/**
 * How long the filter box waits before applying what was typed.
 *
 * Long enough that a run of keystrokes filters once, short enough not to read as lag when you stop.
 */
export const FILTER_DEBOUNCE_MS = 120;

/**
 * How long the story graph's filter box waits.
 *
 * Longer than the grid's, because this filter is not local: each applied pattern costs a server
 * request AND a full rebuild of the graph. Measured on the shipped Underworld campaign (2196 nodes)
 * the request alone is 135ms, and the rebuild 326ms on a 679-node graph - so at 120ms a fast typist
 * still queued one of those per letter, which is issue #131's "extremely delayed".
 */
export const GRAPH_FILTER_DEBOUNCE_MS = 300;

/**
 * How long a Mod Browser search waits: every pattern it applies is a request to the server.
 */
export const LIST_SEARCH_DEBOUNCE_MS = 300;

/**
 * How long staged edits settle before the file is re-checked.
 *
 * Longer than the filter, because each run costs a round trip and a full re-validation of the
 * batch; short enough that a mistake surfaces while you are still looking at the row that caused
 * it, rather than at Save with two hundred later edits stacked on top of it.
 */
export const VALIDATE_DEBOUNCE_MS = 600;

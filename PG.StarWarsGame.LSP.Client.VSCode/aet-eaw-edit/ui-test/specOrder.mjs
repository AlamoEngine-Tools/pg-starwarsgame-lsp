// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The order the UI runner takes its tests in.
//
// The tests that read the clipboard run first. A locked desktop has no clipboard, so on a locked
// machine they fail; run first, they are done before it is locked, and the rest of a full run - more
// than an hour - needs nobody at the machine.
//
// Within each group the order is shuffled by a seed. Every test gets a fresh VS Code, but several
// share fixture folders, and a test that leans on what another left there passed for as long as the
// order was alphabetical. The run prints its seed, and the same seed gives the same order again.

/** What reads the clipboard: the protocol module's helpers for it, or the clipboard itself. */
const READS = /\b(?:copyBugReport|clipboardText)\s*\(|\.clipboard\.readText\s*\(/;

/**
 * A helper of the spec folder that a file imports. The shared modules above the folder are not
 * followed: every test imports them, and the protocol module holds the bug report helper itself.
 */
const LOCAL = /from\s+["']\.\/([\w.-]+)\.js["']/g;

/**
 * Whether a test reads the clipboard: one of its parts does, or a helper of the spec folder that
 * one of them imports.
 *
 * @param {string[]} parts the test's spec files
 * @param {(name: string) => string | undefined} read the text of a file of the spec folder, by name
 * @returns {boolean}
 */
export function readsClipboard(parts, read) {
    const seen = new Set();
    const visit = (name) => {
        if (seen.has(name)) {
            return false;
        }
        seen.add(name);
        const text = read(name);
        if (text === undefined) {
            return false;
        }
        return READS.test(text) || [...text.matchAll(LOCAL)].some((m) => visit(`${m[1]}.ts`));
    };
    return parts.some(visit);
}

/**
 * The tests in run order: those that read the clipboard first, then the rest, each group shuffled
 * by `seed`.
 *
 * @param {string[]} ids
 * @param {(id: string) => boolean} reads
 * @param {number} seed
 * @returns {string[]}
 */
export function runOrder(ids, reads, seed) {
    return [
        ...shuffled(
            ids.filter((id) => reads(id)),
            seed,
        ),
        ...shuffled(
            ids.filter((id) => !reads(id)),
            seed,
        ),
    ];
}

/** A seed for a run that names none. */
export function newSeed() {
    return Math.floor(Math.random() * 2 ** 31);
}

/**
 * Takes `--seed <n>` or `--seed=<n>` out of the runner's arguments, so its value is never read as a
 * test's ID.
 *
 * @param {string[]} args
 * @returns {{ seed: number | undefined, rest: string[] }}
 */
export function takeSeed(args) {
    const rest = [];
    let seed;
    for (let i = 0; i < args.length; i++) {
        let value;
        if (args[i] === "--seed") {
            value = args[++i];
        } else if (args[i].startsWith("--seed=")) {
            value = args[i].slice("--seed=".length);
        } else {
            rest.push(args[i]);
            continue;
        }
        if (value === undefined || !/^\d+$/.test(value)) {
            throw new Error(`--seed takes a whole number, not ${value ?? "nothing"}`);
        }
        seed = Number(value);
    }
    return { seed, rest };
}

/**
 * The items in an order the seed alone decides: Fisher-Yates over mulberry32, a generator whose whole
 * state is one 32-bit number.
 *
 * @template T
 * @param {T[]} items
 * @param {number} seed
 * @returns {T[]}
 */
function shuffled(items, seed) {
    let state = seed >>> 0;
    const next = () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

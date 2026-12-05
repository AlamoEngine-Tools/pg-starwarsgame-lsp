// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Which samples one play of an SFX event plays (#499), as the 2024 engine picks them (measured):
//
// - One play is at most one pre sample, one primary and one post sample, in that order; an empty list
//   is skipped.
// - Without Play_Sequentially each list is drawn on its own, uniformly, every play: no shuffle, no memory,
//   so a sample can play twice in a row.
// - With Play_Sequentially each list plays in turn from a position kept per event name for the session,
//   which wraps at the list's end. At every play a pre or post list as long as the primary one takes the
//   primary's position first, so the three step together as tuples; a list of another length keeps its own.
//
// The random draw is the caller's, so the rules are tested without one.

/** Where each of an event's lists stands when its samples play in turn. */
export interface Positions {
    pre: number;
    main: number;
    post: number;
}

/** An event no play has picked from yet. */
export const START: Positions = { pre: 0, main: 0, post: 0 };

/** How many samples each list holds, and whether they play in turn. */
export interface EventLists {
    pre: number;
    main: number;
    post: number;
    sequential: boolean;
}

/** The sample of each list one play takes, by its place in the list; null for a list skipped. */
export interface Pick {
    pre: number | null;
    main: number | null;
    post: number | null;
}

/**
 * One play's pick, and the positions the next play starts from. `random` answers a fraction in [0, 1),
 * as `Math.random` does.
 */
export function pickPlay(
    lists: EventLists,
    positions: Positions,
    random: () => number,
): { pick: Pick; positions: Positions } {
    if (!lists.sequential) {
        const draw = (n: number): number | null =>
            n < 1 ? null : Math.min(n - 1, Math.floor(random() * n));
        return {
            pick: {
                pre: draw(lists.pre),
                main: draw(lists.main),
                post: draw(lists.post),
            },
            positions,
        };
    }

    // A list as long as the primary one steps with it.
    const start: Positions = {
        pre: lists.pre === lists.main ? positions.main : positions.pre,
        main: positions.main,
        post: lists.post === lists.main ? positions.main : positions.post,
    };
    const take = (n: number, at: number): [number | null, number] =>
        n < 1 ? [null, at] : [Math.min(at, n - 1), at + 1 >= n ? 0 : at + 1];
    const [pre, nextPre] = take(lists.pre, start.pre);
    const [main, nextMain] = take(lists.main, start.main);
    const [post, nextPost] = take(lists.post, start.post);
    return {
        pick: { pre, main, post },
        positions: { pre: nextPre, main: nextMain, post: nextPost },
    };
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A name for an event that does not exist yet.
//
// One rule for every place that makes an event - a palette drop, a reward's wire, the reward's list:
// a name is taken when an event carries it in any case. That is the stricter of the two readings, so
// a name it gives is free whichever way names are compared.

/** What a new event is called until its author names it. */
export const NEW_EVENT_NAME = "New_Event";

/** Whether a name is taken among the given event names, in any case. */
export function nameTaken(labels: Iterable<string>): (name: string) => boolean {
    const taken = new Set<string>();
    for (const label of labels) {
        taken.add(label.toLowerCase());
    }
    return (name) => taken.has(name.toLowerCase());
}

/** A name not taken yet: `base`, then `base_2`, `base_3` and so on. */
export function freshName(
    base: string,
    taken: (name: string) => boolean,
): string {
    let name = base;
    for (let i = 2; taken(name); i++) {
        name = `${base}_${i}`;
    }
    return name;
}

/** The name of a new event among the given event names. */
export function newEventName(labels: Iterable<string>): string {
    return freshName(NEW_EVENT_NAME, nameTaken(labels));
}

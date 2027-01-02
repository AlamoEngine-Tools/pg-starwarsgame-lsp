// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A run of clips played one after another: each once, the next when the one before has ended.
//
// A troop deployment is one: the carrier deploys, lets its ropes down, drops its troops, pulls the
// ropes up and undeploys, and the game starts each clip when the one before is almost through. The
// panel reads the playhead a few times a second, so the run is a step function of that reading.

/** The clips still to come, and whether the one on the playhead has been seen before its end. */
export interface ClipSequence {
    rest: readonly string[];
    seen: boolean;
}

/** What one step leaves: the run as it stands, or null once it is over, and a clip to start. */
export interface SequenceStep {
    sequence: ClipSequence | null;
    play: string | null;
}

/** Starts a run: its first clip to play, and the rest kept. Nothing for no clips. */
export function startSequence(clips: readonly string[]): SequenceStep {
    return clips.length === 0
        ? { sequence: null, play: null }
        : { sequence: { rest: clips.slice(1), seen: false }, play: clips[0] };
}

/**
 * One reading of the playhead while a run plays.
 *
 * The clip on the playhead has to be SEEN running before its end counts. A clip is started and the
 * playhead read a moment later: the end it shows then is still the clip before's, and taking it for
 * this clip's runs the whole run through in one reading.
 */
export function sequenceStep(
    sequence: ClipSequence,
    atEnd: boolean,
): SequenceStep {
    if (!atEnd) {
        return {
            sequence: sequence.seen ? sequence : { ...sequence, seen: true },
            play: null,
        };
    }

    if (!sequence.seen) {
        return { sequence, play: null };
    }

    return sequence.rest.length === 0
        ? { sequence: null, play: null }
        : {
              sequence: { rest: sequence.rest.slice(1), seen: false },
              play: sequence.rest[0],
          };
}

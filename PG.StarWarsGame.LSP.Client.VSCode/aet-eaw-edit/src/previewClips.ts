// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Which animations a part's geometry is asked for with. The model is converted with them baked in, so a
// clip left out here is one the preview cannot play.

/** What decides a part's clips. */
export interface ClipRequest {
    /**
     * The clips a PASSIVE part names on its own request: a death clone and a piece of wreckage are
     * their own models, and the scene's list describes the one that was opened.
     */
    own?: readonly string[];
    /** The animation the preview was opened on, or null for an object or a model. */
    opened: string | null;
    /** Whether the reader picked an animation set (#164), the game's own one included. */
    setPicked: boolean;
    /** Every clip the scene found for the set it plays. */
    scene: readonly string[];
}

/** The clips to convert a part with. */
export function clipsToLoad(request: ClipRequest): readonly string[] {
    // EMPTY means "nothing of its own", not "bake nothing": a death clone whose clips could not be
    // listed would otherwise come back with no animation at all and play no death.
    if (request.own !== undefined && request.own.length > 0) {
        return request.own;
    }

    // An animation opened on its own is that clip alone, until another set is asked for. Anything else
    // gets every clip the scene found: the picker needs them all, and none plays until one is chosen.
    return request.opened !== null && !request.setPicked
        ? [request.opened]
        : request.scene;
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Starting and stopping the subject's clip: what the model goes back to first, and what happens when
// the model does not carry the clip asked for.

import {
    useEffect,
    useRef,
    type Dispatch,
    type RefObject,
    type SetStateAction,
} from "react";
import { type TreeItem } from "./previewTree";
import { type PreviewViewport } from "./viewport";

/** What useClipPlayback reads from the rest of the preview. */
export interface ClipPlaybackInputs {
    /** The clip to play, or null for none. */
    animation: string | null;
    /** Counts up when the same clip is started again by hand. */
    clipStart: number;
    blendBetween: (from: string | null, to: string | null) => number;
    /** The detail levels the model defines, lowest first. */
    lods: readonly number[];
    setAlt: Dispatch<SetStateAction<number>>;
    setAnimation: Dispatch<SetStateAction<string | null>>;
    setDestroyed: Dispatch<SetStateAction<ReadonlySet<string>>>;
    setLod: Dispatch<SetStateAction<number>>;
    setTreeItems: Dispatch<SetStateAction<TreeItem[]>>;
    viewportRef: RefObject<PreviewViewport | null>;
}

/**
 * Starting a clip puts the MODEL back first.
 *
 * A full reset, not just the row overrides the viewport already clears: the damage state and the
 * detail level go back to what the model opens at, and whatever the reader picks afterwards
 * layers on top of a known state. Watching an animation is asking whether the animation works,
 * and that question cannot be answered against a model carrying twenty minutes of half-forgotten
 * ticks, a damage level and a detail level.
 *
 * Deliberately only when a clip STARTS. Stopping one leaves the model where the reader left it,
 * because putting it back at that point would undo work they did while watching.
 */
export function useClipPlayback({
    animation,
    clipStart,
    blendBetween,
    lods,
    setAlt,
    setAnimation,
    setDestroyed,
    setLod,
    setTreeItems,
    viewportRef,
}: ClipPlaybackInputs): void {
    const playedRef = useRef<string | null>(null);

    useEffect(() => {
        if (animation !== null) {
            setAlt(0);
            setLod((current) =>
                lods.length > 0 ? lods[lods.length - 1] : current,
            );
            setDestroyed(new Set());
        }

        // A clip the loaded model does not carry must not go on being shown as the one playing.
        // The transport, the playhead and the readout all key off this one string, so a name the
        // mixer refused made the panel report an animation that was never running - which is what
        // an ability's deploy did on every model until `clipFor` stopped handing over a file name.
        // Rare now, and worth keeping: a mod can name a clip its model does not ship.
        //
        // Only once the subject HAS clips, which is the whole guard. A refresh restores the clip
        // that was playing at scene time, before any geometry has arrived - so an unguarded clear
        // would throw away the restored name every time, on the strength of a mixer that had
        // nothing loaded to refuse it with.
        const loaded = viewportRef.current?.animation.animationNames ?? [];
        const started =
            viewportRef.current?.animation.play(
                animation,
                blendBetween(playedRef.current, animation),
            ) ?? false;
        playedRef.current = animation;

        if (animation !== null && !started && loaded.length > 0) {
            setAnimation(null);
        }

        setTreeItems(viewportRef.current?.rows.treeItems() ?? []);
        // `lods` is read but deliberately NOT a dependency: this fires when the CLIP changes, or is
        // started again by hand (`clipStart`), and adding it would reset the model every time the
        // defined levels were recomputed - which happens on every load and every level change.
        // eslint-disable-next-line react-hooks/exhaustive-deps -- Fires for the clip alone, see above; the rest are refs, setters and what blends at that moment.
    }, [animation, clipStart]);
}

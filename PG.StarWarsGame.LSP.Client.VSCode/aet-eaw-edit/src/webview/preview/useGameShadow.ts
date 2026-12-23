// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The Game renderer's shadow, as the preview's panels need it: what the model's shadow mesh does,
// whether the stand-in for a model without one is on and may be drawn, and where the shadow colour
// can be seen.

import { type RefObject, useMemo, useState } from "react";
import { type PreviewScene } from "../../protocol/modelPreview";
import { shadowTintReach, standInBlock } from "./shadowVolumePass";
import { type StandInShadow } from "./panels/LightSection";
import { type PreviewViewport, type ViewportStats } from "./viewport";

/** What useGameShadow reads from the rest of the preview. */
export interface GameShadowInputs {
    viewportRef: RefObject<PreviewViewport | null>;
    scene: PreviewScene | null;
    /** The panel's signal that geometry has arrived. */
    stats: ViewportStats | null;
    alt: number;
    lod: number;
    /** Whether the Game renderer draws the subject. */
    translatedOn: boolean;
    /** Whether the floor is drawn. */
    floor: boolean;
}

export type GameShadow = ReturnType<typeof useGameShadow>;

export function useGameShadow({
    viewportRef,
    scene,
    stats,
    alt,
    lod,
    translatedOn,
    floor,
}: GameShadowInputs) {
    /**
     * Game rendering's stand-in shadow, for a model without a shadow mesh.
     *
     * Tier 2: it describes the model in front of the reader - an unfinished one - so it is off for
     * every new preview, kept through a refresh, and never stored. Plain panel state does all of
     * that: a panel's subject is fixed for its life, and another file opens another panel.
     */
    const [standInShadow, setStandInShadow] = useState(false);

    /**
     * What the model's shadow mesh is doing: facts about the MODEL, read back from the viewport.
     *
     * On `stats`, the panel's signal that geometry has arrived, and on the levels, which decide
     * whether a volume counts. The renderer is the panel's own state and is NOT read back from here:
     * a memo runs before the effect that tells the viewport, so a value read back would be the
     * previous renderer's.
     */
    const shadowMesh = useMemo(
        () =>
            viewportRef.current?.environment.shadowMesh() ?? {
                authored: false,
                counting: false,
            },
        // eslint-disable-next-line react-hooks/exhaustive-deps -- What the viewport answers changes with these three; it is asked again when one does.
        [stats, alt, lod],
    );
    const particleFile = scene?.kind === "Particle";
    /** Game rendering on a model that authors no shadow mesh: the game draws it no shadow. */
    const noShadowMesh =
        translatedOn &&
        stats !== null &&
        scene !== null &&
        !particleFile &&
        !shadowMesh.authored;
    const standInBlocked = standInBlock({
        game: translatedOn,
        shadowMesh: shadowMesh.authored,
        particleFile,
    });
    /** The stand-in is drawn now - what the header marks. */
    const standInDrawn = standInShadow && standInBlocked === null;

    /**
     * Where the shadow colour can be seen, which decides whether its control is live.
     *
     * The stencil pass follows the renderer and casts only from a shadow mesh that counts; under
     * Game a model without a shadow mesh casts nothing at all unless the stand-in is on, and one
     * whose shadow mesh is switched off casts nothing while it is.
     */
    const shadowReach = shadowTintReach(
        floor,
        translatedOn && shadowMesh.counting,
        translatedOn && !shadowMesh.authored && !standInDrawn,
        translatedOn && shadowMesh.authored && !shadowMesh.counting,
    );

    const standIn: StandInShadow = {
        on: standInShadow,
        set: setStandInShadow,
        blocked: standInBlocked,
    };

    return { standIn, standInDrawn, noShadowMesh, shadowReach };
}

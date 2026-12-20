// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What the preview's geometry needs in order to be drawn - its textures and effects, asked for once
// each and applied as the replies land - with what the panel shows about them, and the load they are
// counted in: the cover, its idle deadline, the textures let go once it lifts, and the warning for a
// model that loaded and draws nothing.

import { type RefObject, useCallback, useEffect, useState } from "react";
import { collectTextureNames } from "./materials";
import { loadState, nothingDrawn } from "./loadProgress";
import { NOTHING_DRAWN } from "./previewLabels";
import { post } from "./previewPost";
import { PreviewAssetLoader } from "./previewAssetLoader";
import { type PreviewViewport } from "./viewport";
import { type SubjectViewHandle } from "./subjectView";

/**
 * How long the load may go silent before the cover comes off anyway, in milliseconds.
 *
 * Idle, not total - see the effect that uses it.
 */
const LOAD_IDLE_LIMIT = 8000;

/** What usePreviewAssets reads from the rest of the preview. */
export interface PreviewAssetInputs {
    viewportRef: RefObject<PreviewViewport | null>;
    /** The subject on screen, whose tally the loader counts into and whose problems it adds to. */
    subject: SubjectViewHandle;
}

export type PreviewAssets = ReturnType<typeof usePreviewAssets>;

export function usePreviewAssets({ viewportRef, subject }: PreviewAssetInputs) {
    const { tally } = subject.view;
    const { tally: setTally, problems: setProblems } = subject.set;

    /**
     * Whether any `.fx` source was reachable at all.
     *
     * The difference between "nothing translated" and "there was nothing to translate". The game
     * ships COMPILED `.fxo`, not `.fx`, so without a shader directory configured every effect comes
     * back null and the count is 0 for a reason the reader can actually act on.
     */
    const [anyShaderSource, setAnyShaderSource] = useState(false);
    /** Whether the bloom has the values it draws with, read from the game's own effect. */
    const [bloomReady, setBloomReady] = useState(false);
    /** Whether this scene asked for any effect at all; a particle system asks for none. */
    const [shaderRequested, setShaderRequested] = useState(false);

    /** How many sub-meshes that actually reaches, out of how many are loaded. */
    const [translatedCount, setTranslatedCount] = useState({
        translated: 0,
        total: 0,
    });

    /**
     * The textures and effects the geometry needs in order to be drawn: asked for once each,
     * counted for the loading cover, and applied to the viewport as the replies land. See
     * `previewAssetLoader.ts`; the panel only hears about what it shows.
     */
    const [assets] = useState(() => {
        const loader: PreviewAssetLoader = new PreviewAssetLoader(
            () => viewportRef.current,
            {
                post: (message) => post(message),
                ledgersChanged: () =>
                    setTally((current) => ({
                        ...current,
                        requestedAssets: loader.requested,
                        settledAssets: loader.settled,
                    })),
                shaderRequested: () => setShaderRequested(true),
                shaderSourceFound: () => setAnyShaderSource(true),
                shaderSourcesForgotten: () => setAnyShaderSource(false),
                bloomReady: (ready) => setBloomReady(ready),
                translated: (coverage) => setTranslatedCount(coverage),
                problem: (severity, message) =>
                    setProblems((current) =>
                        current.some((p) => p.message === message)
                            ? current
                            : [...current, { severity, message }],
                    ),
            },
        );
        return loader;
    });

    /**
     * Asks the host for everything the geometry now loaded needs in order to be DRAWN.
     *
     * Textures are asked for only once the geometry that samples them exists, so nothing is fetched
     * for a part that failed to load. Effects are fetched once each; a missing one is normal and
     * simply leaves the archetype material in place.
     *
     * Shared by every path that puts geometry in the scene rather than written out at the one that
     * came first. A wreck arriving is the same question as a hardpoint arriving, and the breakoff
     * path having its own early return - and so no textures - was only visible as a black shape.
     */
    const requestMaterialAssets = useCallback(
        (viewport: PreviewViewport): void => {
            for (const name of collectTextureNames(
                viewport.materials.materialExtras(),
            )) {
                assets.requestTexture(name);
            }

            for (const shader of viewport.materials.shaderNames()) {
                assets.requestShader(shader);
            }
        },
        [assets],
    );

    const loading = loadState(tally);

    /**
     * Gives up on a load that has stopped moving.
     *
     * An IDLE deadline, not a total one: a capital ship on a cold index legitimately takes a while,
     * and a fixed budget would either cut that short or be so generous it never fires. What is
     * actually wrong is nothing arriving - a request the server never answers - and eight seconds
     * of silence says that whether the subject is a trooper or a Star Destroyer.
     *
     * The cover coming off early is the mild failure. Leaving it down over a model that is
     * perfectly visible underneath is the bad one.
     */
    useEffect(() => {
        if (!loading.covered) {
            return;
        }

        const timer = setTimeout(
            () => setTally((current) => ({ ...current, timedOut: true })),
            LOAD_IDLE_LIMIT,
        );

        return () => clearTimeout(timer);
    }, [
        loading.covered,
        setTally,
        tally.arrivedParts,
        tally.settledAssets,
        tally.expectedParts,
    ]);

    /**
     * The scene has finished loading: the textures it did not ask for are let go. Until here they
     * were kept, because a refresh asks for most of them again and gets "still yours" - after it,
     * what is on the GPU is what is drawn, not everything this panel has shown.
     */
    useEffect(() => {
        if (!loading.covered) {
            assets.releaseUnused();
        }
    }, [assets, loading.covered]);

    /**
     * Geometry loaded and not one mesh reaching the screen is worth saying out loud. It is a real
     * authoring state - every sub-mesh tagged for a damage or detail level this model never
     * selects, or the whole hull attached to a bone that ships hidden - and it is indistinguishable
     * from a broken preview if the panel just draws an empty grid.
     *
     * Said once the geometry is IN, not as each part arrives - see `nothingDrawn`.
     */
    useEffect(() => {
        if (
            !nothingDrawn(tally, viewportRef.current?.queries.stats() ?? null)
        ) {
            return;
        }

        setProblems((existing) =>
            existing.some((p) => p.message === NOTHING_DRAWN)
                ? existing
                : [
                      ...existing,
                      { severity: "warning", message: NOTHING_DRAWN },
                  ],
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps -- The tally by its counts: the object is new on every render.
    }, [tally.expectedParts, tally.arrivedParts, tally.timedOut]);

    return {
        assets,
        anyShaderSource,
        bloomReady,
        shaderRequested,
        translatedCount,
        setTranslatedCount,
        requestMaterialAssets,
        loading,
    };
}

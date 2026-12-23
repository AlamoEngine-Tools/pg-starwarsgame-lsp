// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The preview's renderer for the page's life: made once on the canvas, reachable from the page as the
// debug handle, wired to call the panel back, resized with its canvas and disposed with the page. Its
// lifetime is the canvas's, not the component's state - React re-renders when a checkbox moves, and a
// render loop must not be torn down for that.

import {
    type Dispatch,
    type RefObject,
    type SetStateAction,
    useEffect,
} from "react";
import { type PreviewBreakoffProp } from "../../protocol/modelPreview";
import { WRECK_EFFECT } from "./partIds";
import { ancestorsOf } from "./skeleton";
import { type TreeItem } from "./previewTree";
import { type TurretAim } from "./turretHandles";
import { BREAKOFF_ATTACHMENT, PreviewViewport } from "./viewport";
import { type ParticleEffects } from "./useParticleEffects";

/** What the page makes after the renderer, for the renderer to call back with. */
export interface LaterCallbacks {
    playEffect: ParticleEffects["playEffect"];
    dropPassiveEffects: ParticleEffects["dropPassiveEffects"];
    setTurretAims: Dispatch<SetStateAction<ReadonlyMap<string, TurretAim>>>;
}

/** What useViewportLifetime reads from the rest of the preview. */
export interface ViewportLifetimeInputs {
    canvasRef: RefObject<HTMLCanvasElement | null>;
    labelsRef: RefObject<HTMLDivElement | null>;
    viewportRef: RefObject<PreviewViewport | null>;
    setCollapsed: Dispatch<SetStateAction<ReadonlySet<string>>>;
    setCameraView: Dispatch<SetStateAction<string | null>>;
    setTreeItems: Dispatch<SetStateAction<TreeItem[]>>;
    selectHardpoint: (hardpointId: string) => void;
    /**
     * The callbacks the page makes AFTER the renderer, which has to exist before every other effect
     * runs. Read at the moment the viewport calls back, never while the renderer is being made.
     */
    later: () => LaterCallbacks;
}

export function useViewportLifetime({
    canvasRef,
    labelsRef,
    viewportRef,
    setCollapsed,
    setCameraView,
    setTreeItems,
    selectHardpoint,
    later,
}: ViewportLifetimeInputs): void {
    useEffect(() => {
        if (canvasRef.current === null || labelsRef.current === null) {
            return;
        }

        const viewport = new PreviewViewport(
            canvasRef.current,
            labelsRef.current,
        );
        viewportRef.current = viewport;

        // The renderer, reachable from the page. Everything that decides whether a mesh is on
        // screen - the level gates, the visibility overrides, the material each sub-mesh ended up
        // with - lives inside this object, and the standing rule is that rendering questions get
        // settled by driving the real thing rather than by reading the code. Without a handle the
        // playwright harness can only photograph the canvas, which is how "the collision hull is
        // white" and "some checkboxes do nothing" both went a long time without a cause.
        (window as unknown as { aetDebugViewport?: unknown }).aetDebugViewport =
            viewport;

        // The end of a piece of wreckage. `Death_Explosions` fires where it FINISHED - the
        // viewport keeps an empty marker there for exactly this - and the fire it was trailing
        // stops with it, which is the one thing an explosion does not do on its own.
        viewport.onBreakoffExpired = (
            key: string,
            prop: PreviewBreakoffProp,
        ): void => {
            const { playEffect, dropPassiveEffects } = later();

            viewport.particles.removeParticleSystem(`${WRECK_EFFECT}${key}`);
            dropPassiveEffects(`${BREAKOFF_ATTACHMENT}${key}`);

            playEffect(
                `explosion:${key}:${Date.now()}`,
                prop.deathExplosions ?? "",
                `${BREAKOFF_ATTACHMENT}${key}`,
                undefined,
                true,
            );
        };

        // Clicking a joint selects it in the tree; selecting in the tree highlights the joint. One
        // selection, two ways in, so neither view can disagree with the other about what is chosen.
        viewport.onBoneSelected = (index) => {
            if (index !== null) {
                setCollapsed((current) => {
                    const next = new Set(current);
                    // Tree ids, not raw bone indices: the tree holds meshes and emitters too, so a
                    // bone is keyed `bone:<index>` to keep the three kinds from colliding.
                    for (const ancestor of ancestorsOf(
                        viewport.queries.skeleton(),
                        index,
                    )) {
                        next.delete(`bone:${ancestor}`);
                    }
                    return next;
                });
            }
        };

        // The viewport owns the POSE - it is a bone quaternion, and a re-render that cleared it
        // would snap a turret back to rest mid-drag. What comes back here is a copy for the row to
        // read out, never the source.
        viewport.onTurretAimed = (id, aim) =>
            later().setTurretAims((current) => {
                const next = new Map(current);
                next.set(id, aim);
                return next;
            });

        // Orbiting leaves the preset behind, so the preset stops claiming to be where you are.
        viewport.onCameraMoved = () => setCameraView(null);
        viewport.onRowsSwitched = () => setTreeItems(viewport.rows.treeItems());
        viewport.onReticleClicked = (id) => selectHardpoint(id);

        const observer = new ResizeObserver(() => viewport.resize());
        observer.observe(canvasRef.current);

        return () => {
            observer.disconnect();
            viewport.dispose();
            viewportRef.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- One viewport for the page's life. What it calls back lists refs, setters and callbacks that never change.
    }, []);
}

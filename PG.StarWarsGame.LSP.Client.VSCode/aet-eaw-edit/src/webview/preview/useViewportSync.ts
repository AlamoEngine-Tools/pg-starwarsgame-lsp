// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Every setting the model preview pushes into its viewport, one effect each.
//
// The component held these as forty-odd lines of three-line effects scattered between the things
// they had nothing to do with. Each is still its own effect with its own dependency, so changing one
// setting pushes that setting and nothing else; what changed is that they are in one place, and the
// list of what the dock can change about the viewport can be read at a glance.
//
// Called after the renderer exists - its effect creates the viewport, and these run after it on the
// first frame, so the viewport starts with every value the panel holds.

import { type RefObject, useEffect, useEffectEvent } from "react";

import {
    hexFromColour,
    type BackgroundKind,
    type LightRig,
    type Wind,
} from "../../shared/viewerSettings";
import type { LabelMode } from "./skeleton";
import type { PreviewViewport } from "./viewport";
import { type TreeItem } from "./previewTree";
import { boneRowIndex } from "./weaponRows";
import { type PreviewHardpoint } from "../../protocol/modelPreview";

/** What the viewport is told, by the value the dock holds for it. */
export interface ViewportSettings {
    grid: boolean;
    floor: boolean;
    floorLevel: number;
    wireframe: boolean;
    heat: boolean;
    heatDebug: boolean;
    bloom: boolean;
    lights: LightRig;
    wind: Wind;
    weatherIntensity: number;
    background: BackgroundKind;
    skeleton: boolean;
    labelMode: LabelMode;
    drawDistance: number;
    selectedBones: ReadonlySet<number>;
    alt: number;
    lod: number;
    particles: boolean;
    particlesPaused: boolean;
    particleSpeed: number;
    animation: string | null;
    animationSpeed: number;
    animationLoop: boolean;
    animationPaused: boolean;
    /** The effects' own translated shaders, and with them Game mode's shadow volumes. */
    translated: boolean;
    /** Game rendering's stand-in shadow, for a model without a shadow mesh. */
    standInShadow: boolean;
}

/** What the panel reads back after a push that changes what the viewport reports. */
export interface ViewportSyncReadback {
    /** A level change hid or showed geometry: the stats, the attachments and the tree changed. */
    levelsApplied(viewport: PreviewViewport): void;
    /** The translated shaders were switched: how many sub-meshes they reach changed. */
    translatedApplied(viewport: PreviewViewport): void;
}

export function useViewportSync(
    viewportRef: RefObject<PreviewViewport | null>,
    settings: ViewportSettings,
    readback: ViewportSyncReadback,
): void {
    // The panel's to change from one render to the next; what the effects push is what decides that
    // they run, and they report to the readback of that moment.
    const levelsApplied = useEffectEvent((viewport: PreviewViewport) =>
        readback.levelsApplied(viewport),
    );
    const translatedApplied = useEffectEvent((viewport: PreviewViewport) =>
        readback.translatedApplied(viewport),
    );

    // ── the room ──────────────────────────────────────────────────────────────
    useEffect(() => {
        viewportRef.current?.environment.setGridVisible(settings.grid);
    }, [viewportRef, settings.grid]);

    useEffect(() => {
        viewportRef.current?.environment.setFloorVisible(settings.floor);
    }, [viewportRef, settings.floor]);

    useEffect(() => {
        viewportRef.current?.environment.setFloorLevel(settings.floorLevel);
    }, [viewportRef, settings.floorLevel]);

    useEffect(() => {
        viewportRef.current?.materials.setWireframe(settings.wireframe);
    }, [viewportRef, settings.wireframe]);

    useEffect(() => {
        viewportRef.current?.environment.setHeat(settings.heat);
    }, [viewportRef, settings.heat]);

    useEffect(() => {
        viewportRef.current?.environment.setHeatDebug(settings.heatDebug);
    }, [viewportRef, settings.heatDebug]);

    useEffect(() => {
        viewportRef.current?.environment.setBloom(settings.bloom);
    }, [viewportRef, settings.bloom]);

    useEffect(() => {
        viewportRef.current?.environment.setLightRig(settings.lights);
        viewportRef.current?.environment.setShadowColour(
            hexFromColour(settings.lights.shadow),
        );
    }, [viewportRef, settings.lights]);

    useEffect(() => {
        viewportRef.current?.particles.setWind(
            settings.wind.heading,
            settings.wind.speed,
        );
    }, [viewportRef, settings.wind]);

    useEffect(() => {
        viewportRef.current?.particles.setWeatherIntensity(
            settings.weatherIntensity,
        );
    }, [viewportRef, settings.weatherIntensity]);

    useEffect(() => {
        viewportRef.current?.environment.setBackground(settings.background);
    }, [viewportRef, settings.background]);

    useEffect(() => {
        viewportRef.current?.cameraRig.setDrawDistance(settings.drawDistance);
    }, [viewportRef, settings.drawDistance]);

    // ── the skeleton ──────────────────────────────────────────────────────────
    useEffect(() => {
        viewportRef.current?.overlay.setSkeletonVisible(settings.skeleton);
    }, [viewportRef, settings.skeleton]);

    useEffect(() => {
        viewportRef.current?.overlay.setLabelMode(settings.labelMode);
    }, [viewportRef, settings.labelMode]);

    useEffect(() => {
        viewportRef.current?.overlay.setSelectedBones(settings.selectedBones);
    }, [viewportRef, settings.selectedBones]);

    // ── the subject ───────────────────────────────────────────────────────────
    useEffect(() => {
        const current = viewportRef.current;
        current?.levels.setLevels(settings.alt, settings.lod);
        // Geometry may have been hidden or shown, which changes the stat line - and the tree's
        // checkboxes, since a level change drops every hand-set visibility along with it.
        if (current !== null) {
            levelsApplied(current);
        }
    }, [viewportRef, settings.alt, settings.lod]);

    useEffect(() => {
        const current = viewportRef.current;
        if (current === null) {
            return;
        }

        current.materials.setTranslatedShaders(settings.translated);

        // Game mode shadows the way the ENGINE does: stencil volumes cast by the model's own
        // authored shadow mesh, with the shadow colour reaching the hull as well as the ground,
        // and no shadow for a model without one. Default mode keeps three's shadow mapping.
        current.environment.setShadowVolumes(settings.translated);
        translatedApplied(current);
    }, [viewportRef, settings.translated]);

    useEffect(() => {
        viewportRef.current?.environment.setStandInShadow(
            settings.standInShadow,
        );
    }, [viewportRef, settings.standInShadow]);

    // ── particles ─────────────────────────────────────────────────────────────
    useEffect(() => {
        viewportRef.current?.particles.setParticlesVisible(settings.particles);
    }, [viewportRef, settings.particles]);

    useEffect(() => {
        viewportRef.current?.particles.setParticlesPaused(
            settings.particlesPaused,
        );
    }, [viewportRef, settings.particlesPaused]);

    useEffect(() => {
        viewportRef.current?.particles.setParticleSpeed(settings.particleSpeed);
    }, [viewportRef, settings.particleSpeed]);

    // ── animation ─────────────────────────────────────────────────────────────
    useEffect(() => {
        viewportRef.current?.animation.setAnimationSpeed(
            settings.animationSpeed,
        );
    }, [viewportRef, settings.animationSpeed]);

    useEffect(() => {
        viewportRef.current?.animation.setAnimationLoop(settings.animationLoop);
    }, [viewportRef, settings.animationLoop]);

    useEffect(() => {
        viewportRef.current?.animation.setPaused(settings.animationPaused);
    }, [viewportRef, settings.animationPaused, settings.animation]);
}

/** The selection as the viewport marks it: the boxes round the picked rows and the aimed hardpoint. */
export function useSelectionSync(
    viewportRef: RefObject<PreviewViewport | null>,
    {
        selected,
        treeItems,
        fireTarget,
        hardpoints,
    }: {
        selected: ReadonlySet<string>;
        treeItems: TreeItem[];
        /** The id of the hardpoint picked to be fired at, or empty. */
        fireTarget: string;
        /** The scene's hardpoints as they are when the selection moves. */
        hardpoints: () => readonly PreviewHardpoint[];
    },
): void {
    const hardpointsNow = useEffectEvent(() => hardpoints());

    // Depends on `treeItems` as well as on the selection, because the rows a box spans are only
    // known once the tree has been built - a selection restored before the model arrives would
    // otherwise box nothing and look broken.
    useEffect(() => {
        viewportRef.current?.overlay.setSelectedRows([...selected]);

        // A selected HARDPOINT outlines its own model rather than its attach bone's subtree. The
        // viewport decides whether it can - the part may not have arrived yet - see `boxTargetFor`.
        const aimed = hardpointsNow().find((h) => h.id === fireTarget);
        const aimedBone = aimed?.attachBone ?? null;

        viewportRef.current?.overlay.setSelectedHardpoint(
            aimed?.partId ?? null,
            aimedBone === null
                ? null
                : (boneRowIndex(
                      viewportRef.current?.rows.treeItems() ?? [],
                  ).get(aimedBone.toLowerCase()) ?? null),
        );
        // fireTarget is in the list because the effect READS it. Left out, the effect closed over
        // whichever hardpoint was aimed at last render - so picking one drew the box for the previous
        // one, or for none at all on the first pick.
    }, [viewportRef, selected, treeItems, fireTarget]);
}

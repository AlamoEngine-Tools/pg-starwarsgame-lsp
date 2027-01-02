// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The three.js side of the preview, kept imperative and apart from React.
//
// Mixing a render loop into a component means every state change risks tearing down a GPU context,
// and the two lifecycles do not line up: React re-renders on a checkbox, the scene should not. The
// component owns a canvas and calls into this; nothing here knows React exists.

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import { FIELD_OF_VIEW } from "./framing";
import { TransparentOrder } from "./drawOrder";
import type { PreviewBreakoffProp } from "../../protocol/modelPreview";
import { type TurretAim } from "./turretHandles";
import { OverlayLayer } from "./overlayLayer";
import {
    ACTIVE_SUBJECT,
    BREAKOFF_ATTACHMENT,
    type LoadedPart,
} from "./loadedPart";

export { ACTIVE_SUBJECT, BREAKOFF_ATTACHMENT };
import { VIEWPORT_BACKGROUND } from "./backdrop";
export { VIEWPORT_BACKGROUND };
import { TurretRig } from "./turretRig";
import { ParticleRig } from "./particleRig";
import { MaterialBinder } from "./materialBinder";
import { EnvironmentRig } from "./environmentRig";
import { ModelRows } from "./modelRows";
import { CameraRig } from "./cameraRig";
import { PartAssembly } from "./partAssembly";
import { DestructionRig } from "./destructionRig";
import { AnimationRig } from "./animationRig";
import { type CloakKind, type CloakLook } from "./cloakFade";
import { CaptureRig } from "./captureRig";
import { LevelGates } from "./levelGates";
import { UnitRules } from "./unitRules";
import { ModelQueries } from "./modelQueries";
import { type ViewportContext } from "./viewportContext";
import { TextureStore } from "./textureStore";
import { asOneChange } from "./sceneBatch";

export type {
    AddPartOptions,
    CaptureShot,
    ParticlePlacement,
    PresetView,
    ViewportStats,
} from "./viewportTypes";

export class PreviewViewport {
    /** Raised when a targeting mark is clicked, so the dock can follow the viewport. */
    onReticleClicked: ((hardpointId: string) => void) | null = null;
    /** Raised when a turret is dragged, so the row can read out where it now points. */
    onTurretAimed: ((id: string, aim: TurretAim) => void) | null = null;
    /** Raised when a joint is clicked, so the tree can follow the viewport. */
    onBoneSelected: ((index: number | null) => void) | null = null;
    /**
     * Raised the moment the reader drags the camera, so the preset readout can clear.
     *
     * A segmented control that keeps "Front" highlighted after you have orbited away from the front
     * is stating something false. The presets are a place to jump TO, not a mode the camera stays
     * in, and the control has to admit that as soon as the camera moves.
     */
    onCameraMoved: (() => void) | null = null;
    /** Parts came on or went off by themselves, with nothing pressed: the dock's rows follow. */
    onRowsSwitched: (() => void) | null = null;
    /**
     * Told when a piece of wreckage reaches the end of its declared lifetime.
     *
     * A callback rather than something polled: it is an EVENT, like a hardpoint's own death, and
     * the explosion it triggers has to be fetched by the client - the viewport has no way to ask
     * for a particle system itself.
     */
    onBreakoffExpired:
        ((key: string, prop: PreviewBreakoffProp) => void) | null = null;
    readonly renderer: THREE.WebGLRenderer;
    private readonly scene = new THREE.Scene();
    private readonly camera: THREE.PerspectiveCamera;
    private readonly controls: OrbitControls;
    /** Every decoded texture; the one place a texture is disposed. See `TextureStore`. */
    readonly textures = new TextureStore();
    private readonly clock = new THREE.Clock();
    /** The room and the light: lights, sky and stars, grid, floor and shadows, and the pass chain that draws a frame. See `EnvironmentRig`. */
    readonly environment: EnvironmentRig;
    /** The particle systems: what is attached where, what is fading out, and the step that runs them. See `ParticleRig`. */
    readonly particles: ParticleRig;
    private readonly parts = new Map<string, LoadedPart>();
    private readonly modelRoot = new THREE.Group();
    /**
     * The subject's GEOMETRY, carrying the object's `Scale_Factor`.
     *
     * Between `modelRoot` and the parts rather than on `modelRoot` itself, and the split is the
     * engine's own: its transform update puts no scale in the object's world matrix and applies the
     * scale to the model instead. So the scale belongs to the MODEL: geometry and bones are model
     * units and reach the world multiplied by it, while positions - and every range the XML
     * declares - are already world units.
     *
     * What that buys is that the things which must NOT scale stay on `modelRoot` and need no
     * correction at all:
     *
     * - **particle systems**, whose own scale is the `<Particle>` object's, not the ship's. The
     *   engine divides the parent's out explicitly - `Attach_To_Other_Game_Object` builds
     *   `Scale(child / parent) * Translate(offset)` - so an attached effect ends at its own scale
     *   while its POSITION still rides the scaled bone. A root-level scale would also have been
     *   unfixable here: `frameOf` overwrites the instance root's matrix every frame.
     * - **breakoff wrecks**, posed at a world position they captured themselves, whose drift is a
     *   per-frame world velocity.
     * - **hull-frame fire arcs**, which take their position from a bone and their length from a
     *   world range.
     *
     * Only what is parented INSIDE this node and must stay a world length needs undoing: the
     * bone-frame arcs and the turret handles, both of which counter-scale by `1 / scale`.
     */
    private readonly scaledRoot = new THREE.Group();
    /** The subject's `Scale_Factor`, or 1. The layers read it through the context. */
    private modelScale = 1;
    /** The materials: what every mesh is drawn with, the textures and effects bound to them, and the team tint. See `MaterialBinder`. */
    readonly materials: MaterialBinder;
    /** The model tree's rows: what each row stands for, its facts, and the reader's overrides. See `ModelRows`. */
    readonly rows: ModelRows;
    /** Seconds since the viewport opened, for the effects that read the clock. */
    private elapsed = 0;
    /** The clips: each subject's mixer, the clip playing, its speed and loop, and the visibility it drives. See `AnimationRig`. */
    readonly animation: AnimationRig;
    /** The still capture: one frame at a chosen size, with what it hides, then everything put back. See `CaptureRig`. */
    readonly capturer: CaptureRig;
    private frameHandle = 0;
    private disposed = false;
    /** The framing: how far the camera sits, what it is fitted to, the model's own cameras and the clip planes. See `CameraRig`. */
    readonly cameraRig: CameraRig;
    /** The detail and damage level, and the gates on what is drawn at it. See `LevelGates`. */
    readonly levels: LevelGates;
    /** The game's rules over the file's answer - see `unitRules.ts`. */
    readonly rules: UnitRules;
    /** What the model holds, asked of it: the skeleton, a bone's place, the stats and the levels it defines. See `ModelQueries`. */
    readonly queries: ModelQueries;
    /** Labels, reticles, selection boxes, the skeleton and the bone axes. See `OverlayLayer`. */
    readonly overlay: OverlayLayer;
    /** The firing arcs, the turret handles, the sweeps and the hand-set aims. See `TurretRig`. */
    readonly turret: TurretRig;
    /** The wreckage in the air and the death run of a ship spinning away. See `DestructionRig`. */
    readonly destruction: DestructionRig;
    /** The parts: loading one into the scene, attaching it to its bone, hiding and removing it, and walking their meshes. See `PartAssembly`. */
    readonly assembly: PartAssembly;

    constructor(
        private readonly canvas: HTMLCanvasElement,
        /** Absolutely-positioned container the bone labels are written into. */
        labelLayer: HTMLElement,
    ) {
        // `stencil` is NOT on by default in this three - it defaults to false, and without a
        // stencil buffer every stencil op is a silent no-op, so the shadow-volume count never
        // happens and the darken covers the entire frame instead of the shadow.
        this.renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: true,
            alpha: true,
            stencil: true,
        });
        this.renderer.setPixelRatio(
            Math.min(globalThis.devicePixelRatio ?? 1, 2),
        );

        // What is blended is drawn in the game's order, which is not three's - see `drawOrder.ts`.
        this.renderer.setTransparentSort(
            new TransparentOrder(
                () => this.camera,
                () => this.renderer.info.render.frame,
            ).compare,
        );

        // Two shadow techniques, one per renderer. The Game renderer casts the engine's: stencil
        // volumes (Crow, 1977) from the shadow mesh the model ships, and nothing at all for a model
        // without one - see `ShadowVolumePass`. This shadow map is the Default renderer's, cast from
        // the render geometry, and under Game only the stand-in for a model with no shadow mesh -
        // see `castsShadowMap`.
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

        this.camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 10000);
        this.controls = new OrbitControls(this.camera, canvas);
        this.controls.enableDamping = true;
        this.controls.screenSpacePanning = true;
        // `start`, not `change`: `change` also fires for the framing this class does itself, which
        // would clear the preset the same frame it was applied.
        this.controls.addEventListener("start", () => this.onCameraMoved?.());

        this.scene.background = new THREE.Color(VIEWPORT_BACKGROUND);
        this.modelRoot.add(this.scaledRoot);
        this.scene.add(this.modelRoot);

        const viewport = this;
        // One context for every layer: the scene objects, made once and never replaced, and the layers
        // themselves, so one layer asks another directly. The layers are getters because they are built
        // below one after another. What a layer still asks of the viewport itself - its clock, its scale,
        // its callbacks - is that layer's own host, read live at the moment the layer needs it.
        const context: ViewportContext = {
            scene: this.scene,
            camera: this.camera,
            renderer: this.renderer,
            canvas,
            controls: this.controls,
            modelRoot: this.modelRoot,
            scaledRoot: this.scaledRoot,
            parts: this.parts,
            textures: this.textures,
            labelLayer,
            get modelScale() {
                return viewport.modelScale;
            },
            get levels() {
                return viewport.levels;
            },
            get rules() {
                return viewport.rules;
            },
            get queries() {
                return viewport.queries;
            },
            get assembly() {
                return viewport.assembly;
            },
            get animation() {
                return viewport.animation;
            },
            get cameraRig() {
                return viewport.cameraRig;
            },
            get environment() {
                return viewport.environment;
            },
            get rows() {
                return viewport.rows;
            },
            get materials() {
                return viewport.materials;
            },
            get particles() {
                return viewport.particles;
            },
            get overlay() {
                return viewport.overlay;
            },
            get turret() {
                return viewport.turret;
            },
        };
        this.levels = new LevelGates(context);
        this.rules = new UnitRules(context);
        this.queries = new ModelQueries(context);
        this.assembly = new PartAssembly(context);
        this.destruction = new DestructionRig(context, {
            get onBreakoffExpired() {
                return viewport.onBreakoffExpired;
            },
        });
        this.animation = new AnimationRig(context);
        this.capturer = new CaptureRig(context, {
            resize: () => viewport.resize(),
        });
        // Before the environment, which places its key light against the framing sphere as it is built.
        this.cameraRig = new CameraRig(context);
        this.environment = new EnvironmentRig(context, {
            get elapsed() {
                return viewport.elapsed;
            },
        });
        this.rows = new ModelRows(context);
        this.overlay = new OverlayLayer(context, {
            get onReticleClicked() {
                return viewport.onReticleClicked;
            },
        });
        this.turret = new TurretRig(context, {
            get onTurretAimed() {
                return viewport.onTurretAimed;
            },
        });
        this.materials = new MaterialBinder(context);
        this.particles = new ParticleRig(context);

        // CAPTURE phase, so a grabbed turret knob is claimed before `OrbitControls` - registered on
        // this canvas above - can start an orbit. See `TurretRig.grabKnob`.
        canvas.addEventListener("pointerdown", this.onPointerDown, {
            capture: true,
        });
        canvas.addEventListener("pointermove", this.turret.onPointerMove);
        canvas.addEventListener("pointerleave", this.turret.onPointerLeave);
        // On the WINDOW, not the canvas: a drag that leaves the canvas must still end, and a
        // release outside it is the ordinary way a fast drag finishes.
        window.addEventListener("pointerup", this.turret.onPointerUp);
        window.addEventListener("pointercancel", this.turret.onPointerUp);

        this.resize();
        this.loop();
    }

    /** Removes everything, so a new subject starts from an empty scene. */
    clear(): void {
        this.particles.forgetSystems();

        // BEFORE the sweep below, not after: a wreck is one of those parts now, and taking it
        // apart a second time would dispose a tree that has already gone.
        this.destruction.clearBreakoffs();

        // BEFORE the parts are disposed. The pass holds its counting meshes by their SOURCE mesh,
        // and those sources are inside the trees about to go - so letting them be disposed first
        // leaves the map keyed by objects nobody else can reach.
        //
        // Nothing else takes them: `removePart` unregisters through
        // `PartAssembly.dropRegistrations`, but this sweep does not go through `removePart`, so every
        // subject switch left its volumes behind.
        // Measured: the palace alone registers 4 sources and 8 counting meshes; opened after the
        // Executor it reported 8 and 16, half of them belonging to a model no longer in the scene.
        // The stencil pass then counts geometry that is not there, which is why a handful of models
        // rendered differently depending on what had been looked at before them.
        this.environment.forgetShadowVolumes();

        this.assembly.disposeParts();

        this.turret.clearFireArcs();
        this.turret.clearTurretHandles();

        // The scale belongs to the SUBJECT. Left standing, the next one would be drawn at the last
        // one's - and a 0.5 ship followed by a 2.0 one is a four-fold error that looks like a
        // broken model rather than stale state.
        this.modelScale = 1;
        this.scaledRoot.scale.setScalar(1);

        this.cameraRig.forgetSpan();
        // The marks name parts that are about to stop existing; leaving them would draw a reticle
        // over the next model's geometry at whatever the last one's bounds happened to be.
        this.overlay.dropReticles();
        this.assembly.forgetParts();
        this.cameraRig.forgetBillboards();
        this.rules.forgetModel();
        // Every subject's clips, mixer, tracks, rest pose and node names at once. They hold nodes
        // of a model nobody is looking at any more, and keeping them would leak the whole graph.
        this.animation.forgetSubjects();
    }

    /**
     * Brings a cloak in, or - with null - lets it go: the subject's whole model fades and tints towards
     * it, and back - see `cloakFade.ts`. Only a unit that has a cloak ability shows any of it. Which
     * parts a cloak hides and shows is the unit's rules', on its timeline with the abilities.
     */
    setCloak(
        cloak: { look: CloakLook; kind: CloakKind } | null,
        hasCloak: boolean,
    ): void {
        this.animation.cloak.setHasCloak(hasCloak);
        this.animation.cloak.set(cloak?.look ?? null, cloak?.kind);
    }

    /**
     * Puts the subject's geometry at the size the game draws it.
     *
     * See {@link scaledRoot} for why this is one node down rather than on the model root. Anything
     * already drawn is rebuilt, because the two gizmos that counter-scale were built against the
     * old value.
     */
    setModelScale(scale: number): void {
        const next = Number.isFinite(scale) && scale > 0 ? scale : 1;

        if (next === this.modelScale) {
            return;
        }

        this.modelScale = next;
        this.scaledRoot.scale.setScalar(next);

        // The span is measured off world matrices, so it changes with the scale - and everything
        // sized against the subject reads it.
        this.cameraRig.forgetSpan();

        this.turret.applyModelScale();

        this.cameraRig.applyClipPlanes(
            this.cameraRig.boundingSphere(),
            this.cameraRig.fitDistance,
        );
    }

    /**
     * Runs `work` as one change to the scene: the rows are refreshed and the depth range refitted
     * once after it, however many of its steps asked for either. See `sceneBatch.ts`.
     */
    batch(work: () => void): void {
        asOneChange(this.rows, this.cameraRig, work);
    }

    resize(): void {
        const width = this.canvas.clientWidth || 1;
        const height = this.canvas.clientHeight || 1;

        this.renderer.setSize(width, height, false);
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
    }

    dispose(): void {
        this.disposed = true;
        // The capture flag has to match, or this silently removes nothing.
        this.canvas.removeEventListener("pointerdown", this.onPointerDown, {
            capture: true,
        });
        this.canvas.removeEventListener(
            "pointermove",
            this.turret.onPointerMove,
        );
        this.canvas.removeEventListener(
            "pointerleave",
            this.turret.onPointerLeave,
        );
        window.removeEventListener("pointerup", this.turret.onPointerUp);
        window.removeEventListener("pointercancel", this.turret.onPointerUp);
        cancelAnimationFrame(this.frameHandle);
        this.clear();
        this.textures.clear();
        this.controls.dispose();
        this.environment.dispose();
        this.renderer.dispose();
    }

    private onPointerDown = (event: PointerEvent): void => {
        if (this.turret.grabKnob(event)) {
            return;
        }

        if (!this.overlay.skeletonShown || this.onBoneSelected === null) {
            return;
        }

        const index = this.overlay.jointAt(event);
        if (index !== null) {
            this.onBoneSelected(index);
        }
    };

    private loop = (): void => {
        if (this.disposed) {
            return;
        }

        this.frameHandle = requestAnimationFrame(this.loop);

        const dt = this.clock.getDelta();
        this.elapsed += dt;
        this.animation.advance(dt);
        this.animation.applyAnimatedVisibility();
        // After the mixer, so the sweep turns on top of the pose the clip gave the bone this frame -
        // the composition `TurretRig.composeOnClip` sets up for the rest angle and the aim too.
        this.turret.advanceTurretSweep(dt);
        this.destruction.advanceBreakoffs(dt);
        this.destruction.advanceSpinAway(dt);
        // LAST among the things that move bones: the clip, the sweep and the spin-away have all had
        // their say, so the muzzle this reads is the one that will be drawn.
        this.turret.followHullArcs();
        // Same reason and same place: the turret bones have been moved for this frame, so the
        // tracks can now be put back in the frames their angles are measured against.
        this.turret.placeTurretAnchors();

        this.animation.advancePassiveSubjects(dt);

        // The subject's cloak coming in or going, and its shadow volumes with it - see
        // `cloakFade.ts`. The shadow map is not the cloak's.
        this.animation.cloak.step(dt);
        this.animation.light.step(dt);
        this.rules.setCloakShadowsOff(this.animation.cloak.volumesOff());
        if (this.rules.stepBlast(dt)) {
            this.onRowsSwitched?.();
        }

        this.controls.update();

        this.particles.step(dt, this.camera.matrixWorldInverse);

        this.overlay.beforeCamera(this.animation.active.mixer !== null);
        this.cameraRig.prepareForCamera();
        // After the camera's matrix is updated, so the marks are projected through THIS frame's view.
        // See `OverlayLayer.afterCamera`.
        this.overlay.afterCamera();

        this.environment.renderFrame();
    };
}

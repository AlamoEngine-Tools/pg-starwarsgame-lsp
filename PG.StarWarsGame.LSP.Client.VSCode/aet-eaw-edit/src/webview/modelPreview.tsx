// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The 3D preview panel: a canvas with the tool dock on the right, matching the layout the story
// graph, the localisation editors and the encyclopedia card already use.
//
// The dock's three levels have fixed MEANINGS, and a control goes in the one matching what it IS:
// the header reports state about the document (the subject and the lens dial), the content is
// this editor's library (the model's own stats and hardpoints), and the foot holds EVERY view
// control - camera angle, grid, which animation. Camera buttons floating over the canvas were the
// obvious place to write them and the wrong place to put them.
//
// The problems bar pops up from the bottom of the STAGE COLUMN, beside a full-height dock - never
// underneath it, and never as a list inside the dock, which is narrow enough to truncate every
// message. The localisation editor is the reference for this whole family of layout questions.
//
// React owns the chrome and nothing else. The renderer is a plain imperative object in
// preview/viewport.ts, held in a ref, because the two lifecycles do not line up: React re-renders
// when a checkbox moves, and a render loop must not be torn down for that.

import "./shared/l10nSetup";
import {
    type Dispatch,
    type SetStateAction,
    useCallback,
    useMemo,
    useRef,
    useState,
} from "react";
import { createRoot } from "react-dom/client";
import { PartBoundary } from "./shared/PartBoundary";
// Static, not dynamic: the webview is bundled as an IIFE, which cannot be code-split, so an
// `await import()` here would not build.

import type { PreviewBreakoffProp } from "../protocol/modelPreview";
import { PREVIEW_SCENE_KIND, PreviewScene } from "../protocol/modelPreview";
import { handoffFor } from "./preview/handoff";
import { AbilityInfoFlyout } from "./preview/panels/AbilityInfoFlyout";
import { CardInfoFlyout } from "./preview/panels/CardInfoFlyout";
import { AnimationSetFlyout } from "./preview/panels/AnimationSetFlyout";
import { DockContent } from "./preview/panels/DockContent";
import { DockHeader } from "./preview/panels/DockHeader";
import { DockFoot } from "./preview/panels/DockFoot";
import { PreviewStage } from "./preview/panels/PreviewStage";
import { PRESETS } from "./preview/previewLabels";
import { post } from "./preview/previewPost";
import { useCaptureSettings } from "./preview/useCaptureSettings";
import { useInspector } from "./preview/useInspector";
import { useHardpointList } from "./preview/useHardpointList";
import { useSubjectSync } from "./preview/useSubjectSync";
import { useStoredState } from "./preview/useStoredState";
import { useNotices } from "./preview/useNotices";
import { useOverlayPills } from "./preview/useOverlayPills";
import { useCameraBindings } from "./preview/useCameraBindings";
import { useFlyouts } from "./preview/useFlyouts";
import { usePreviewMessages } from "./preview/usePreviewMessages";
import { useSubjectView } from "./preview/subjectView";
import { useParticleEffects } from "./preview/useParticleEffects";
import { useModelTree } from "./preview/useModelTree";
import { useAbilities } from "./preview/useAbilities";
import { useAnimationTransport } from "./preview/useAnimationTransport";
import { useParticleTransport } from "./preview/useParticleTransport";
import { useCombatLens } from "./preview/useCombatLens";
import { usePreviewAssets } from "./preview/usePreviewAssets";
import { usePreviewSelection } from "./preview/usePreviewSelection";
import { useSelectAll } from "./preview/useSelectAll";
import { useViewportLifetime } from "./preview/useViewportLifetime";
import { useGameShadow } from "./preview/useGameShadow";
import { type TreeItem } from "./preview/previewTree";
import { type PreviewViewport, type ViewportStats } from "./preview/viewport";
import { Shell } from "./preview/previewShell";
import { parseHex } from "./preview/colour";
import { reviewFactionColour } from "./preview/colourUsability";
import { useRoomSettings } from "./preview/useRoomSettings";
import { useSelectionSync, useViewportSync } from "./preview/useViewportSync";
import {
    type DefinedLevels,
    type LevelCost,
    withDeclaredStages,
} from "./preview/levels";
import {
    groupChanges,
    type ParticleGroup,
    particleGroups,
} from "./preview/particleScene";
import { boneRowIndex } from "./preview/weaponRows";
import { type ReticleState } from "./preview/reticles";
import { type BreakoffAnchor } from "./preview/breakoff";
import { lodOnArrival, type SubjectState } from "../shared/subjectState";
import { type DirectionalName } from "../shared/viewerSettings";
import { RightDock } from "./shared/RightDock";

import { initPanelLayout } from "./shared/panelLayoutBridge";
import * as l10n from "@vscode/l10n";
import { vscodeApi } from "./shared/vscodeApi";
import { IconButton } from "./shared/Button";
import { type DialAction } from "./shared/RotaryModeSwitch";
import { resetScene } from "./preview/sceneReset";
import { PageToolbar } from "./shared/PageToolbar";
import { SeverityTag } from "./shared/SeverityTag";
import { worstFindings } from "./shared/problemList";
import { useClipPlayback } from "./preview/useClipPlayback";

// Reads the dock and drawer sizes the host seeded into the page, and reports
// every drag back to it. Must run before anything measures itself.
initPanelLayout(vscodeApi);

function ModelPreview(): React.JSX.Element {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const labelsRef = useRef<HTMLDivElement | null>(null);
    const viewportRef = useRef<PreviewViewport | null>(null);

    // The subject on screen and every value set on it, which a new scene rebuilds as one.
    const subject = useSubjectView();
    const {
        scene,
        problems,
        modelDetail,
        mode,
        emitters,
        hiddenEmitters,
        alt,
        lod,
        faction,
        customColour,
        attachmentIssues,
    } = subject.view;
    const {
        mode: setMode,
        hiddenEmitters: setHiddenEmitters,
        alt: setAlt,
        lod: setLod,
        faction: setFaction,
        customColour: setCustomColour,
        hasWeather: setHasWeather,
    } = subject.set;
    /** The scene, for the callbacks and the message handler, which run outside a render and outlive any one scene. */
    const sceneRef = useRef<PreviewScene | null>(scene);
    sceneRef.current = scene;
    const [stats, setStats] = useState<ViewportStats | null>(null);
    const [problemsOpen, setProblemsOpen] = useState(false);
    /** Nothing is written back until the stored room has been applied, or we would save defaults. */
    const restoredRef = useRef(false);

    // The room: every Tier 1 value, its restore, its reset and its save. See `useRoomSettings`.
    const room = useRoomSettings({
        restored: () => restoredRef.current,
        save: (settings) => post({ type: "setViewerSettings", settings }),
        isPreset: (view) => PRESETS.some((p) => p.view === view),
    });
    const {
        grid,
        setGrid,
        floor,
        setFloor,
        floorLevel,
        wireframe,
        setWireframe,
        heatOn,
        heatDebug,
        bloom,
        lights,
        cameraPresets,
        cameraBindings,
        wind,
        weatherIntensity,
        background,
        setCameraView,
        drawDistance,
        skeletonOn,
        setSkeletonOn,
        labelMode,
        setLabelMode,
        setFolded,
        translatedOn,
        particlesOn,
        setParticlesOn,
        particleSpeed,
        fireArcs,
        setFireArcs,
        applyRoom,
    } = room;

    const captureSettings = useCaptureSettings();

    /** Which light the Light section's four dials are editing. The rig has three and they share one row. */
    const [editing, setEditing] = useState<DirectionalName>("sun");

    const cameraState = useCameraBindings({
        cameraBindings,
        cameraPresets,
        editing,
        lights,
        scene,
        setCameraView,
    });
    const { applyBoundCamera } = cameraState;

    /**
     * The reader's own word about how to tint the hull, recorded as well as applied.
     *
     * The refs hold what they CHOSE; the state holds what this subject could honour. They have to be
     * two things: opening a unit whose roster lacks the chosen faction falls back to no tint, and
     * writing that fallback into the ref would throw the choice away on the way past. Which is the
     * half that was missing - the ref was only ever set from stored settings, so a faction picked
     * mid-session was lost at the next subject and the STARTUP value came back instead.
     */
    const chooseTint = (name: string, colour: string | null): void => {
        storedFactionRef.current = name === "" ? null : name;
        storedCustomColourRef.current = colour;
        setFaction(name);
        setCustomColour(colour);
    };

    /** The faction the reader last chose, by name, until this subject's own list arrives. */
    const storedFactionRef = useRef<string | null>(null);
    /** The colour they picked by hand instead, which every subject can wear. */
    const storedCustomColourRef = useRef<string | null>(null);

    /**
     * This subject's state from earlier in the session, until the scene arrives to apply it to.
     *
     * Held rather than applied on arrival: it lands before the scene, and the scene handler resets
     * every one of these fields on its way in.
     */
    const storedSubjectRef = useRef<SubjectState | null>(null);

    /**
     * Whether the scene being handled is a re-read rather than an opening.
     *
     * A ref and not state: it is read inside the message handler while parts stream in, and a state
     * update would not be visible to the closure that is already running.
     */
    const refreshingRef = useRef(false);

    const player = useAnimationTransport({
        scene,
        stats,
        subject,
        viewportRef,
    });
    const {
        animation,
        setAnimation,
        clipStart,
        animationPaused,
        animationSpeed,
        animationLoop,
        playhead,
        setPlayhead,
        setOverlay,
        scrubbingRef,
    } = player;

    const toggleSection = useCallback(
        (id: string) => {
            setFolded((current) => {
                const next = new Set(current);

                if (!next.delete(id)) {
                    next.add(id);
                }

                return next;
            });
        },
        [setFolded],
    );

    /**
     * The tree row whose details are open, if any.
     *
     * Deliberately NOT the selection. Details used to appear in the dock the moment anything was
     * picked, which made every click in the tree a page of text nobody asked for - and selecting is
     * how you aim the viewport, not how you ask what something is made of. It takes its own button
     * on the row now, and one row at a time.
     */
    const [detailsRow, setDetailsRow] = useState<string | null>(null);

    /** Everything the model is made of, for the one tree. */
    const [treeItems, setTreeItems] = useState<TreeItem[]>([]);

    /** The model the outstanding detail request was for, so a crossed reply can be spotted. */
    const detailWantedRef = useRef<string | null>(null);

    /** The combat lens's aim, which the selection sets; filled once the lens exists, below. */
    const fireTargetRef = useRef<Dispatch<SetStateAction<string>> | null>(null);
    const selection = usePreviewSelection({
        sceneRef,
        viewportRef,
        fireTargetRef,
    });
    const {
        selected,
        setSelected,
        anchor,
        setAnchor,
        clearSelection,
        selectBoneRow,
        selectHardpoint,
        selectedBones,
    } = selection;

    const flyouts = useFlyouts({
        clearSelection,
        detailsRow,
        selected,
    });
    const {
        searchPressed,
        infoCard,
        setInfoCard,
        cardInfoRef,
        cardInfoAt,
        infoAbility,
        setInfoAbility,
        abilityInfoRef,
        abilityInfoAt,
        hardpointSearchPressed,
    } = flyouts;

    // A particle file's player. Every scene that arrives starts it playing again, a refresh too: the
    // viewport rebuilds its systems from nothing for each one.
    const particleTransport = useParticleTransport(viewportRef, scene);
    const particlesPaused = particleTransport.run === "paused";

    const [reticlesOn, setReticlesOn] = useState(false);

    const abilityState = useAbilities({
        scene,
        setAnimation,
        subject,
        viewportRef,
        playSequence: player.playSequence,
        later: () => ({ ...particles, finishOff: combat.finishOff }),
    });
    const { activeAbilities, setActiveAbilities, abilityProxyIds } =
        abilityState;

    /**
     * Which of the seven targeting states the marks are drawn in.
     *
     * Enemy is where it opens: it is what you see looking at somebody else's ship, which is the
     * case a modder is checking. Tier 2 at most - it describes what you are inspecting right now,
     * not a habit - so it resets with the subject rather than being stored.
     */
    // Fixed. The tracked twin comes from HOVERING a mark, which is what the game does, so there is
    // no state to choose - see the note in the Hardpoints section. The other four states
    // (friendly, repairing, disabled and its tracked form) have no way in at present.
    const reticleState: ReticleState = "enemy";

    /**
     * Whether the reader has picked a detail level themselves.
     *
     * Until they do, the opening rule follows the model as its geometry arrives: the HIGHEST level,
     * which is the close-up one. The engine's numbering runs the opposite way to most - LOD0 is the
     * distant, lowest-detail mesh - so defaulting to zero opened every model on its crudest version.
     * Only a picked level is recorded for the next open; see `lodOnArrival` and `lodToRecord`.
     */
    const lodPickedRef = useRef(false);
    /** Whether this subject's stored damage state has been applied, which happens once per scene. */
    const altRestoredRef = useRef(false);
    const [levels, setLevels] = useState<DefinedLevels>({ alt: [0], lod: [0] });

    const tree = useModelTree({
        alt,
        hiddenEmitters,
        levels,
        lod,
        searchPressed,
        selected,
        setAlt,
        setHiddenEmitters,
        setLod,
        setTreeItems,
        subject,
        treeItems,
        viewportRef,
    });
    const { collapsed, setCollapsed, foldedRef, boneFilter, boneFilterMode } =
        tree;

    // The editor's Select All, on the rows the tree lists while the Model lens is in front.
    useSelectAll({
        treeListed: mode === "model" && treeItems.length > 0,
        rows: tree.treeRows,
        anchor,
        setSelected,
        setAnchor,
    });

    const shadow = useGameShadow({
        viewportRef,
        scene,
        stats,
        alt,
        lod,
        translatedOn,
        floor,
    });
    const { standInDrawn, noShadowMesh } = shadow;

    /**
     * What each detail level costs, for the detail level's list and its tooltip.
     *
     * Depends on `stats` for the reason the arcs and the reticles do - it is this component's
     * signal that geometry has arrived - and on `alt`, because a mesh tagged for another damage
     * stage is not part of what the level draws.
     */
    const lodCost = useMemo(
        () =>
            viewportRef.current?.queries.costByLod(levels.lod) ??
            new Map<number, LevelCost>(),
        // eslint-disable-next-line react-hooks/exhaustive-deps -- What the viewport answers changes with the damage state and the stats as well.
        [levels.lod, alt, stats],
    );

    /**
     * Wreckage waiting on its model to arrive.
     *
     * Same shape as the death-explosion queue beside it, and for the same reason: the GLB is asked
     * for at the moment of destruction, and the debris is spawned when it lands.
     */
    const breakoffsRef = useRef<
        {
            id: string;
            prop: PreviewBreakoffProp;
            at: BreakoffAnchor;
        }[]
    >([]);

    /**
     * The hardpoints destroyed now, for the effect callbacks and the message handler, which run outside
     * a render.
     *
     * Geometry and effects arrive asynchronously, so a part or system landing after a hardpoint
     * was destroyed has to see the current state rather than the one captured when the handler
     * was made.
     *
     * Made here rather than in the combat lens that owns `destroyed` and writes it, because those
     * callbacks are made before the lens and the lens is handed them.
     */
    const destroyedRef = useRef<ReadonlySet<string>>(new Set());

    /**
     * The bulk switches this scene offers, derived from it rather than stored.
     *
     * Deriving is what keeps the panel and the tree from disagreeing. The old version held a
     * `hiddenGroups` set beside the tree's own state and had to be re-seeded from the damage rules
     * in two places; miss one and the list claimed "off" about something visibly burning.
     */
    const groups = useMemo(
        () =>
            particleGroups({
                particles: scene?.particles ?? [],
                hardpoints: scene?.hardpoints ?? [],
            }),
        [scene],
    );

    const inspection = useInspector({
        detailWantedRef,
        detailsRow,
        modelDetail,
        setDetailsRow,
        treeItems,
        viewportRef,
    });

    useViewportLifetime({
        canvasRef,
        labelsRef,
        viewportRef,
        setCollapsed,
        setCameraView,
        setTreeItems,
        selectHardpoint,
        // Made further down, from the particle effects and the combat lens.
        later: () => ({ playEffect, dropPassiveEffects, setTurretAims }),
    });

    const previewAssets = usePreviewAssets({ viewportRef, subject });
    const {
        assets,
        anyShaderSource,
        shaderRequested,
        setTranslatedCount,
        requestMaterialAssets,
        loading,
    } = previewAssets;

    const refreshStats = useCallback(() => {
        const viewport = viewportRef.current;
        setStats(viewport?.queries.stats() ?? null);
        setHasWeather(viewport?.particles.hasWeather() ?? false);
        setTreeItems(viewport?.rows.treeItems() ?? []);
        // The geometry's own tags, WIDENED by what the object declares. A damage stage may touch
        // no geometry at all - see `withDeclaredStages` - so the model alone under-reports it.
        const defined = withDeclaredStages(
            viewport?.queries.definedLevels() ?? { alt: [0], lod: [0] },
            sceneRef.current?.damageStages ?? [],
        );
        setLevels(defined);

        const current = viewport?.queries.stats() ?? null;

        // Not until geometry has actually ARRIVED. `definedLevels` seeds its sets with 0, so an
        // empty model reports `lod: [0]` - a full-looking answer that is really "nothing has told me
        // anything yet". Choosing from it picked LOD 0 and latched, and since Alamo numbers detail
        // the other way up, every model opened at its LOWEST detail and stayed there. The guard
        // below tested for an EMPTY list, which that placeholder never is.
        if ((current?.parts ?? 0) === 0 || defined.lod.length === 0) {
            return;
        }

        // Where this subject was left, but only if the model still HAS that level. A mesh's `_ALT2`
        // suffix can be edited away between one open and the next, and restoring a level that no
        // longer exists shows nothing at all - indistinguishable from a broken model.
        const previous = storedSubjectRef.current;

        if (!altRestoredRef.current) {
            altRestoredRef.current = true;

            if (previous !== null && defined.alt.includes(previous.alt)) {
                setAlt(previous.alt);
            }
        }

        // The detail level on EVERY arrival, not on the first one: a unit's parts arrive one by one,
        // and a hardpoint's model arriving before the hull defines only LOD 0. The reader's pick
        // stands; a picked level restored from before is shown once the geometry defines it.
        setLod((shown) =>
            lodOnArrival(
                defined.lod,
                shown,
                lodPickedRef.current,
                previous?.lod ?? null,
            ),
        );
    }, [setAlt, setHasWeather, setLod]);

    const particles = useParticleEffects({
        assets,
        refreshStats,
        setHiddenEmitters,
        viewportRef,
    });
    const {
        pendingRef,
        passiveEffectIdsRef,
        effectDrawsNow,
        queuePassiveEffects,
        dropPassiveEffects,
        cancelEffect,
        attachPending,
        playEffect,
        prefetchEffects,
        takeSystem,
        systemMissing,
        forgetSystems,
    } = particles;

    /**
     * What is wrong with the colour currently applied, if anything.
     *
     * Recomputed rather than stored: it is a pure function of the chosen colour and the faction
     * list, and caching it would only create a second thing that can be stale.
     */
    const colourFindings = useMemo(() => {
        const chosen =
            customColour !== null
                ? parseHex(customColour)
                : (scene?.factions.find((f) => f.name === faction)?.color ??
                  null);

        return chosen === null
            ? []
            : reviewFactionColour(
                  chosen,
                  customColour !== null ? "" : faction,
                  scene?.factions ?? [],
              );
    }, [customColour, faction, scene]);

    /**
     * Switches every system in a group at once.
     *
     * Writes straight through to the systems and keeps nothing: the group's own switch reads back
     * out of them, so this is the only direction state ever moves. The tree refreshes with it,
     * because those same systems each have a row of their own.
     */
    const toggleGroup = useCallback(
        (group: ParticleGroup, visible: boolean): void => {
            const rows = viewportRef.current?.rows;

            if (rows === undefined) {
                return;
            }

            // Through the row chain like every other row, so the effects master and the level gate
            // still get their say and nothing writes visibility behind it. The ROW is asked for: an
            // effect merged into its proxy bone is not addressed as `particle:<id>`. One run of the
            // chain for the whole group, and each row's word as a press on that row would leave it.
            const authored = new Map(
                rows.treeItems().map((item) => [item.id, !item.gatedOff]),
            );
            rows.applyRowOverrides(
                groupChanges(
                    group.ids.map((id) => rows.rowForSystem(id)),
                    visible,
                    (row) => authored.get(row) ?? true,
                ),
            );

            setTreeItems(rows.treeItems());
        },
        [],
    );

    useClipPlayback({
        animation,
        clipStart,
        blendBetween: player.blendBetween,
        lods: levels.lod,
        setAlt,
        setAnimation,
        // Declared further down, with the rest of the combat lens.
        setDestroyed: (next) => setDestroyed(next),
        setLod,
        setTreeItems,
        viewportRef,
    });

    const combat = useCombatLens({
        abilityProxyIds,
        activeAbilities,
        animation,
        breakoffsRef,
        destroyedRef,
        dropPassiveEffects,
        cancelEffect,
        effectDrawsNow,
        fireArcs,
        mode,
        playEffect,
        playhead,
        scene,
        sceneRef,
        setAlt,
        setTreeItems,
        subject,
        viewportRef,
    });
    const {
        destroyed,
        setDestroyed,
        sweeping,
        attacker,
        setAttacker,
        fillAttackerFrom,
        attackerPresets,
        setAttackerPresets,
        setEnergyPool,
        hardpointHealth,
        fireTarget,
        setFireTarget,
        hiddenWeapons,
        setHiddenWeapons,
        setTurretAims,
        deadRef,
        cloneDeathRef,
        weapons,
        sweepable,
        draggableTurrets,
        shownTurrets,
        cards,
        looseWeapons,
    } = combat;
    fireTargetRef.current = setFireTarget;

    /**
     * Switches one weapon's arc on or off.
     *
     * Stores the weapons that are OFF, so the set is empty on a fresh subject however many hardpoints it
     * carries, and an id the reader never touched needs no entry at all.
     */
    const setWeaponArcs = useCallback(
        (id: string, on: boolean): void => {
            // Switching ONE cone on opens the master gate if it is shut. Without this the button did
            // nothing visible - the weapon left the hidden set and the stage pill still vetoed every
            // cone on the model - which reads as a broken control rather than as a gate.
            //
            // Only in this direction. Pressing the master itself is still all-or-nothing, and switching
            // a single cone OFF must not take the gate down with it: the others are still drawn.
            if (on) {
                setFireArcs(true);
            }

            setHiddenWeapons((current) => {
                if (current.has(id) !== on) {
                    return current;
                }

                const next = new Set(current);
                if (on) {
                    next.delete(id);
                } else {
                    next.add(id);
                }

                return next;
            });
        },
        [setFireArcs, setHiddenWeapons],
    );

    usePreviewMessages({
        applyBoundCamera,
        applyRoom,
        assets,
        attachPending,
        breakoffsRef,
        deadRef,
        cloneDeathRef,
        detailWantedRef,
        foldedRef,
        forgetSystems,
        altRestoredRef,
        lodPickedRef,
        passiveEffectIdsRef,
        pendingRef,
        playEffect,
        prefetchEffects,
        queuePassiveEffects,
        refreshStats,
        refreshingRef,
        requestMaterialAssets,
        restoredRef,
        sceneRef,
        setAttacker,
        fillAttackerFrom,
        setAttackerPresets,
        setDetailsRow,
        setEnergyPool,
        storedCustomColourRef,
        storedFactionRef,
        storedSubjectRef,
        subject,
        systemMissing,
        takeSystem,
        viewportRef,
    });

    const hardpointList = useHardpointList({
        cards,
        fireTarget,
        hardpointSearchPressed,
        infoCard,
        looseWeapons,
        setInfoCard,
    });

    /** Shield meshes the model names but does not shade as shields. Recomputed with the rows. */
    const shieldOffShader = useMemo(
        // Keyed on the ROWS: they are rebuilt whenever a part loads or the chain re-runs, which is
        // exactly when the answer can change. The viewport ref is deliberately not a dependency -
        // it never changes identity.
        () => viewportRef.current?.materials.shieldMeshesOffShader() ?? [],
        // eslint-disable-next-line react-hooks/exhaustive-deps -- Keyed on the rows, see above.
        [treeItems],
    );

    /** Which tree row each of the hull's own bones is, for the fire-bone buttons on a row. */
    const boneRows = useMemo(() => boneRowIndex(treeItems), [treeItems]);

    useSubjectSync({
        animation,
        clipRun: player.inSequence,
        customColour,
        destroyed,
        draggableTurrets,
        shownTurrets,
        faction,
        fireArcs,
        hardpointHealth,
        hiddenWeapons,
        mode,
        reticleState,
        reticlesOn,
        scene,
        scrubbingRef,
        setPlayhead,
        setOverlay,
        stats,
        sweepable,
        sweeping,
        viewportRef,
        weapons,
    });

    useStoredState({
        alt,
        animation,
        attacker,
        attackerPresets,
        boneFilter,
        boneFilterMode,
        collapsed,
        customColour,
        destroyed,
        faction,
        foldedRef,
        hiddenEmitters,
        loading,
        lod,
        lodPickedRef,
        restoredRef,
        setCollapsed,
        setTreeItems,
        storedSubjectRef,
        treeItems,
        viewportRef,
    });

    // Everything the dock pushes into the viewport. See `useViewportSync`; after the renderer's own
    // effect above, so the viewport starts with every value the panel holds.
    useViewportSync(
        viewportRef,
        {
            grid,
            floor,
            floorLevel,
            wireframe,
            heat: heatOn,
            heatDebug,
            bloom,
            lights,
            wind,
            weatherIntensity,
            background,
            skeleton: skeletonOn,
            labelMode,
            drawDistance,
            selectedBones,
            alt,
            lod,
            particles: particlesOn,
            particlesPaused,
            particleSpeed,
            animation,
            animationSpeed,
            animationLoop,
            animationPaused,
            translated: translatedOn,
            standInShadow: standInDrawn,
        },
        {
            levelsApplied: (viewport) => {
                setStats(viewport.queries.stats());
                setTreeItems(viewport.rows.treeItems());
            },
            translatedApplied: (viewport) =>
                setTranslatedCount(viewport.materials.translatedCoverage()),
        },
    );

    useSelectionSync(viewportRef, {
        selected,
        treeItems,
        fireTarget,
        hardpoints: () => sceneRef.current?.hardpoints ?? [],
    });

    /**
     * The skeleton control's three positions, over the two switches underneath.
     *
     * `skeletonOn` and `labelMode` are what the viewport takes, and they stay that way - the
     * viewport has no business knowing this is one control. Off is the only reading that needs a
     * choice made for it: leaving `labelMode` at whatever it was means turning the skeleton back
     * on restores the labelling you had, which is what you meant by turning it off.
     */
    const skeletonMode: "off" | "selected" | "always" = !skeletonOn
        ? "off"
        : labelMode === "all"
          ? "always"
          : "selected";

    const setSkeletonMode = (next: "off" | "selected" | "always"): void => {
        setSkeletonOn(next !== "off");

        if (next !== "off") {
            setLabelMode(next === "always" ? "all" : "selected");
        }
    };

    const noticeState = useNotices({
        anyShaderSource,
        attachmentIssues,
        colourFindings,
        noShadowMesh,
        problems,
        problemsOpen,
        shaderRequested,
        shieldOffShader,
        translatedOn,
    });
    const { notices, severity, problemsTitle } = noticeState;
    // What each hardpoint's name in the dock is squiggled with.
    const hardpointFindings = useMemo(
        () => worstFindings(notices, (notice) => notice.hardpointId),
        [notices],
    );
    const handoff =
        scene === null ? null : handoffFor(scene.kind, scene.sourceFile);

    // The subject back the way it loaded, in place. What the reader set up to look at it - camera,
    // overlays, lens, attacker, the tree's filter and folds - stays; see sceneReset.ts.
    const resetSceneNow = (): void =>
        resetScene({
            showRestPose: () => player.setAnimation(null),
            resetModel: tree.resetModel,
            forgetDetailPick: () => {
                lodPickedRef.current = false;
            },
            resetTurrets: () => {
                viewportRef.current?.turret.resetAllTurretAims();
                combat.setSweeping(new Set());
            },
            repair: () => {
                combat.repairTarget(false);
                combat.destroyAll(false, false);
            },
            resetUnitState: () => {
                combat.setSpeed(1);
                combat.setIonStunned(false);
                combat.setEnginesDisabled(false);
            },
            clearAbilities: () => setActiveAbilities(new Set()),
            clearSelection,
            restartParticles: particleTransport.restart,
            clearDamageLog: () => combat.setDamageLog([]),
        });

    // The reset is in the same slot in every lens; Gameplay adds its two at the other end.
    const dialActions: DialAction[] = [
        {
            id: "sceneReset",
            icon: "sceneReset",
            title: l10n.t(
                "Reset the scene - put the subject back as it loaded",
            ),
            slot: "start",
            onPress: resetSceneNow,
        },
        ...(mode === "gameplay"
            ? ([
                  {
                      id: "destroyAll",
                      icon: "effects",
                      title: l10n.t("Destroy all hardpoints"),
                      slot: "end",
                      disabled: !combat.cards.some((c) => c.isDestroyable),
                      disabledReason: l10n.t(
                          "No hardpoint on this model can be destroyed",
                      ),
                      onPress: () => combat.destroyAll(true),
                  },
                  {
                      id: "repairAll",
                      icon: "repair",
                      title: l10n.t("Repair all hardpoints"),
                      slot: "end-2",
                      disabled: combat.destroyed.size === 0,
                      disabledReason: l10n.t("No hardpoints destroyed"),
                      onPress: () => combat.destroyAll(false),
                  },
              ] satisfies DialAction[])
            : []),
    ];

    const pills = useOverlayPills({
        emitters,
        fireArcs,
        floor,
        grid,
        groups,
        hiddenWeapons,
        mode,
        particlesOn,
        reticleState,
        reticlesOn,
        scene,
        setFireArcs,
        setFloor,
        setGrid,
        setHiddenWeapons,
        setParticlesOn,
        setReticlesOn,
        setWireframe,
        weapons,
        wireframe,
    });
    const { overlays } = pills;

    return (
        <Shell>
            <PageToolbar
                actions={
                    // One tool per scene - see handoffFor. A particle file's is the Particle Editor.
                    handoff !== null && (
                        <IconButton
                            icon={handoff.icon}
                            className="as-action"
                            title={handoff.title}
                            disabled={handoff.disabledReason !== undefined}
                            disabledReason={handoff.disabledReason ?? ""}
                            onClick={() =>
                                post({
                                    type: "openExternal",
                                    tool: handoff.tool,
                                })
                            }
                        />
                    )
                }
                verdict={
                    <SeverityTag
                        severity={severity}
                        count={notices.length}
                        expanded={problemsOpen}
                        disabled={notices.length === 0}
                        disabledReason={l10n.t("No problems")}
                        title={problemsTitle}
                        onClick={() => setProblemsOpen((open) => !open)}
                    />
                }
            />
            <div className="body">
                <PreviewStage
                    canvasRef={canvasRef}
                    labelsRef={labelsRef}
                    viewportRef={viewportRef}
                    sceneRef={sceneRef}
                    subject={subject}
                    room={room}
                    cameraState={cameraState}
                    captureSettings={captureSettings}
                    flyouts={flyouts}
                    combat={combat}
                    abilityState={abilityState}
                    assets={previewAssets}
                    levels={levels}
                    lodCost={lodCost}
                    lodPickedRef={lodPickedRef}
                    overlays={overlays}
                    treeItems={treeItems}
                    chooseTint={chooseTint}
                    editing={editing}
                    setEditing={setEditing}
                    shadowReach={shadow.shadowReach}
                    standIn={shadow.standIn}
                    toggleSection={toggleSection}
                    notices={notices}
                    problemsOpen={problemsOpen}
                    setProblemsOpen={setProblemsOpen}
                />

                <RightDock
                    memoKey="modelPreview.dock"
                    headerHoldsDial
                    initialWidth={260}
                    minWidth={200}
                    maxWidth={460}
                    header={
                        <DockHeader
                            abilityState={abilityState}
                            dialActions={dialActions}
                            flyouts={flyouts}
                            mode={mode}
                            modelDetail={modelDetail}
                            player={player}
                            scene={scene}
                            setMode={setMode}
                            standInDrawn={standInDrawn}
                            stats={stats}
                        />
                    }
                    content={
                        <DockContent
                            abilityState={abilityState}
                            anchor={anchor}
                            boneRows={boneRows}
                            clearSelection={clearSelection}
                            combat={combat}
                            detailsRow={detailsRow}
                            emitters={emitters}
                            flyouts={flyouts}
                            groups={groups}
                            hardpointFindings={hardpointFindings}
                            hardpointList={hardpointList}
                            hiddenEmitters={hiddenEmitters}
                            inspection={inspection}
                            mode={mode}
                            particles={particles}
                            player={player}
                            scene={scene}
                            selectBoneRow={selectBoneRow}
                            selectHardpoint={selectHardpoint}
                            selected={selected}
                            setAnchor={setAnchor}
                            setSelected={setSelected}
                            setWeaponArcs={setWeaponArcs}
                            toggleGroup={toggleGroup}
                            tree={tree}
                            treeItems={treeItems}
                            viewportRef={viewportRef}
                        />
                    }
                    overview={
                        <DockFoot
                            abilityState={abilityState}
                            boneCount={stats?.bones ?? 0}
                            combat={combat}
                            mode={mode}
                            particleReady={emitters.length > 0}
                            particleSpeed={particleSpeed}
                            particleTransport={particleTransport}
                            player={player}
                            scene={scene}
                            setMode={setMode}
                            setParticleSpeed={room.setParticleSpeed}
                            setSkeletonMode={setSkeletonMode}
                            skeletonMode={skeletonMode}
                            viewportRef={viewportRef}
                        />
                    }
                />

                {/* What one row IS now opens as its own editor tab beside this one - see
                    `openInspector` and `modelInspectorPanel.ts`. It was a 320px flyout holding a
                    mesh's sections AND ten columns of vertex data, which is a page's worth of
                    reading in a fifth of the screen. The two flyouts below stayed: an ability and a
                    hardpoint card are a handful of rows, and they belong beside the thing that
                    named them. */}
                {/* What the FILE says about an ability, beside the card that names it. The card's
                    face carries what the GAME says; this is the other half. */}
                {infoAbility !== null && (
                    <AbilityInfoFlyout
                        abilityInfoAt={abilityInfoAt}
                        abilityInfoRef={abilityInfoRef}
                        abilityState={abilityState}
                        infoAbility={infoAbility}
                        setInfoAbility={setInfoAbility}
                    />
                )}

                {/* What a hardpoint measures. Its own flyout rather than an unfold inside the
                    card: an unfold pushes every card below it down the list, and this panel says
                    everything else of this shape - a tree row's details, the scene, the camera -
                    in a flyout. */}
                {infoCard !== null && (
                    <CardInfoFlyout
                        cardInfoAt={cardInfoAt}
                        cardInfoRef={cardInfoRef}
                        combat={combat}
                        infoCard={infoCard}
                        setInfoCard={setInfoCard}
                    />
                )}

                {/* Whose animations the scene plays (#164), beside the pill in the Animations
                    title - there while that title is, so it goes with the lens. */}
                {flyouts.animationSetOpen &&
                    mode === "animation" &&
                    scene?.animationSets && (
                        <AnimationSetFlyout
                            at={flyouts.animationSetAt}
                            flyoutRef={flyouts.animationSetRef}
                            sets={scene.animationSets}
                            hasObject={scene.kind === PREVIEW_SCENE_KIND.object}
                            onPick={(animationSet) => {
                                flyouts.setAnimationSetOpen(false);
                                post({ type: "setAnimationSet", animationSet });
                            }}
                            onClose={() => flyouts.setAnimationSetOpen(false)}
                        />
                    )}
            </div>
        </Shell>
    );
}

createRoot(document.getElementById("root")!).render(
    <PartBoundary part="page">
        <ModelPreview />
    </PartBoundary>,
);

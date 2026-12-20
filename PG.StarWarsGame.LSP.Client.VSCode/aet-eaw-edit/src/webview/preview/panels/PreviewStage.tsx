// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The preview's stage column: the canvas and everything drawn over it - the capture frame, the load
// cover, the top edge with the scene and camera flyouts it opens, the bottom edge with the subject's
// state, its abilities and the attacker, the flyouts those open - and the problems bar that pops up
// beneath it.

import {
    type Dispatch,
    type RefObject,
    type SetStateAction,
    useMemo,
    useRef,
    useState,
} from "react";
import { type PreviewScene } from "../../../protocol/modelPreview";
import { StageSlots } from "../../shared/Stage";
import { AbilitiesFlyout } from "./AbilitiesFlyout";
import { AbilityCommandBar } from "./AbilityCommandBar";
import { AttackControls } from "./AttackControls";
import { SubjectStateControls } from "./SubjectStateControls";
import { UnitStateControls } from "./UnitStateControls";
import { DamageLogFlyout } from "./DamageLogFlyout";
import { StageTopEdge } from "./StageTopEdge";
import { CaptureFrame } from "./CaptureFrame";
import { LoadCover } from "./LoadCover";
import { SceneFlyout } from "./SceneFlyout";
import { CameraFlyout } from "./CameraFlyout";
import { WeaponFlyout } from "./WeaponFlyout";
import { PreviewProblems, type PreviewProblemsProps } from "./PreviewProblems";
import { type StandInShadow } from "./LightSection";
import { turnedTurretCount } from "../turretHandles";
import { groundRange } from "../groundRange";
import { post } from "../previewPost";
import { type PreviewViewport } from "../viewport";
import { type TreeItem } from "../previewTree";
import { type DefinedLevels, type LevelCost } from "../levels";
import { type ShadowTintReach } from "../shadowVolumePass";
import { type SubjectViewHandle } from "../subjectView";
import { type RoomSettings } from "../useRoomSettings";
import { type CameraBindings } from "../useCameraBindings";
import { type CaptureSettings } from "../useCaptureSettings";
import { type Flyouts } from "../useFlyouts";
import { type CombatLens } from "../useCombatLens";
import { type Abilities } from "../useAbilities";
import { type PreviewAssets } from "../usePreviewAssets";
import { type OverlayPills } from "../useOverlayPills";
import {
    type DirectionalName,
    type DirectionalSetting,
} from "../../../shared/viewerSettings";

export interface PreviewStageProps {
    canvasRef: RefObject<HTMLCanvasElement | null>;
    labelsRef: RefObject<HTMLDivElement | null>;
    viewportRef: RefObject<PreviewViewport | null>;
    sceneRef: RefObject<PreviewScene | null>;
    /** The subject on screen: the scene, the lens, its levels and its tint. */
    subject: SubjectViewHandle;
    room: RoomSettings;
    cameraState: CameraBindings;
    captureSettings: CaptureSettings;
    flyouts: Flyouts;
    combat: CombatLens;
    abilityState: Abilities;
    assets: PreviewAssets;
    /** The levels the model defines, what each detail level draws, and whether the reader picked one. */
    levels: DefinedLevels;
    lodCost: Map<number, LevelCost>;
    lodPickedRef: RefObject<boolean>;
    overlays: OverlayPills["overlays"];
    /** The rows, rebuilt whenever geometry arrives - which is when the ground's range is measured again. */
    treeItems: TreeItem[];
    chooseTint: (name: string, colour: string | null) => void;
    editing: DirectionalName;
    setEditing: Dispatch<SetStateAction<DirectionalName>>;
    shadowReach: ShadowTintReach;
    standIn: StandInShadow;
    toggleSection: (id: string) => void;
    notices: PreviewProblemsProps["notices"];
    problemsOpen: boolean;
    setProblemsOpen: Dispatch<SetStateAction<boolean>>;
}

export function PreviewStage({
    canvasRef,
    labelsRef,
    viewportRef,
    sceneRef,
    subject,
    room,
    cameraState,
    captureSettings,
    flyouts,
    combat,
    abilityState,
    assets,
    levels,
    lodCost,
    lodPickedRef,
    overlays,
    treeItems,
    chooseTint,
    editing,
    setEditing,
    shadowReach,
    standIn,
    toggleSection,
    notices,
    problemsOpen,
    setProblemsOpen,
}: PreviewStageProps): React.JSX.Element {
    const { scene, mode, alt, lod, customColour, faction, hasWeather } =
        subject.view;
    const { alt: setAlt, lod: setLod } = subject.set;
    const { folded, cameraView, setCameraView, setLights } = room;
    const { authorCameras, cameraViews } = cameraState;
    const {
        captureSizeId,
        setCaptureSizeId,
        customCapture,
        setCustomCapture,
        captureDims,
        captureTransparent,
        setCaptureTransparent,
        captureScenery,
        setCaptureScenery,
    } = captureSettings;
    const {
        worldOpen,
        setWorldOpen,
        cameraOpen,
        setCameraOpen,
        abilitiesOpen,
        setAbilitiesOpen,
        attackOpen,
        setAttackOpen,
        abilitiesRef,
        infoAbility,
        setInfoAbility,
    } = flyouts;
    const { loading, anyShaderSource, bloomReady, translatedCount } = assets;
    const { logOpen } = combat;

    /** The preset whose name is being edited in its row, if any. */
    const [renamingPreset, setRenamingPreset] = useState<string | null>(null);

    /**
     * Whether the ground slider is being DRAGGED rather than stepped with the keyboard.
     *
     * The detent at zero exists because a pointer cannot reliably hit one position in four hundred.
     * A keyboard can: an arrow key moves exactly one step, so a reader who steps to the first mark
     * above the ground meant it and must get it. The flag is what tells the two apart - the change
     * event itself does not say where it came from.
     */
    const groundDragging = useRef(false);

    /**
     * How far the ground can be moved on this subject.
     *
     * Keyed on `treeItems` for the same reason the inspection is: that is what a load, a level
     * change or a reload rebuilds, so the track is re-scaled with the model rather than staying
     * sized for the last one.
     */
    const ground = useMemo(
        () =>
            groundRange(
                viewportRef.current?.cameraRig.subjectSphere.radius ?? 0,
            ),
        // eslint-disable-next-line react-hooks/exhaustive-deps -- The subject's size changes as its parts arrive, which is when the rows are rebuilt.
        [treeItems],
    );

    /** Changes one directional, leaving the other two and the global terms alone. */
    const setLight = (
        name: DirectionalName,
        change: Partial<DirectionalSetting>,
    ): void =>
        setLights((current) => ({
            ...current,
            [name]: { ...current[name], ...change },
        }));

    return (
        <div className="stage-column">
            <div className="viewport">
                <canvas ref={canvasRef} />
                <div className="bone-labels" ref={labelsRef} />

                {/* The area a capture writes, while the capture settings are open: the
                    largest box of the capture's shape that fits, centred, with the rest
                    dimmed - the same arithmetic the capture renders with (captureFrame). */}
                {cameraOpen &&
                    !folded.has("camera.capture") &&
                    captureDims !== null && (
                        <CaptureFrame captureDims={captureDims} />
                    )}

                {/* Over the canvas while the subject assembles itself.

                    The parts arrive one at a time and a part's textures cannot be asked for
                    until its geometry exists, so what a reader saw was a black hull, then
                    black turrets, then textures landing one by one. All of it is the load
                    order showing through, and none of it is worth watching. The counts are
                    here because a cover that says nothing turns a slow load into a hang. */}
                {loading.covered && <LoadCover loading={loading} />}

                {/* The SCENE's settings, not the model's - so they sit on the viewport
                    rather than off the dock that describes the subject. A globe in the
                    stage's own corner says "this is about the room you are looking into";
                    the same controls in the right-hand dock read as properties of the
                    model, and buried three quarters of that dock while open. */}
                <StageTopEdge
                    authorCameras={authorCameras}
                    cameraOpen={cameraOpen}
                    cameraView={cameraView}
                    cameraViews={cameraViews}
                    chooseTint={chooseTint}
                    customColour={customColour}
                    faction={faction}
                    overlays={overlays}
                    scene={scene}
                    setCameraOpen={setCameraOpen}
                    setCameraView={setCameraView}
                    setWorldOpen={setWorldOpen}
                    viewportRef={viewportRef}
                    worldOpen={worldOpen}
                    worldPillRef={flyouts.worldPillRef}
                    cameraPillRef={flyouts.cameraPillRef}
                />

                {worldOpen && (
                    <SceneFlyout
                        anyShaderSource={anyShaderSource}
                        bloomReady={bloomReady}
                        cameraState={cameraState}
                        editing={editing}
                        flyouts={flyouts}
                        ground={ground}
                        groundDragging={groundDragging}
                        hasWeather={hasWeather}
                        room={room}
                        scene={scene}
                        setEditing={setEditing}
                        setLight={setLight}
                        shadowReach={shadowReach}
                        standIn={standIn}
                        toggleSection={toggleSection}
                        translatedCount={translatedCount}
                    />
                )}

                {/* Where you look FROM. The mirror of the scene panel opposite, down to the
                    pill it opens at and the reset in its head - the two are the same kind
                    of thing about different halves of the picture. */}
                {cameraOpen && (
                    <CameraFlyout
                        cameraState={cameraState}
                        captureDims={captureDims}
                        captureScenery={captureScenery}
                        captureSizeId={captureSizeId}
                        captureTransparent={captureTransparent}
                        customCapture={customCapture}
                        flyouts={flyouts}
                        renamingPreset={renamingPreset}
                        room={room}
                        scene={scene}
                        sceneRef={sceneRef}
                        setCaptureScenery={setCaptureScenery}
                        setCaptureSizeId={setCaptureSizeId}
                        setCaptureTransparent={setCaptureTransparent}
                        setCustomCapture={setCustomCapture}
                        setRenamingPreset={setRenamingPreset}
                        toggleSection={toggleSection}
                        viewportRef={viewportRef}
                    />
                )}

                {/* The bottom edge: what the subject is DOING.

                    Three slots like the top edge, and for the reason recorded on
                    `.stage-slot` - two equal side slots are the whole of what centres the
                    middle one. It carried two absolutely-positioned plates before, which
                    was enough for two and is not enough for four.

                    The renderer used to sit here and does not any more: it is a standing
                    choice about how the PICTURE is drawn, not about what the subject is
                    doing, so it lives in Scene > Effects beside heat and bloom. What is
                    left on this edge is the subject's own state. */}
                <StageSlots
                    edge="bottom"
                    start={
                        <SubjectStateControls
                            alt={alt}
                            combat={combat}
                            levels={levels}
                            lod={lod}
                            lodPickedRef={lodPickedRef}
                            lodCost={lodCost}
                            scene={scene}
                            setAlt={setAlt}
                            setLod={setLod}
                            turretCount={combat.draggableTurrets.length}
                            turnedTurrets={turnedTurretCount(
                                combat.draggableTurrets,
                                combat.turretAims,
                            )}
                            onResetTurrets={() =>
                                viewportRef.current?.turret.resetAllTurretAims()
                            }
                            onPickEnvironment={(environment) =>
                                post({
                                    type: "setEnvironment",
                                    environment,
                                })
                            }
                        />
                    }
                    middle={
                        <AbilityCommandBar
                            abilitiesOpen={abilitiesOpen}
                            abilitiesPillRef={flyouts.abilitiesPillRef}
                            abilityState={abilityState}
                            combat={combat}
                            mode={mode}
                            scene={scene}
                            setAbilitiesOpen={setAbilitiesOpen}
                        />
                    }
                    end={
                        <>
                            <UnitStateControls combat={combat} scene={scene} />
                            <AttackControls
                                attackOpen={attackOpen}
                                attackPillRef={flyouts.attackPillRef}
                                combat={combat}
                                mode={mode}
                                scene={scene}
                                setAttackOpen={setAttackOpen}
                            />
                        </>
                    }
                />
                {/* What the command bar cannot say in an icon.

                    One row per ability: the art, the words the game shows, what it drives
                    on THIS model, and the jump to where it is defined. No switch - the bar
                    above owns that, and offering it twice would be two controls for one
                    fact. */}
                {abilitiesOpen && (
                    <AbilitiesFlyout
                        abilitiesPillRef={flyouts.abilitiesPillRef}
                        abilitiesRef={abilitiesRef}
                        abilityState={abilityState}
                        infoAbility={infoAbility}
                        setAbilitiesOpen={setAbilitiesOpen}
                        setInfoAbility={setInfoAbility}
                    />
                )}

                {/* What each shot DID, newest first - the reader asked for it in the shape
                    an old-school RPG reports a hit. The bars say what is left; this says
                    how it got that way, and the armour on every line is what answers "why
                    that number".

                    Its own flyout beside the settings, not a panel inside them: a log is
                    read after the fact and the settings are set before it. */}
                {logOpen && <DamageLogFlyout combat={combat} scene={scene} />}

                {/* The panel is INVERTED against the rest of the lens: everything else
                    here describes the subject, and this describes a weapon you build to
                    shoot it with. The heading says so, because a reader who assumes these
                    are the ship's own numbers would read every field backwards. */}
                {attackOpen && (
                    <WeaponFlyout
                        combat={combat}
                        flyouts={flyouts}
                        mode={mode}
                        scene={scene}
                    />
                )}
            </div>

            {problemsOpen && notices.length > 0 && (
                <PreviewProblems
                    notices={notices}
                    setProblemsOpen={setProblemsOpen}
                />
            )}
        </div>
    );
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Every icon the webviews draw, named by what it MEANS.
//
// Call sites ask for `skeleton` or `damage`, never for a library's own name. That is the whole point
// of this file: the mapping from a meaning to a glyph lives in one table, so re-drawing an icon, or
// changing icon library altogether, is an edit here and nowhere else. The preview had icons from
// three different naming schemes before this - a codicon class string, a pictogram, a bare word -
// and no way to see what the set as a whole looked like. A lint holds every other file to it:
// `codicon-` is named here, in SeverityTag.tsx and in ProblemsPanel.tsx, and nowhere else.
//
// Tabler (MIT) rather than codicons for the preview specifically. Codicons is an EDITOR icon set:
// 535 glyphs with no ground plane, no skeleton, no mesh, no LOD, no axes - the vocabulary a 3D
// viewport is made of. Tabler carries all of them, so the alternative was hand-drawing a domain set,
// which is more work and worse. The preview reads a little more like a modelling tool than the rest
// of the extension as a result; that boundary is deliberate and sits BETWEEN editors rather than
// inside one toolbar.
//
// React components, so each icon inlines as SVG: no font file, no stylesheet link, and nothing for
// the webview's content-security policy to allow. Tree-shaken, so only what this table names ships.

import {
    createReactComponent,
    IconAdjustments,
    IconAlertTriangle,
    IconArrowBackUp,
    IconArrowDown,
    IconArrowForward,
    IconArrowLeft,
    IconArrowRight,
    IconArrowsHorizontal,
    IconArrowsDiagonal,
    IconArrowUp,
    IconAsterisk,
    IconAtom,
    IconAxisX,
    IconBell,
    IconBinaryTree,
    IconBolt,
    IconBone,
    IconBook,
    IconBooks,
    IconBox,
    IconBrightnessHalf,
    IconCamera,
    IconCheck,
    IconChevronDown,
    IconChevronRight,
    IconChevronUp,
    IconRestore,
    IconRoad,
    IconCircleDot,
    IconCircleOff,
    IconCircleX,
    IconClipboardCopy,
    IconCloudDownload,
    IconCoins,
    IconColumns,
    IconCopy,
    IconCrosshair,
    IconCube,
    IconDeviceFloppy,
    IconDots,
    IconEngineOff,
    IconExternalLink,
    IconEye,
    IconEyeClosed,
    IconEyeDotted,
    IconFile,
    IconFileCode,
    IconFilter,
    IconFolder,
    IconFolderOpen,
    IconFolderQuestion,
    IconFolders,
    IconFootsteps,
    IconFilterOff,
    IconFlag,
    IconFlame,
    IconFocus2,
    IconGauge,
    IconGripVertical,
    IconGitBranch,
    IconGift,
    IconGridDots,
    IconHandClick,
    IconHeading,
    IconHeartBroken,
    IconHierarchy,
    IconHistory,
    IconId,
    IconInfoCircle,
    IconLanguage,
    IconLayersUnion,
    IconLayoutGrid,
    IconLayoutList,
    IconLink,
    IconList,
    IconListTree,
    IconLock,
    IconMesh,
    IconMessageCheck,
    IconMinus,
    IconMovie,
    IconMusic,
    IconPackage,
    IconPackageExport,
    IconPencil,
    IconPerspective,
    IconPhoto,
    IconPin,
    IconPinned,
    IconPlanet,
    IconPlayerPause,
    IconPlayerPlay,
    IconPlayerSkipBack,
    IconPlayerSkipForward,
    IconPlayerStop,
    IconPlayerTrackNext,
    IconPlayerTrackPrev,
    IconPlaylist,
    IconPoint,
    IconPlus,
    IconPolygon,
    IconProgressCheck,
    type IconProps,
    IconRadar,
    IconRadar2,
    IconRefresh,
    IconRepeat,
    IconReplace,
    IconRoute,
    IconRuler,
    IconRun,
    IconScript,
    IconSearch,
    IconSelector,
    IconSeparatorHorizontal,
    IconSettings,
    IconShadow,
    IconShape,
    IconSparkles,
    IconSpeakerphone,
    IconSquareMinus,
    IconStack2,
    IconStackBack,
    IconStackFront,
    IconStairsUp,
    IconSun,
    IconSunHigh,
    IconSunLow,
    IconSwords,
    IconTag,
    IconTank,
    IconTargetArrow,
    IconTexture,
    IconTimeline,
    IconTool,
    IconTransform,
    IconTrash,
    IconTypography,
    IconUrgent,
    IconUsers,
    IconView360,
    IconWaveSine,
    IconWind,
    IconWorld,
    IconX,
    IconAlarm,
    IconArrowBounce,
    IconArrowsMove,
    IconBan,
    IconBiohazard,
    IconBomb,
    IconBuildingCastle,
    IconBuildingSkyscraper,
    IconCircleCheck,
    IconClick,
    IconClock,
    IconCrown,
    IconCurrentLocation,
    IconDoorEnter,
    IconFlag2,
    IconFlag3,
    IconHammer,
    IconHomeOff,
    IconHomeX,
    IconHourglass,
    IconLasso,
    IconListCheck,
    IconLogin2,
    IconLogout,
    IconMap,
    IconMapPin,
    IconMathFunction,
    IconMeteor,
    IconMoodSad,
    IconMountain,
    IconParachute,
    IconPlaneArrival,
    IconPointer,
    IconRocket,
    IconShield,
    IconShieldHalf,
    IconShieldX,
    IconShoppingCart,
    IconSpy,
    IconThumbDown,
    IconThumbUp,
    IconTrophy,
    IconUserPlus,
    IconUserX,
    IconRobot,
    IconUser,
    IconUserCircle,
    IconZoomIn,
    IconZoomOut,
    IconAppWindow,
    IconArrowBigDown,
    IconArrowBigDownLine,
    IconArrowsExchange,
    IconArrowsJoin,
    IconAspectRatio,
    IconAspectRatioOff,
    IconAward,
    IconBiohazardOff,
    IconBrain,
    IconBuildingFactory,
    IconCalculator,
    IconCalculatorOff,
    IconChartBar,
    IconClipboardCheck,
    IconClipboardList,
    IconClipboardOff,
    IconClipboardPlus,
    IconClipboardText,
    IconClipboardX,
    IconClockPause,
    IconCloudFog,
    IconCoin,
    IconCoinOff,
    IconCpu,
    IconDeviceTv,
    IconDeviceTvOff,
    IconDice5,
    IconEraser,
    IconEyeOff,
    IconEyePin,
    IconEyeTable,
    IconFingerprint,
    IconFingerprintOff,
    IconFlagPlus,
    IconFlameOff,
    IconFlare,
    IconFocusCentered,
    IconGavel,
    IconHammerOff,
    IconHandFinger,
    IconHandMove,
    IconHandOff,
    IconHeartbeat,
    IconHighlight,
    IconHourglassHigh,
    IconIdBadge,
    IconLayoutBottombar,
    IconLockOpen,
    IconMenu2,
    IconMessageQuestion,
    IconMessageReport,
    IconMessages,
    IconMouse,
    IconNotebook,
    IconNotebookOff,
    IconPackageOff,
    IconParachuteOff,
    IconPercentage,
    IconPhotoVideo,
    IconPlaylistAdd,
    IconPointerOff,
    IconReload,
    IconRotate,
    IconRotateClockwise,
    IconScale,
    IconSchool,
    IconSeedling,
    IconShip,
    IconShoppingBag,
    IconSquareRounded,
    IconStairs,
    IconSwitchHorizontal,
    IconSword,
    IconTextSize,
    IconUserCheck,
    IconUserMinus,
    IconUserStar,
    IconUsersPlus,
    IconVideo,
    IconViewfinder,
    IconWand,
    IconWandOff,
    IconZoomScan,
} from "@tabler/icons-react";
import { type ComponentType } from "react";

import { ICON_GLYPHS, type IconGlyph } from "./iconGlyphs";

/**
 * A glyph of the extension's own icon font (resources/icons/font) as a Tabler component, for a type
 * no icon set held whole: it takes Tabler's size and colour, and its class names it
 * `tabler-icon-aet-<glyph>`.
 */
function fontGlyph(glyph: IconGlyph): ComponentType<IconProps> {
    const pascal = glyph
        .split("-")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join("");
    return createReactComponent("filled", `aet-${glyph}`, `Aet${pascal}`, [
        ["path", { d: ICON_GLYPHS[glyph], key: "glyph" }],
    ]);
}

/**
 * An eye half open: a solid upper lid over half a pupil, and a dashed lower lid. Drawn here on
 * Tabler's grid because no icon set holds one, and the dotted eye already says "inherited" in the
 * same tree. Its class names it `tabler-icon-aet-eye-some`.
 */
const IconEyeSome: ComponentType<IconProps> = createReactComponent(
    "outline",
    "aet-eye-some",
    "AetEyeSome",
    [
        ["path", { d: "M3 12c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6", key: "lid" }],
        ["path", { d: "M10 12a2 2 0 0 1 4 0", key: "pupil" }],
        [
            "path",
            {
                d: "M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6",
                strokeDasharray: "2 2.6",
                strokeLinecap: "butt",
                key: "under",
            },
        ],
    ],
);

/**
 * What the preview can draw, by meaning.
 *
 * Grouped the way the UI is: what the model is made of, what the room is, where you look from, and
 * the plain actions. A name here is a promise about MEANING - if a control's meaning changes, it
 * gets a different name rather than quietly keeping a glyph that no longer fits.
 */
const ICONS = {
    // ── what the model is made of ─────────────────────────────────────────────
    skeleton: IconBone,
    mesh: IconMesh,
    geometry: IconPolygon,
    collision: IconCube,
    shadowVolume: IconShadow,
    // A particle system, as everywhere the type is drawn: laser sparks.
    effects: fontGlyph("particles"),
    texture: IconTexture,
    detail: IconStack2,
    // A picture repeated two by two, to see whether its edges meet.
    tiled: IconLayoutGrid,
    // A sound's waveform: the sound player (#499). Not `audio`, which is the kind of entry listed.
    waveform: IconWaveSine,

    // A break, not a prohibition. This was a crossed-out circle, which is the glyph for OFF - and
    // it was the same glyph the faction palette uses for "no team tint", where it is right. Seen
    // side by side on a rendered panel, the damage slider read as a disabled control.
    damage: IconHeartBroken,

    // A mountain for the map environment a land unit is shown on: here it IS scenery, which is
    // why it was turned down for the ground plane.
    mapEnvironment: IconMountain,

    // A tank, because its turret is the one shape that says turret: there is no glyph for a turret
    // alone, and a crosshair is already the targeting mark.
    turret: IconTank,

    // What a unit is doing or has had done to it, beside its damage state: how fast it is going,
    // an ion stun - a charge, which the lens already has the bolt for - and its engines disabled
    // for a time.
    speed: IconGauge,
    ionStun: IconAtom,
    enginesDisabled: IconEngineOff,

    // ── the room ──────────────────────────────────────────────────────────────
    // A globe, not an aperture: this opens the settings for the ROOM the model stands in, and an
    // aperture reads as photography - which is the camera panel opposite.
    scene: IconWorld,

    // A trapezoid - a rectangle receding into the distance, which is what a ground plane looks
    // like from any camera that is not directly above it. Two others were tried and rejected by
    // looking at them: a mountain read as scenery, and Tabler's `baseline` draws a literal letter A
    // on a line, which reads as text formatting.
    ground: IconPerspective,
    grid: IconGridDots,
    light: IconSun,
    lightHigh: IconSunHigh,
    lightLow: IconSunLow,
    wind: IconWind,
    bloom: IconSparkles,

    // A disc half in shade: a shadow the preview casts in place of one the game does not draw.
    // Not `shadowVolume`'s glyph, which is the model's own shadow mesh - the thing this stands in for.
    standInShadow: IconBrightnessHalf,

    // A sweep of coverage from a point, which is what a weapon's firing arc is.
    arcs: IconRadar,

    // The mark the game puts over something you can shoot at. A crosshair rather than a dot or a
    // ring: it is the shape of the artwork it switches on.
    target: IconCrosshair,

    // FIRING at it, which is a different thing from the mark drawn over it: `target` is the mark,
    // this is the act. A target with an arrow struck into it, so the two do not read alike sitting
    // in the same corner of the stage.
    fire: IconTargetArrow,

    // Putting it back together. A wrench, not the undo arrow it used to borrow - undo is a
    // reversal of what YOU did, and repairing a hull is a thing done TO the model.
    repair: IconTool,

    // What has already happened, in order. Not a plain list: the log is a RECORD of shots, and the
    // clock face says the order is the point of it.
    log: IconHistory,

    // ── where you look from ───────────────────────────────────────────────────
    camera: IconCamera,
    axes: IconAxisX,
    capture: IconPhoto,
    frame: IconLayoutGrid,

    // ── plain actions ─────────────────────────────────────────────────────────
    // The absence of a choice, where a choice is normally shown - the faction palette's swatch for
    // no team tint at all. Distinct from `hidden`, which is about whether a thing is DRAWN.
    none: IconCircleOff,
    // A preview tile that does not apply to the entry on screen (#347): the same crossed circle,
    // here saying "not for this one" rather than "no choice".
    notApplicable: IconCircleOff,
    // A saved layout's tile whose kind an update took away (#347).
    removedTile: IconCircleX,
    // The arrange mode of a preview page (#347): the page action that turns it into its own editor,
    // the grip a tile is moved by, its size menu, and the column stepper's lower step.
    arrangeTiles: IconPencil,
    tileGrip: IconGripVertical,
    tileSize: IconArrowsDiagonal,
    fewer: IconMinus,
    // The tree row's three states, which are Blender's - see `preview/rowEye.ts`. `inherited` is
    // the one that needed a third glyph: a row undrawn because something ABOVE it is hidden, which
    // this control cannot change. A dotted eye reads as an answer nobody asserted, which is exactly
    // what it is.
    visible: IconEye,
    inherited: IconEyeDotted,
    hidden: IconEyeClosed,
    // A group's eye while only some of its effects play: half open. See `IconEyeSome`.
    visibleSome: IconEyeSome,
    // A row that stands for a group of rows: two bars, one over the other.
    rowGroup: IconLayoutList,
    details: IconInfoCircle,
    warning: IconAlertTriangle,
    error: IconCircleX,
    // Narrowing a list to what you are looking for. Not `measure` and not `details` - this one is
    // about what is SHOWN, and the two beside it are about reading one thing closely.
    search: IconSearch,
    settings: IconSettings,
    tune: IconAdjustments,
    measure: IconRuler,
    play: IconPlayerPlay,
    pause: IconPlayerPause,
    stop: IconPlayerStop,

    // The transport, spelled the way a CD player spells it - which is the reader's own reference,
    // and the only vocabulary these four have. A clip is a TRACK and a frame is a position within
    // it, so the double-arrow pair steps between clips and the single-arrow pair runs to an end of
    // the one playing. "Last frame" used to draw a bare play triangle, which is the same glyph as
    // Play and so said the opposite of what it did.
    previousClip: IconPlayerTrackPrev,
    firstFrame: IconPlayerSkipBack,
    lastFrame: IconPlayerSkipForward,
    nextClip: IconPlayerTrackNext,
    restart: IconRefresh,
    loop: IconRepeat,
    reset: IconArrowBackUp,
    add: IconPlus,
    // Stepping a number down. Not `remove`, which deletes and is drawn as a trash can.
    decrement: IconMinus,
    // Editing a name in place.
    rename: IconPencil,
    // Replacing what is saved by what is on screen now, keeping the name and what refers to it.
    overwrite: IconReplace,
    remove: IconTrash,
    copy: IconClipboardCopy,
    save: IconDeviceFloppy,
    close: IconX,
    check: IconCheck,
    /** A file a list groups its rows under, as the Problems view groups problems. */
    file: IconFile,
    /** Folds every group of a list at once - the Problems view's Collapse All. */
    collapseAll: IconSquareMinus,
    download: IconCloudDownload,
    open: IconExternalLink,
    moreActions: IconDots,
    /** Keeps a preview tab open, so the next entry opened gets a tab of its own. */
    pin: IconPin,
    /** Pins a filter's pick for the project, the value its clear button goes back to (#381). */
    pinSelection: IconPin,
    /** A filter whose pick is pinned for the project. */
    pinnedSelection: IconPinned,
    /** The column a table is sorted by, and which way. */
    sortAscending: IconArrowUp,
    sortDescending: IconArrowDown,

    // What an entry of the Mod Browser opens in: the assembled unit or a model in the 3D preview,
    // the object's encyclopedia card, the object with its variant chain merged.
    preview3d: IconView360,
    encyclopediaCard: IconId,
    effectiveObject: IconLayersUnion,

    // Jumping to where a name is DECLARED, which is not the same as `open` - that one is an
    // external link and means "hand this to another application". Drawn as the EDITOR's own
    // go-to-file, because the story graph already draws it that way and one action must not look
    // like two. `CODICONS` below routes it; the entry stays here so the meaning is still listed.
    definition: IconFileCode,
    /** Shows a file in the operating system's file manager. */
    reveal: IconFolderOpen,
    /** Goes to where the open entry is in the tree beside it: a reticle, but not `target`'s crosshair. */
    revealInTree: IconFocus2,
    expanded: IconChevronDown,
    collapsed: IconChevronRight,
    // A band that folds away upwards and opens downwards - the dock's header. The chevron points
    // the way pressing it moves the band, which is not what `expanded` and `collapsed` say: those
    // mark a row whose content sits below it.
    foldUp: IconChevronUp,
    unfoldDown: IconChevronDown,
    // The subject put back the way it loaded. A clock wound back rather than the undo arrow, which
    // is `reset` and takes back one thing.
    sceneReset: IconRestore,
    /** A list to pick from, opening whichever way it finds room. The mark on a PillSelect. */
    picker: IconSelector,

    bounds: IconBox,

    // ── the story graph's own tools ───────────────────────────────────────────
    // Taking every filter OFF at once. Not `reset`, which undoes what you did to the SUBJECT, and
    // not `search`, which is the control that put a filter on in the first place.
    clearFilter: IconFilterOff,
    // A column's own filter, in its header.
    filter: IconFilter,

    // Recomputing the automatic layout. The glyph is the shape the layout produces - a graph laid
    // out in ranks - because "arrange" on its own could mean sorting a list.
    arrange: IconHierarchy,

    // The two swimlane groupings. A thread is a sequence you follow down the graph and a chapter is
    // a division of the story, so one is drawn as an outline and the other as a book. They are a
    // PAIR and must not converge: the two are toggled independently and the reader has to see which
    // of them is on.
    threadLanes: IconListTree,
    chapterLanes: IconBook,

    // Which column a search reads its pattern in. The three ways of reading the pattern are not
    // icons: the search plate writes them out as the characters they mean.
    searchScope: IconColumns,
    // Entries that only repeat their parent, the layer above this file - the localisation search's
    // quick filter.
    layerAbove: IconStackBack,
    // Which layer an entry comes from - the Mod Browser's search and its column filter.
    origin: IconStackFront,
    // The factions a game object is affiliated with - the Mod Browser's search (#286). A
    // heraldic shield, halved: an allegiance, where the story's whole `guard` shield is a defence.
    affiliation: IconShieldHalf,
    // The story graph's three dropdown filters: a branch of the story, an event's lifecycle, and
    // whether the faction's manifest runs a plot or holds it suspended.
    branch: IconGitBranch,
    lifecycle: IconProgressCheck,
    plotState: IconPlayerPause,

    // ── the story simulation ──────────────────────────────────────────────────
    // What the running story is waiting on the AUTHOR for: a hand on a control, because every
    // decision here is the author standing in for the player.
    decision: IconHandClick,
    // The fact table the story reads - planets, units, tech, credits. The same globe as the
    // preview's room, and never beside it: one is the world a model stands in, this is the world a
    // story plays in.
    world: IconWorld,
    planet: IconPlanet,
    unit: IconUsers,
    tech: IconStairsUp,
    credits: IconCoins,
    flag: IconFlag,
    // A battle's outcome, which the author decides rather than fights.
    tactical: IconSwords,
    // A campaign script's state machine, drawn as a script rather than as a file: the file is what
    // `definition` opens; this is the thing running inside it.
    script: IconScript,
    // The record of what fired when. A timeline, not the preview's clock-faced `log`: the ticks
    // are the point of it.
    trace: IconTimeline,
    breakpoint: IconCircleDot,
    // Play picks itself up again once the decision it stopped for is answered.
    autoResume: IconArrowForward,
    // A speech or movie ends on its own on the next tick, rather than waiting for the author.
    mediaCompletes: IconMessageCheck,
    // The tint that shows which edges the story has run along.
    flow: IconRoute,
    map: IconMap,
    tradeRoute: IconRoad,
    rolePlayer: IconUser,
    roleHuman: IconUserCircle,
    roleAi: IconRobot,
    // What a story holds besides its battles (#497). A plot file is a file, drawn as one; a
    // notification is what a script raises for an event to hear; an AI trigger is what an event
    // sets for the AI to read, so it is the AI's glyph.
    plotFile: IconFileCode,
    notification: IconBell,
    aiTrigger: IconRobot,
    // A campaign set, as the campaign view drew it: a folder of the campaigns that share it. The
    // plain folder holds the campaigns of no set.
    campaignSet: IconFolders,
    folder: IconFolder,
    // Stepping INTO a battle's own graph from its node, and back OUT to the campaign event that
    // opens it. A pair of plain arrows: the two are a direction of travel between graphs.
    openSubgraph: IconArrowRight,
    openParentGraph: IconArrowLeft,
    // What an event node's type chip is: the condition that arms it, or what it hands out.
    trigger: IconBolt,
    reward: IconGift,
    // Taking the type off a node, which keeps the node. Not `remove`, which deletes and is a trash
    // can: this one is undone by choosing a type again.
    detach: IconX,
    // A node another project owns, which this one can read and not change.
    readOnly: IconLock,
    // The three ways a path filter runs from an event: what leads to it, both, what it leads to.
    incoming: IconArrowLeft,
    bothDirections: IconArrowsHorizontal,
    outgoing: IconArrowRight,

    // ── the mode dials ────────────────────────────────────────────────────────
    // A position is a 24px circle and the readout a 40px one, so these are thin, open glyphs: a
    // dense or already-round one fills its button edge to edge and the dial stops reading as a
    // dial. The same shapes the codicon set drew before (play, package, zap, eye, edit, play), so
    // a reader who knew the dials finds every position where it was.
    animationLens: IconPlayerPlay,
    modelLens: IconPackage,
    gameplayLens: IconBolt,
    viewMode: IconEye,
    editMode: IconPencil,
    simulationMode: IconPlayerPlay,

    // ── the localisation and credits docks ────────────────────────────────────
    // Filling one language's empty entries from another's text.
    fillLanguage: IconCopy,
    convertFormat: IconTransform,
    // Writing the files the game loads, which leave the editor as a package.
    exportFile: IconPackageExport,
    // The three kinds of credits line, by what each looks like on the crawl: a heading, a name in
    // larger type, a gap.
    creditsLabel: IconHeading,
    creditsName: IconTypography,
    creditsBlank: IconSeparatorHorizontal,
    // The aside under a dialog's buttons. Not `details`, which opens more about one thing: this one
    // is a sentence already on screen.
    note: IconInfoCircle,

    // What the Mod Browser lists, by what each thing is. A game object is an object of an XML type,
    // never a unit: most of them are not units. `script` above is the Lua script, as the story's.
    // A type has this one icon wherever it is drawn: its list, a relation holding it, a tile, a
    // dock section and a story event or reward about it.
    gameObject: fontGlyph("game-objects"),
    model: IconShape,
    animation: IconRun,
    audio: IconMusic,
    speech: IconMessages,
    enumeration: IconList,
    // A faction is the Empire's crest beside the Rebellion's: `flag` is a story's flag.
    faction: fontGlyph("faction"),
    // A Bink movie the game plays: `animation` is a model's.
    binkMovie: IconMovie,
    commandBarComponent: IconAppWindow,
    dynamicTrack: fontGlyph("dynamic-tracks"),
    gameConstants: IconSettings,
    hardpoint: IconCrosshair,
    heroClash: fontGlyph("hero-clash"),
    lightning: IconBolt,
    lightSource: IconSun,
    mousePointer: IconPointer,
    musicEvent: IconPlaylist,
    radarMap: IconRadar2,
    // An SFX event: `audio` is a sound file.
    sfxEvent: IconSpeakerphone,
    shadowBlob: IconShadow,
    targetingPriority: IconTargetArrow,
    terrainDecal: IconFootsteps,
    tradeRouteLines: IconTimeline,
    // The Scripts outline's folders, each by what its scripts do; GameObject's are `script`.
    scriptLibrary: IconBooks,
    storyScripts: fontGlyph("story"),
    aiScripts: IconRobot,
    evaluatorScripts: IconMathFunction,
    freeStoreScripts: IconShoppingCart,
    interventionScripts: IconUrgent,
    miscScripts: IconFolder,
    otherScripts: IconFolderQuestion,
    references: IconLink,
    // An animation set an object's override hands a model (#164): tied to the object, not picked.
    animationOverride: IconLink,
    tag: IconTag,
    // The Schema outline's types and behaviours.
    schemaType: IconBinaryTree,
    behaviour: IconBrain,
    // One value of an enum.
    enumValue: IconPoint,
    // The Localisation outline's files and their keys: texts in several languages.
    localisation: IconLanguage,
    // The Story outline's campaigns and their factions' stories: the world a story plays in, as
    // `world` is on the story graph.
    campaign: IconWorld,
    // What a story event type is, on its tile in the story graph's palette: one glyph per kind
    // of thing that happened. Events that are one thing under two names share one. The events
    // that are about a planet, a flag, credits, speech or a script take the story's own marks
    // above - see storyGraph/eventIcons.ts for which type takes which.
    baseLost: IconHomeX,
    era: IconHourglass,
    purchase: IconShoppingCart,
    heroCaptured: IconLasso,
    structure: IconBuildingCastle,
    allDestroyed: IconListCheck,
    click: IconClick,
    command: IconPointer,
    planetControl: IconFlag2,
    conquests: IconFlag3,
    construct: IconHammer,
    baseLevel: IconBuildingSkyscraper,
    corruption: IconBiohazard,
    missionComplete: IconCircleCheck,
    missionFailed: IconCircleX,
    heroDefeated: IconUserX,
    deploy: IconParachute,
    destroyed: IconBomb,
    baseDestroyed: IconHomeOff,
    difficulty: IconAdjustments,
    elapsed: IconClock,
    orbitEntered: IconLogin2,
    bounced: IconArrowBounce,
    positionRevealed: IconMapPin,
    sabotage: IconSpy,
    garrison: IconDoorEnter,
    genericEvent: IconAsterisk,
    guard: IconShield,
    invasionBounced: IconShieldX,
    landed: IconPlaneArrival,
    landBattle: IconMountain,
    battleStarted: IconMap,
    battlesLost: IconThumbDown,
    missionLost: IconMoodSad,
    heroMoved: IconArrowsMove,
    noEvent: IconBan,
    objectiveTimeout: IconAlarm,
    menuOpened: IconFolderOpen,
    planetDestroyed: IconMeteor,
    politicalControl: IconCrown,
    reinforced: IconUserPlus,
    retreated: IconLogout,
    spaceBattle: IconRocket,
    arrived: IconCurrentLocation,
    proximity: IconRadar,
    victory: IconTrophy,
    battlesWon: IconThumbUp,
    zoomIn: IconZoomIn,
    zoomOut: IconZoomOut,
    // What a story reward type is, on its tile and on the node that holds it: one glyph per kind of
    // thing it does. A reward that does what an event or a story mark above already means takes
    // that meaning - see storyGraph/rewardIcons.ts for which type takes which.
    retryDialogShown: IconRotate,
    objectiveAdded: IconClipboardPlus,
    bombardDelay: IconHourglassHigh,
    buildable: IconLockOpen,
    ownerChanged: IconReplace,
    commandBarMovie: IconDeviceTv,
    autoresolveOff: IconCalculatorOff,
    bountyOff: IconCoinOff,
    constructOff: IconHammerOff,
    deployOff: IconParachuteOff,
    eventDisabled: IconHandOff,
    specialStructure: IconShield,
    dualFlash: IconArrowsExchange,
    autoresolve: IconCalculator,
    bounty: IconCoin,
    victoryMovie: IconAward,
    combatCinematic: IconVideo,
    eventEnabled: IconHandClick,
    fleetCombine: IconArrowsJoin,
    fogOfWar: IconCloudFog,
    corruptionHologram: IconMessageReport,
    invasion: IconSword,
    objectives: IconClipboardList,
    overwhelmingOdds: IconScale,
    tutorialFinished: IconSchool,
    mapObjectFlashed: IconZoomScan,
    fleetFlashed: IconShip,
    guiPointer: IconArrowBigDown,
    objectFlashed: IconFlare,
    planetPanel: IconAppWindow,
    productionChoice: IconBuildingFactory,
    specialAbility: IconSparkles,
    terrain: IconMountain,
    unitFlashed: IconIdBadge,
    blackMarketGift: IconShoppingBag,
    autoresolveHidden: IconEyeOff,
    cursorHidden: IconPointerOff,
    raidSlotHidden: IconFlameOff,
    smuggleSlotHidden: IconPackageOff,
    stealSlotHidden: IconFingerprintOff,
    tutorialCursorHidden: IconArrowBigDownLine,
    objectHighlighted: IconHighlight,
    flagIncremented: IconFlagPlus,
    campaignLoaded: IconPlaylistAdd,
    controlsLocked: IconMouse,
    planetSelectionLocked: IconFocusCentered,
    unitLocked: IconLock,
    fleetMoved: IconRoute,
    multimedia: IconPhotoVideo,
    abilities: IconWand,
    objectiveComplete: IconClipboardCheck,
    objectiveFailed: IconClipboardX,
    galacticPause: IconClockPause,
    pauseMenu: IconMenu2,
    planetPicked: IconHandFinger,
    randomStory: IconDice5,
    objectivesCleared: IconClipboardOff,
    corruptionRemoved: IconBiohazardOff,
    objectiveRemoved: IconEraser,
    abilitiesRemoved: IconWandOff,
    storyGoalRemoved: IconNotebookOff,
    unitRemoved: IconUserMinus,
    eventReset: IconRotateClockwise,
    planetRevealed: IconEyePin,
    screenText: IconTextSize,
    cameraScrolled: IconViewfinder,
    scrollLocked: IconHandMove,
    advisor: IconRobot,
    health: IconHeartbeat,
    maxTechLevel: IconStairs,
    planetSpawn: IconPercentage,
    planetVisibility: IconEyeTable,
    sandboxObjectives: IconListCheck,
    spawn: IconSeedling,
    tacticalMap: IconMap,
    weather: fontGlyph("weather"),
    commandBar: IconLayoutBottombar,
    raidSlot: IconFlame,
    smuggleSlot: IconPackage,
    specialSlot: IconSquareRounded,
    stealSlot: IconFingerprint,
    skirmishRules: IconGavel,
    heroSpawned: IconUserStar,
    cinematicMode: IconAspectRatio,
    statistic: IconChartBar,
    cinematicModeOff: IconAspectRatioOff,
    commandBarMovieOff: IconDeviceTvOff,
    storyGoal: IconNotebook,
    controlSwitched: IconCpu,
    sidesSwitched: IconSwitchHorizontal,
    aiTriggered: IconBrain,
    tutorialDialog: IconMessageQuestion,
    tutorialPlayer: IconUserCheck,
    uniqueUnit: IconUsersPlus,
    objectiveUpdated: IconClipboardText,
    retryDialog: IconReload,
} satisfies Record<string, ComponentType<IconProps>>;

export type IconName = keyof typeof ICONS;

// ── Which meanings the EDITOR already has a glyph for ─────────────────────────
//
// Tabler answers the domain because codicons has no 3D vocabulary - no ground plane, no skeleton,
// no mesh, no LOD, no axes - and hand-drawing that set would be more work and worse. That argument
// covers the DOMAIN and stops there.
//
// A handful of marks are the editor's own and a reader has learned them there. "Go to where this
// is defined" is drawn by the editor as `go-to-file`; answering it with a different picture here
// makes one action look like two. The table below routes those meanings past their Tabler entries,
// so a call site still asks for a meaning and this decides which set answers it.

/** Meanings that keep the editor's glyph rather than taking Tabler's. */
const CODICONS = {
    definition: "go-to-file",
} as const satisfies Partial<Record<IconName, string>>;

type CodiconMeaning = keyof typeof CODICONS;

/** Every meaning answered by a codicon, for the test that keeps this list honest. */
export const CODICON_NAMES = Object.keys(CODICONS) as CodiconMeaning[];

/** The codicon name for a meaning, or null when Tabler answers it. */
export function codiconFor(name: string): string | null {
    return CODICONS[name as CodiconMeaning] ?? null;
}

export interface IconProps_ {
    name: IconName;

    /**
     * Pixel size. 16 by default, which is the size the rest of this extension's chrome is drawn at -
     * Tabler's own default is 24 and would tower over everything beside it.
     */
    size?: number;
}

export function Icon({ name, size = 16 }: IconProps_): React.JSX.Element {
    // An EDITOR mark keeps the editor's own glyph - see `CODICONS` above. Everything else is
    // Tabler's.
    const codicon = codiconFor(name);

    if (codicon !== null) {
        return (
            <span
                className={`codicon codicon-${codicon}`}
                style={{ fontSize: size }}
                aria-hidden="true"
            />
        );
    }

    const Glyph = ICONS[name];

    // `currentColor` and aria-hidden are the two things that make an icon behave: it takes the
    // colour of whatever it sits in - including a disabled or a warning state - and it is invisible
    // to a screen reader, which reads the control's own label instead.
    return (
        <Glyph size={size} stroke={2} color="currentColor" aria-hidden="true" />
    );
}

/** The three severities a problem row can carry, which are also the editor's codicon names. */
export type Severity = "error" | "warning" | "info";

/**
 * A problem's severity mark: the editor's own error, warning and info codicons.
 *
 * The one family drawn from codicons on purpose, so a finding here carries the mark the Problems view
 * and the gutter show for the same finding. Coloured by the row it sits in; `className` adds the
 * `sev-*` class where a row colours the mark itself.
 */
export function SeverityMark(props: {
    severity: Severity;
    className?: string;
}): React.JSX.Element {
    return (
        <span
            className={
                `codicon codicon-${props.severity}` +
                (props.className ? ` ${props.className}` : "")
            }
            aria-hidden="true"
        />
    );
}

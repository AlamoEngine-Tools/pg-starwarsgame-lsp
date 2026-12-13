// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The data objects the panels keep between sessions (#505), each the counterpart of a C# class in
// PG.StarWarsGame.LSP.Server/Persistence/ViewDataObjects.cs under the same `_type` - Eclipse Scout's
// pairing of a backend DoEntity with a frontend BaseDoEntity. The server owns what makes an object
// durable: its version, the steps that bring an old one forward, and its shape pin. This side builds
// and reads them. `DataObjectMappingTest` fails when the two lists drift apart.

/** What every data object carries: its type, and the version the server stamped on it. */
export interface DoEntity {
    _type?: string;
    _typeVersion?: string;
}

/** Every data object's `_type`, by the name the client uses for it. */
export const DATA_OBJECT_TYPES = {
    dialogPlacement: "aetswg.DialogPlacement",
    dockSize: "aetswg.DockSize",
    previewRoom: "aetswg.PreviewRoom",
    weaponBench: "aetswg.WeaponBench",
    previewFaction: "aetswg.PreviewFaction",
    encyclopediaScreen: "aetswg.EncyclopediaScreen",
    tileLayout: "aetswg.TileLayout",
    canvasView: "aetswg.CanvasView",
    simulationView: "aetswg.SimulationView",
} as const;

/** Where a dialog was last placed: its corner as a share of the room around it, and its size. */
export interface DialogPlacementDo extends DoEntity {
    xRatio: number;
    yRatio: number;
    width: number;
    height: number;
}

/** How wide a dock is. */
export interface DockSizeDo extends DoEntity {
    width: number;
}

/** The screen the encyclopedia card is drawn for. */
export interface EncyclopediaScreenDo extends DoEntity {
    width: number;
    height: number;
}

/** What a graph canvas draws behind its nodes that is the reader's choice: the dotted grid. */
export interface CanvasViewDo extends DoEntity {
    grid: boolean;
}

/** How the story simulator plays a story forward, and what its canvas leaves out while it runs. */
export interface SimulationViewDo extends DoEntity {
    /** One tick per press, or `ticksPerSecond`. */
    pace: "step" | "custom";
    ticksPerSecond: number;
    /** Whether an answer sets the story going again. */
    autoResume: boolean;
    /** The path taken stands out, and the rest recedes. */
    activeOnly: boolean;
    /** The flow tints are off the edges. */
    hideFlow: boolean;
    /** The script states are off the canvas. */
    hideLua: boolean;
}

/** The faction a preview tints with, by name, or a colour chosen by hand as `#rrggbb`. */
export interface PreviewFactionDo extends DoEntity {
    faction: string | null;
    customColour: string | null;
}

/** One tile of a layout, placed and sized in grid cells; a spacer's id starts with `spacer:`. */
export interface LayoutTilePart {
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    /** Whether the tile is shown; a spacer always is. */
    shown: boolean;
}

/**
 * A preview page's tiles (#347): its column count, and each tile of the page's catalogue by its id.
 * A page's default and a person's saved layout are this one object.
 */
export interface TileLayoutDo extends DoEntity {
    columns: number;
    tiles: LayoutTilePart[];
}

/** A weapon, by the projectile fields that decide what a hit touches and how far a blast reaches. */
export interface AttackerPart {
    damage: number;
    damageType: string;
    shield: boolean;
    energy: boolean;
    hitpoint: boolean;
    blastDamage: number;
    blastRange: number;
    blastDropoff: boolean;
    blastDropoffTiers: number;
}

/** A weapon saved under a name, to recall it by. */
export interface AttackerPresetPart extends AttackerPart {
    id: string;
    name: string;
}

/** The weapon built in the preview's attacker panel, and the ones saved by name. */
export interface WeaponBenchDo extends DoEntity {
    attacker: AttackerPart;
    presets: AttackerPresetPart[];
}

export interface DirectionalLightPart {
    azimuth: number;
    elevation: number;
    colour: readonly [number, number, number];
    intensity: number;
}

export interface LightRigPart {
    sun: DirectionalLightPart;
    fill1: DirectionalLightPart;
    fill2: DirectionalLightPart;
    ambient: { colour: readonly [number, number, number]; intensity: number };
    specular: readonly [number, number, number];
    shadow: readonly [number, number, number];
}

export interface CameraPresetPart {
    id: string;
    name: string;
    distance: number;
    pitch: number;
    yaw: number;
    bone: string | null;
}

export interface CameraBindingPart {
    id: string;
    kind: "object" | "type" | "category";
    value: string;
    presetId: string;
}

/** The preview's room: what is drawn around the subject, the lights, the camera shots and the toggles. */
export interface PreviewRoomDo extends DoEntity {
    grid: boolean;
    floor: boolean;
    floorLevel: number;
    wireframe: boolean;
    heat: boolean;
    heatDebug: boolean;
    bloom: boolean;
    background: "flat" | "starfield" | "sky";
    drawDistance: number;
    lights: LightRigPart;
    cameraPresets: CameraPresetPart[];
    collapsedPanels: string[];
    cameraBindings: CameraBindingPart[];
    wind: { heading: number; speed: number };
    weatherIntensity: number;
    skeleton: boolean;
    boneLabels: string;
    fireArcs: boolean;
    effectShaders: boolean;
    particles: boolean;
    particleSpeed: number;
    cameraPreset: string;
}

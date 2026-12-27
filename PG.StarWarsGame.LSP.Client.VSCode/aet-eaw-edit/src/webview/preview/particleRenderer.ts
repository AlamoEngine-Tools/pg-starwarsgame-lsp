// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Draws what particleSim.ts simulates.
//
// Kept apart from the simulation so the arithmetic stays testable: nothing here decides where a
// particle goes, only how it is put on screen.

import * as THREE from "three";

import {
    type PreparedParticleSystem,
    emitterIndexOf,
    prepareParticleSystem,
} from "./particlePreparation";
import type {
    AlamoEmitter,
    AlamoParticleContent,
    AlamoVector3,
} from "../../protocol/modelPreview";
import { SORT_UNIT, type SortUnit } from "./drawOrder";
import {
    type EmissionCursor,
    type EmissionMesh,
    emissionMultiplier,
    emissionPoint,
    offsetAlongNormal,
} from "./meshEmission";
import {
    accelerationIn,
    appearanceOf,
    atlasColumns,
    cubePhase,
    expectedParticles,
    moveParticle,
    type Particle,
    type Random,
    seededRandom,
    SpawnClock,
    spawnParticle,
    stepParticle,
    systemExtent,
    tailMaxSpeed,
    weatherFade,
    wrapAxis,
} from "./particleSim";
import { type EmitterMaterials } from "./particleMaterials";
import type { TranslatedEffect } from "./fx/effect";
import type { FxMaterialState } from "./fx/renderState";
import { emitterEffectName } from "./particleEffects";
import { type Look, PLAIN_LOOK } from "./cloakFade";

/**
 * Ceiling on live particles per emitter.
 *
 * Measured in the game: an emitter's particle count - rate times lifetime, or the rate outright for
 * a weather field - is clamped to 5003 before its buffers are sized. The same ceiling here, so a
 * field authored for a whole battlefield draws as many drops as the game draws and no more. Oldest
 * are retired first on an ordinary emitter so the effect keeps running.
 */
const MAX_PARTICLES = 5003;

/**
 * The room to give a stream that has `has` and now needs `needed`.
 *
 * A stream is given room when its first particle is written, never before: what the emitter is
 * expected to hold by its own numbers, so that one running as authored is given room once, and
 * double what it had when it comes to hold more than that. Never past the ceiling - nothing holds
 * more particles than that.
 *
 * MEASURED on a mod's capital ship with every hardpoint destroyed at once: each emitter held room
 * for the ceiling in both of its streams, 1.2 MB with nothing alive, 1.4 GB for the unit - and
 * handing the new ones to the graphics card was 0.8 of the 1.4 seconds the first frame after the
 * press took.
 */
function roomFor(needed: number, has: number, expected: number): number {
    return Math.min(MAX_PARTICLES, Math.max(needed, has * 2, expected));
}

/** Reused so the per-frame ground lookup allocates nothing. */
const GROUND_SCRATCH = new THREE.Vector3();
const MOTION_SCRATCH = new THREE.Vector3();
const SPAWN_SCRATCH = new THREE.Vector3();
const SPACE_SCRATCH = new THREE.Matrix4();
const VIEW_SCRATCH = new THREE.Matrix4();
const IDENTITY = new THREE.Matrix4();
const CAMERA_SCRATCH = new THREE.Vector3();
const CAMERA_MATRIX_SCRATCH = new THREE.Matrix4();
const WEATHER_FORWARD_SCRATCH = new THREE.Vector3();
const BOUNDS_SCRATCH = new THREE.Vector3();
const MOMENT_FROM = {
    at: new THREE.Vector3(),
    turn: new THREE.Quaternion(),
    scale: new THREE.Vector3(),
};
const MOMENT_TO = {
    at: new THREE.Vector3(),
    turn: new THREE.Quaternion(),
    scale: new THREE.Vector3(),
};
const PULL_CENTRE = new THREE.Vector3();
const PULL_INTO = new THREE.Matrix4();
const PULL_AT = new THREE.Vector3();
const PULL = { x: 0, y: 0, z: 0 };

/** How many systems have been made, which is where a system's sort unit takes its number from. */
let sortUnits = 0;
/** Measured: the scene wind enters a weather field's step at ten times the half it enters everything else at. */
const WEATHER_WIND_FACTOR = 5;
/** Where a weather cube sits when nothing is looking. */
const ORIGIN: AlamoVector3 = { x: 0, y: 0, z: 0 };

/**
 * Longest step the simulation will take.
 *
 * A backgrounded tab resumes with a multi-second delta; integrating that in one go teleports every
 * particle somewhere absurd. Clamping makes the effect briefly slow instead, which nobody notices.
 */
const MAX_STEP_SECONDS = 0.1;

/**
 * The step the game pre-simulates an emitter with, measured: at an emitter's first tick it is run
 * forward in tenths of a second until its clock is past its skip time.
 */
const PRESIMULATE_STEP_SECONDS = 0.1;

/**
 * One particle's drawn colour and alpha.
 *
 * Its own colour, faded by the weather and by its model's whole look - see `cloakFade.ts`. The look's
 * tint multiplies the colour; its alpha, like the weather fade, multiplies the colour of an additive
 * emitter, which alpha does not scale, and the alpha of every other.
 */
export function particleColour(
    particle: { r: number; g: number; b: number; a: number },
    additive: boolean,
    weather: number,
    look: Look,
): [number, number, number, number] {
    const fade = weather * look.a;
    const colourFade = additive ? fade : 1;
    const alphaFade = additive ? 1 : fade;

    return [
        particle.r * look.r * colourFade,
        particle.g * look.g * colourFade,
        particle.b * look.b * colourFade,
        particle.a * alphaFade,
    ];
}

/**
 * The layer heat sprites draw on.
 *
 * A layer rather than a flag, because the ordinary pass has to skip them and the distortion pass
 * has to draw ONLY them - and a camera renders one layer mask, which is exactly that question. A
 * camera left at its default (layer 0) therefore never draws a heat sprite by accident, which is
 * what keeps every other code path here unchanged.
 */
export const HEAT_LAYER = 3;

/**
 * Where the emitter is this step, and how it got there.
 *
 * Particles are simulated in the MODEL's space rather than the bone's, because that is the only
 * space in which "did not follow" means anything: a sprite parented to a bone follows it whatever
 * the file says. Everything the simulation needs to know about the bone therefore arrives here.
 */
export interface EmitterFrame {
    /** Emitter space to simulation space, for placing a newborn particle. */
    matrix: THREE.Matrix4;
    /**
     * The same transform for a DIRECTION.
     *
     * Its own field because `Vector3.transformDirection` normalises, which would throw away every
     * particle's speed and leave a whole emitter drifting at one unit a second.
     */
    rotation: THREE.Matrix3;
    /** How far the emitter moved since the last step. */
    delta: THREE.Vector3;
    /**
     * The emitter's transform at the last step, where it has moved or turned since: what a new
     * particle's place is taken between. Absent on the emitter's first step and while it stands
     * still.
     */
    before?: THREE.Matrix4;
    /**
     * Where the emitter's movement since the last step takes a point that goes with it, turn
     * included. Absent on the emitter's first step and while it stands still.
     */
    carry?: THREE.Matrix4;
    /** That movement as a speed, for the particles that inherit it. */
    velocity: THREE.Vector3;
    /** Simulation space to VIEW space, for the streak maths, which is a screen-space question. */
    toView: THREE.Matrix3;
    /**
     * Where the camera stands, in simulation space, or null when nothing is looking. A frozen
     * batch is sorted by distance from it.
     */
    camera: THREE.Vector3 | null;
    /** Where the scene's ground plane falls in simulation space. */
    groundY: number;
    /**
     * The wind, in simulation space: the viewer's wind setting. An emitter that declares itself
     * affected by it accelerates by half of it every frame; a weather field drifts at five times it.
     */
    wind: AlamoVector3;
    /**
     * The system's energy. Measured in the game: 1.0 unless a weather phase, planet corruption,
     * transport dust or a surface effect sets it. An ordinary emitter spawns with it as its odds
     * and bears its particles at its share of their speed; a weather field draws its share of
     * its particles, the share clamped to 0..1.
     */
    energy: number;
}

/**
 * The plane a world-oriented quad lies in, as a basis for the streak maths.
 *
 * Alamo lays these in its world XY plane; the exporter turns its Z-up world into glTF's Y-up one,
 * so that plane is XZ here. The second row picks out Z as the quad's own vertical, matching the
 * `vec3(spun.x, 0.0, spun.y)` the vertex shader builds - if the two disagreed the tail would trail
 * off at right angles to the direction of travel.
 */
const GROUND_BASIS = new THREE.Matrix3().set(1, 0, 0, 0, 0, 1, 0, 0, 0);

/**
 * The share of the emitter's speed its particles are moved by, a frame at a time.
 *
 * The other way of following is `linkToSystem`, which keeps the particles in the emitter's own
 * space - see `EmitterFrame.carry`. Two independent settings, and the shipped data never uses
 * both: across 1019 emitters, 168 set the link and 316 a strength, with no overlap.
 */
export function followFactor(properties: AlamoEmitter["properties"]): number {
    return properties.parentLinkStrength;
}

/** What a streak's trailing corner does this frame. */
export interface TailGeometry {
    /** Multiplier on the trailing corner's distance from the centre. Never below 1. */
    stretch: number;
    /** Where to point it, in turns - the whole quad rotates by this. */
    turns: number;
}

/** One particle as the probe reports it: where it is drawn, how it moves, how old it is, its streak. */
export interface ProbedParticle {
    drawn: [number, number, number];
    velocity: [number, number, number];
    /** The direction it was born in, which `inwardSpeed` pushes it along at birth. */
    inward: [number, number, number];
    age: number;
    stretch: number;
}

/**
 * What one emitter is doing, as the UI tests read it: the questions the protocol asks of an effect - is
 * the field full, does it drift, is the batch frozen, drawn back to front - are about the simulation,
 * and reading them off pixels is guesswork. Read-only.
 */
export interface EmitterProbe {
    name: string;
    frozen: boolean;
    weather: boolean;
    /** The field's wind drift, simulation units per second; zero for every other kind. */
    drift: [number, number, number];
    live: number;
    drawn: number;
    /** Whether it draws through the engine's own effect rather than the preview's shader. */
    throughEffect: boolean;
    /** The declared spawn and speed volumes - their shape and, for a cube, the half-extent. */
    position: { shape: string; sideLength: number };
    speed: { shape: string; sideLength: number };
    inwardSpeed: number;
    /** At most {@link PROBE_PARTICLES}, in draw order. */
    particles: ProbedParticle[];
    /** Every live particle's position and age summed, in simulation space: equal on two frames of a frozen batch, whatever order it is drawn in. */
    positionSum: [number, number, number];
    ageSum: number;
    /** A frozen batch sorted by depth: the squared camera distances in draw order. Null when unsorted. */
    drawDepths: number[] | null;
}

const PROBE_PARTICLES = 400;

/**
 * The kite a tailed emitter draws instead of a square.
 *
 * 52 of the corpus's emitters set `hasTail`: sparks, tracer fire, the debris off an interdictor.
 * The engine keeps the quad and pulls ONE corner out behind the particle rather than building
 * different geometry (`EmitterInstance.cpp:625-640`), which is why the same four vertices can do
 * both jobs.
 *
 * `velocity` arrives in VIEW space and `speed` is its length in the space it was measured in - the
 * ratio between the two is what shortens the streak of a particle flying at the camera to nothing.
 * A tailed emitter also ignores its rotation track: the direction of travel decides the angle.
 */
export function tailGeometry(
    properties: AlamoEmitter["properties"],
    velocity: AlamoVector3,
    maxSpeed: number,
): TailGeometry | null {
    if (!properties.hasTail) {
        return null;
    }

    // Measured in the game: the length that counts is the velocity ACROSS the view, the part
    // that shows on screen.
    const planar = Math.hypot(velocity.x, velocity.y);
    if (planar <= 0) {
        return { stretch: 1, turns: 0 };
    }

    // Measured: the trailing corner reaches `tailSize * speed / ceiling + 1` half sizes, the
    // ceiling raised to the speed when the particle is faster than its emitter allows for.
    const ceiling = Math.max(maxSpeed, planar);

    return {
        stretch: (properties.tailSize * planar) / ceiling + 1,
        // The corner being pulled sits on the quad's 135 degree diagonal, so the extra eighth of a
        // turn lands it opposite the direction of travel.
        turns:
            (Math.atan2(velocity.y, velocity.x) + Math.PI / 4) / (Math.PI * 2),
    };
}

/** The four corners of a sprite, in the index order the quad's two triangles read them. */
const QUAD_CORNERS = [-1, -1, 1, -1, 1, 1, -1, 1];

/**
 * What every emitter's stream has alike, made once and shared by all of them.
 *
 * The quad a sprite is drawn on and the indices of its two triangles, for the preview's own
 * stream; and for the engine effect's, the indices of every quad up to the particle ceiling - a
 * stream draws as far into them as it has particles. MEASURED on a mod's capital ship with every
 * hardpoint destroyed at once: each emitter kept its own copy of these beside seven buffers of
 * its own, and the frame of the press made 43,920 buffers for 4,880 streams.
 *
 * Shared buffers are freed with the first geometry that goes while it still holds them, so a
 * stream lets go of them before it is freed - see `freeStream`.
 */
const SPRITE_QUAD = new THREE.BufferAttribute(
    new Float32Array(QUAD_CORNERS),
    2,
);
const SPRITE_QUAD_INDEX = new THREE.BufferAttribute(
    new Uint16Array([0, 1, 2, 0, 2, 3]),
    1,
);

let quadIndices: THREE.BufferAttribute | null = null;

/** The indices of every quad a stream of four-cornered particles can hold. Sixteen bits reach: the last corner is 20,011. */
function everyQuadIndex(): THREE.BufferAttribute {
    if (quadIndices === null) {
        const index = new Uint16Array(MAX_PARTICLES * 6);
        for (let i = 0; i < MAX_PARTICLES; i++) {
            const v = i * 4;
            index.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
        }
        quadIndices = new THREE.BufferAttribute(index, 1);
    }

    return quadIndices;
}

/** Frees a stream's own buffer, and leaves the ones it shares with every other stream. */
function freeStream(geometry: THREE.BufferGeometry): void {
    if (geometry.hasAttribute("corner")) {
        geometry.deleteAttribute("corner");
    }
    geometry.setIndex(null);
    geometry.dispose();
}

/**
 * The floats one instance takes in the preview's own stream, and where each attribute sits in
 * them: `[name, size, offset]`.
 */
const SPRITE_STRIDE = 11;
const SPRITE_LAYOUT: readonly (readonly [string, number, number])[] = [
    ["iOffset", 3, 0],
    ["iColor", 3, 3],
    ["iAlpha", 1, 6],
    ["iSize", 1, 7],
    ["iRotation", 1, 8],
    ["iFrame", 1, 9],
    ["iStretch", 1, 10],
];
const SPRITE_STRETCH = 10;

/** The floats one corner takes in the engine effect's stream: position, colour, uv. */
const CORNER_STRIDE = 9;

/**
 * Marks the first `values` of a stream's buffer for the graphics card, and nothing when there are
 * none.
 *
 * A buffer marked without a range is copied whole, room and all - and these were sized for
 * the particle ceiling then: measured on a mod's capital ship, 4,840 emitters with nothing alive
 * copied room for 5,003 particles each, every frame, and the preview drew at 9 frames a second.
 * They have room ahead of need still - see `roomFor`. The range is set afresh each time, because
 * an emitter that is stepped and not drawn never has its ranges taken off.
 *
 * ONE buffer a stream, so one copy a frame. Each attribute had a buffer of its own: six copies a
 * frame for an emitter of three particles, 16,167 a frame on that ship while it burnt.
 */
function markWritten(buffer: THREE.InterleavedBuffer, values: number): void {
    if (values <= 0) {
        return;
    }

    buffer.clearUpdateRanges();
    buffer.addUpdateRange(0, values);
    buffer.needsUpdate = true;
}

/**
 * The vertex stream of an emitter drawn through the engine's own effect: CPU-built quads with room for
 * the particles the emitter has - see `roomFor`. The effect itself is every placement's alike - see
 * `EmitterMaterials`.
 */
class EngineDraw {
    geometry: THREE.BufferGeometry;
    /** Every corner's position, colour and uv, {@link CORNER_STRIDE} floats a corner. */
    corners = new Float32Array(0);
    private buffer = new THREE.InterleavedBuffer(this.corners, CORNER_STRIDE);
    /** How many particles the stream has room for. */
    private capacity = 0;

    constructor() {
        // No room until a particle is written - see `reserve`.
        this.geometry = this.stream();
    }

    /**
     * Gives the stream room for `count` particles, and says whether that took a new geometry -
     * which the caller's mesh then has to be handed.
     *
     * A new GEOMETRY rather than new attributes on the old one: the graphics card's buffers are
     * freed with the geometry they were made for, so an attribute swapped out from under it would
     * leave its buffer behind. Nothing is carried over - every write fills the stream from its
     * first particle.
     */
    reserve(count: number, expected: number): boolean {
        if (count <= this.capacity) {
            return false;
        }

        this.capacity = roomFor(count, this.capacity, expected);
        this.corners = new Float32Array(this.capacity * 4 * CORNER_STRIDE);

        freeStream(this.geometry);
        this.geometry = this.stream();
        return true;
    }

    /** A geometry over the corners as they stand, with nothing drawn yet. */
    private stream(): THREE.BufferGeometry {
        const geometry = new THREE.BufferGeometry();
        this.buffer = new THREE.InterleavedBuffer(this.corners, CORNER_STRIDE);

        // Position, colour, uv: the engine's own particle vertex, in one buffer.
        geometry.setAttribute(
            "position",
            new THREE.InterleavedBufferAttribute(this.buffer, 3, 0),
        );
        geometry.setAttribute(
            "color",
            new THREE.InterleavedBufferAttribute(this.buffer, 4, 3),
        );
        geometry.setAttribute(
            "uv",
            new THREE.InterleavedBufferAttribute(this.buffer, 2, 7),
        );
        // The bump effects declare a normal input their vertex shader never reads. It is pointed
        // at the positions so the attribute is not missing and costs no buffer of its own.
        geometry.setAttribute(
            "normal",
            new THREE.InterleavedBufferAttribute(this.buffer, 3, 0),
        );

        geometry.setIndex(everyQuadIndex());
        geometry.setDrawRange(0, 0);

        return geometry;
    }

    /** Marks the first `count` quads written and ready to draw. */
    written(count: number): void {
        this.geometry.setDrawRange(0, count * 6);
        markWritten(this.buffer, count * 4 * CORNER_STRIDE);
    }

    dispose(): void {
        freeStream(this.geometry);
    }
}

/** An emitter that neither moves nor is moved, for a system standing on its own. */
function stillFrame(): EmitterFrame {
    return {
        matrix: new THREE.Matrix4(),
        rotation: new THREE.Matrix3(),
        toView: new THREE.Matrix3(),
        camera: null,
        delta: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        groundY: 0,
        wind: { x: 0, y: 0, z: 0 },
        energy: 1,
    };
}

/** One emitter's live particles and the geometry drawing them. */
class EmitterRenderer {
    readonly mesh: THREE.Mesh;
    /** The owning model's whole look - see `cloakFade.ts`. Set by the system every step. */
    modelLook: Look = PLAIN_LOOK;
    /** The emitter's transform at one moment inside a step - see {@link transformAt}. */
    private readonly momentMatrix = new THREE.Matrix4();
    private readonly momentRotation = new THREE.Matrix3();
    /** The share of the step {@link momentMatrix} stands for, so one moment is worked out once. */
    private momentShare = Number.NaN;
    /**
     * Whether another emitter trails this one's particles. Set by the system; an emitter that is
     * trailed keeps where each of its particles went in the step - see {@link trailAlong}.
     */
    trailed = false;
    /** Where each particle that was moved this step stood before, three numbers a particle. */
    private readonly movedFrom: number[] = [];
    /** The particles that were moved this step, in the order of {@link movedFrom}. */
    private readonly moved: Particle[] = [];
    /**
     * The brightness the emitter is drawn at: 1 unless something sets it. Measured in the game: an
     * emitter carries one, and each particle's red, green, blue AND alpha are multiplied by it as
     * the particle is drawn, whatever the blend mode - a ship's engine effects by its speed.
     */
    brightness = 1;

    private readonly particles: Particle[] = [];
    private readonly clock: SpawnClock;
    private geometry: THREE.InstancedBufferGeometry;

    /** Whether the emitter is switched on - by the reader, by the rules. Not whether it draws anything. */
    private on = true;
    /** Whether the stream last written holds a particle. */
    private filled = false;

    /**
     * The stream for the engine's own effect, once that is translated and switched on: CPU-built
     * quads, as the game draws them. Null draws the preview's stream above.
     */
    private engine: EngineDraw | null = null;

    /** How many particles the emitter is expected to hold at once, by its own numbers. */
    private readonly expected: number;
    /** How many particles the preview's own stream has room for - see {@link reserve}. */
    private capacity = 0;

    /** Everything each particle is drawn with, {@link SPRITE_STRIDE} floats a particle. */
    private instances = new Float32Array(0);
    private instanceBuffer = new THREE.InstancedInterleavedBuffer(
        this.instances,
        SPRITE_STRIDE,
    );

    /** Reused per particle by the kite maths, so a thousand sparks allocate nothing. */
    private readonly viewVelocity = new THREE.Vector3();

    /** Seconds this emitter has run, the clock its freeze time is measured on. */
    private age = 0;

    /**
     * Set once the freeze time has passed. From then on the particles are a baked batch: nothing
     * steps, spawns, ages or dies, and a parent drives no more trails off them.
     */
    private frozen = false;
    /**
     * Set by a material switch: the buffer now drawn is empty or stale and the next tick writes
     * it, even for a frozen bake that would otherwise never be written again.
     */
    private rewrite = false;
    /**
     * The view basis the effect buffer's corners were last built against, or null before any
     * were.
     *
     * Measured in the game: the corner table is rotated into camera space once per camera change,
     * and a frozen particle's corners are built from it at every draw. The bake is the particle
     * STATE, never the vertex stream - a frozen sprite faces the camera wherever it moves. The
     * effect buffer holds world positions with the basis already applied, so it is written again
     * whenever the basis moves, at the engine's own cadence: once per camera change, nothing while
     * the camera rests. The preview's own buffer needs none of this: it billboards in the shader.
     */
    private bakedBasis: THREE.Matrix3 | null = null;

    /** The frozen batch's draw order and the depths it was sorted on, reused every frame. */
    private readonly drawIndex: number[] = [];
    private depths = new Float32Array(0);

    /** The last frame, its draw order and its drawn count, kept for {@link probe}. */
    private lastFrame: EmitterFrame | null = null;
    private lastOrder: number[] | null = null;
    private lastDrawn = 0;

    /** Where `EveryVertex` has got to. Kept across ticks, because that walk is ordered. */
    private readonly cursor: EmissionCursor = { subMesh: 0, vertex: 0 };

    /**
     * Half the declared cube edge for a weather emitter, zero for every other kind.
     *
     * Measured in the game: a weather field lives in a periodic space around the emitter's origin
     * with the cube edge as its period, every particle born at once and none ever dying; what is
     * drawn is the copy inside the cube around the point the camera offset in front of the camera.
     */
    private readonly weatherHalf: number;

    /** Whether the field has had its one and only burst. */
    private weatherBorn = false;

    /** The cube's centre and its phase within the period cell, computed once per write. */
    private readonly weatherCentre = { x: 0, y: 0, z: 0 };
    private weatherPhase = { x: 0, y: 0, z: 0 };

    /** The rendered copy of the particle being written, reused so a field allocates nothing. */
    private readonly weatherDrawn = { x: 0, y: 0, z: 0 };

    /**
     * The wind drift a field's particles carry this frame, zero for every other kind.
     *
     * Measured: a streak is pulled along the particle's EFFECTIVE velocity - the stored velocity
     * plus this drift - so the tilt of a field's streaks is where the wind shows.
     */
    private readonly weatherDrift = { x: 0, y: 0, z: 0 };

    /** The speed this emitter's streaks are measured against, fixed by its file. */
    private readonly tailCeiling: number;

    constructor(
        private readonly emitter: AlamoEmitter,
        private readonly random: Random,
        /** What the emitter is drawn with, shared with every other placement of its system. */
        private readonly materials: EmitterMaterials,
        /** The geometry this emitter is born from, when it emits from a mesh rather than a shape. */
        private readonly emissionMesh: EmissionMesh | null = null,
        /** The owning object's uniform render scale. See {@link ParticleSystemInstance}. */
        private readonly scaleFactor = 1,
    ) {
        this.clock = new SpawnClock(emitter);
        // The file carries the full edge; the game halves it on the emitter's reset.
        this.weatherHalf = emitter.properties.isWeatherParticle
            ? Math.max(0, emitter.properties.weatherCubeSize) * 0.5
            : 0;
        this.tailCeiling = tailMaxSpeed(emitter);
        this.expected = expectedParticles(
            emitter,
            emissionMultiplier(emitter.properties.emitFromMesh, emissionMesh),
        );

        // No room until a particle is written - see `reserve`.
        this.geometry = this.sprites();

        this.mesh = new THREE.Mesh(this.geometry, this.materials.worn(false));
        // Nothing to draw until a particle is written - see `filledWith`.
        this.mesh.visible = false;

        if (emitter.properties.isHeatParticle) {
            // Off the ordinary pass entirely and onto the distortion one. `set` rather than
            // `enable`: a sprite drawn in both passes would add its normal map to the picture as
            // well as bending it, which is the flat violet sheet this replaced.
            this.mesh.layers.set(HEAT_LAYER);
        }

        // The quads are built in the vertex shader, so the geometry's own bounds describe a unit
        // square at the origin and would cull the whole cloud the moment the camera looked away.
        this.mesh.frustumCulled = false;
        this.mesh.name = emitter.name;
    }

    /** Whether the emitter is switched on. */
    get visible(): boolean {
        return this.on;
    }

    set visible(on: boolean) {
        this.on = on;
        this.mesh.visible = this.on && this.filled;
    }

    /**
     * Grows `box` by where this emitter's particles are drawn, in the space they are simulated in.
     * Nothing for an emitter that is switched off or holds none: measured in the game, the box a
     * system is sorted by is the one round the particles of its emitters that have any to draw.
     */
    expandBounds(box: THREE.Box3): void {
        if (!this.on) {
            return;
        }

        const weather = this.weatherHalf > 0;
        const count = Math.min(this.lastDrawn, this.particles.length);
        for (let i = 0; i < count; i++) {
            if (weather) {
                this.weatherDrawOf(this.particles[i]);
            }
            const at = weather ? this.weatherDrawn : this.particles[i].position;
            box.expandByPoint(
                BOUNDS_SCRATCH.set(at.x, at.y, at.z).multiplyScalar(
                    this.scaleFactor,
                ),
            );
        }
    }

    /**
     * Says how many particles the stream now holds.
     *
     * A stream of none is not drawn at all: left in, it went through the renderer every frame to
     * draw nothing - 2,153 of the 4,786 emitters of a mod's capital ship two seconds after every
     * hardpoint was destroyed. On the mesh and never on the material, which other placements wear.
     */
    private filledWith(count: number): void {
        this.filled = count > 0;
        this.mesh.visible = this.on && this.filled;
    }

    /** Puts the mesh on the stream and the material that go with it: the engine's, or the preview's. */
    private wear(): void {
        this.mesh.geometry = this.engine?.geometry ?? this.geometry;
        this.mesh.material = this.materials.worn(this.frozen);
    }

    /** The preview's own stream over the instances as they stand, with nothing drawn yet. */
    private sprites(): THREE.InstancedBufferGeometry {
        const geometry = new THREE.InstancedBufferGeometry();
        this.instanceBuffer = new THREE.InstancedInterleavedBuffer(
            this.instances,
            SPRITE_STRIDE,
        );

        // The quad and its index are every emitter's alike - see `SPRITE_QUAD`.
        geometry.setAttribute("corner", SPRITE_QUAD);
        geometry.setIndex(SPRITE_QUAD_INDEX);

        for (const [name, size, offset] of SPRITE_LAYOUT) {
            geometry.setAttribute(
                name,
                new THREE.InterleavedBufferAttribute(
                    this.instanceBuffer,
                    size,
                    offset,
                ),
            );
        }
        geometry.instanceCount = 0;

        return geometry;
    }

    /**
     * Gives the preview's own stream room for `count` particles - see `roomFor`.
     *
     * A new GEOMETRY rather than new attributes on the old one, for two reasons. The graphics
     * card's buffers are freed with the geometry they were made for, so an attribute swapped out
     * from under it would leave its buffer behind. And the renderer reads how many instances a
     * geometry can draw off its attributes ONCE, the first time it draws it: one grown in place
     * would go on drawing no more than it first had room for. Nothing is carried over - every
     * write fills the stream from its first particle.
     */
    private reserve(count: number): void {
        if (count <= this.capacity) {
            return;
        }

        this.capacity = roomFor(count, this.capacity, this.expected);
        this.instances = new Float32Array(this.capacity * SPRITE_STRIDE);
        // One, and only a streak writes over it: a sprite that is not one is drawn unstretched.
        for (let i = 0; i < this.capacity; i++) {
            this.instances[i * SPRITE_STRIDE + SPRITE_STRETCH] = 1;
        }

        const spent = this.geometry;
        this.geometry = this.sprites();
        if (this.mesh.geometry === spent) {
            this.mesh.geometry = this.geometry;
        }
        freeStream(spent);
    }

    /** The emitter this renderer draws, for callers that need its numbers rather than its pixels. */
    get description(): AlamoEmitter {
        return this.emitter;
    }

    /** The texture this emitter is waiting for, so the caller knows what to fetch. */
    get textureName(): string {
        return this.emitter.colorTexture;
    }

    /** True once the emitter has finished and its last particle has died. */
    get exhausted(): boolean {
        return this.clock.finished && this.particles.length === 0;
    }

    /** The live particles, for the tests and diagnostics that need to read the simulation. */
    get live(): readonly Particle[] {
        return this.particles;
    }

    /** True once the emitter's freeze time has passed and its particles are baked. */
    get isFrozen(): boolean {
        return this.frozen;
    }

    /** What this emitter did on its last frame, for the UI tests - see {@link EmitterProbe}. */
    probe(): EmitterProbe {
        const frame = this.lastFrame;
        const order = this.lastOrder;
        const count = Math.min(this.lastDrawn, PROBE_PARTICLES);
        const particles: ProbedParticle[] = [];
        for (let i = 0; i < count; i++) {
            const particle = this.particles[order === null ? i : order[i]];
            if (particle === undefined) {
                break;
            }
            if (this.weatherHalf > 0) {
                this.weatherDrawOf(particle);
            }
            const at =
                this.weatherHalf > 0 ? this.weatherDrawn : particle.position;
            const drift = this.weatherDrift;
            particles.push({
                drawn: [
                    at.x * this.scaleFactor,
                    at.y * this.scaleFactor,
                    at.z * this.scaleFactor,
                ],
                velocity: [
                    particle.velocity.x + drift.x,
                    particle.velocity.y + drift.y,
                    particle.velocity.z + drift.z,
                ],
                inward: [
                    particle.inward.x,
                    particle.inward.y,
                    particle.inward.z,
                ],
                age: particle.age,
                stretch:
                    frame === null ? 1 : this.kiteFor(particle, frame).stretch,
            });
        }
        return {
            name: this.mesh.name,
            frozen: this.frozen,
            weather: this.weatherHalf > 0,
            drift: [
                this.weatherDrift.x,
                this.weatherDrift.y,
                this.weatherDrift.z,
            ],
            live: this.particles.length,
            drawn: this.lastDrawn,
            throughEffect: this.engine !== null,
            position: {
                shape: this.emitter.position.shape,
                sideLength: this.emitter.position.sideLength,
            },
            speed: {
                shape: this.emitter.speed.shape,
                sideLength: this.emitter.speed.sideLength,
            },
            inwardSpeed: this.emitter.properties.inwardSpeed,
            particles,
            positionSum: this.particles.reduce<[number, number, number]>(
                (sum, p) => [
                    sum[0] + p.position.x,
                    sum[1] + p.position.y,
                    sum[2] + p.position.z,
                ],
                [0, 0, 0],
            ),
            ageSum: this.particles.reduce((sum, p) => sum + p.age, 0),
            drawDepths:
                order === null ? null : order.map((i) => this.depths[i]),
        };
    }

    /** Where each particle that was moved this step stood before it - see {@link trailAlong}. */
    get wentFrom(): readonly number[] {
        return this.movedFrom;
    }

    /** The particles that were moved this step, in the order of {@link wentFrom}. */
    get went(): readonly Particle[] {
        return this.moved;
    }

    /**
     * Supplies the texture once it arrives.
     *
     * Textures are fetched after the system, because the system is what names them. Until then the
     * emitter draws untextured rather than not at all - an untextured puff still shows the motion,
     * which is most of what the preview is for.
     */
    setTexture(texture: THREE.Texture): void {
        this.materials.setTexture(texture);
    }

    /** The normal map a bump emitter names, or an empty string. */
    get normalTextureName(): string {
        return this.emitter.normalTexture ?? "";
    }

    /** Supplies the normal map once it arrives; only the engine's bump effects read it. */
    setNormalTexture(texture: THREE.Texture): void {
        this.materials.setNormalTexture(texture);
    }

    /**
     * The engine effect this emitter is drawn with, to be fetched like any mesh effect - or null
     * for a heat sprite, which the distortion pass draws with the preview's own program.
     */
    get effectName(): string | null {
        return emitterEffectName(this.emitter);
    }

    /** Whether this emitter is drawn through an engine effect right now. */
    get drawnThroughEffect(): boolean {
        return this.engine !== null;
    }

    /**
     * Draws through the engine's own effect, or goes back to the preview's shader with null.
     *
     * Measured in the game: the particle renderer binds the effect its render mode names and
     * submits CPU-built quads - position, a packed colour, uv - which the effect's vertex shader
     * only projects. Two kinds keep the preview's shader: a heat sprite (its own pass) and a
     * tailed emitter (the streak is built in the preview's vertex shader). A depth sprite's effect
     * reads the emitter's own depth map through its second sampler and writes the offset depth.
     */
    applyEffect(
        effect: TranslatedEffect | null,
        state: FxMaterialState | null,
    ): void {
        const properties = this.emitter.properties;
        const eligible = !properties.isHeatParticle && !properties.hasTail;

        // Whichever buffer the switch lands on is empty or stale, and a frozen bake is not written
        // again on its own: the next tick writes it, sorted or not.
        this.rewrite = true;

        const drawn = effect !== null && state !== null && eligible;
        this.materials.applyEffect(drawn ? effect : null, drawn ? state : null);
        this.engine?.dispose();
        this.engine = drawn ? new EngineDraw() : null;
        // An effect's stream starts empty; the preview's own holds what it was last written.
        this.filledWith(this.engine === null ? this.geometry.instanceCount : 0);
        this.wear();
    }

    /**
     * Whether the effect buffer's corners face a camera that is no longer there.
     *
     * Asked of the effect buffer only - the preview's own billboards in the shader - and never of
     * a world-oriented emitter, whose corners lie in the ground plane whatever the camera does.
     * Compared exactly: a resting camera gives the same basis to the bit, so nothing is written
     * while it rests.
     */
    private basisMoved(frame: EmitterFrame): boolean {
        if (this.engine === null || this.emitter.properties.worldOriented) {
            return false;
        }

        const baked = this.bakedBasis;
        if (baked === null) {
            return true;
        }

        const a = baked.elements;
        const b = frame.toView.elements;
        for (let i = 0; i < 9; i++) {
            if (a[i] !== b[i]) {
                return true;
            }
        }

        return false;
    }

    /**
     * The engine's vertex stream: four corners per particle, built the way the engine builds them.
     *
     * Measured: corner = position + the camera-rotated corner offset times the size, the colour
     * packed to bytes from the tracked colour and alpha - and for the bump effect the RGB replaced
     * by the sprite's rotation tangent in VIEW space, encoded `0.5 + 0.5 * t`, the alpha kept. The
     * uv is the frame's cell of the sheet. The effect's vertex shader projects and nothing more.
     */
    private writeQuads(
        engine: EngineDraw,
        frame: EmitterFrame,
        order: number[] | null,
    ): void {
        const properties = this.emitter.properties;
        const bump =
            properties.blendMode === "Bump" ||
            properties.blendMode === "DecalBump";
        const columns = atlasColumns(properties.textureSize);
        const cell = 1 / columns;
        const scale = this.scaleFactor;
        const weather = this.weatherHalf > 0;
        const fadeOnColour = properties.blendMode === "Additive";
        const basis = properties.worldOriented ? GROUND_BASIS : frame.toView;
        // Copied, not kept: the frame is one object the system rewrites every tick.
        this.bakedBasis = (this.bakedBasis ?? new THREE.Matrix3()).copy(basis);
        // Simulation space to view space is a rotation, so the view axes in simulation space are
        // its rows - which is what the engine's camera-rotated corner table holds.
        const e = basis.elements;
        const rightX = e[0];
        const rightY = e[3];
        const rightZ = e[6];
        const upX = e[1];
        const upY = e[4];
        const upZ = e[7];

        const count = this.drawnCount(frame);
        if (engine.reserve(count, this.expected)) {
            this.mesh.geometry = engine.geometry;
        }
        const { corners } = engine;

        for (let i = 0; i < count; i++) {
            const particle = this.particles[order === null ? i : order[i]];
            const look = appearanceOf(particle, this.emitter);
            const size = look.size * scale;
            const angle = look.rotation * 6.2831853;
            const c = Math.cos(angle);
            const s = Math.sin(angle);
            // A weather particle is drawn as its copy in the cube around the camera, faded by the
            // game's distance on the colour of an additive emitter and the alpha otherwise.
            const fade = weather ? this.weatherDrawOf(particle) : 1;
            const drawn = weather ? this.weatherDrawn : particle.position;
            const px = drawn.x * scale;
            const py = drawn.y * scale;
            const pz = drawn.z * scale;
            const index = look.frame % (columns * columns);
            const originU = (index % columns) * cell;
            const originV = Math.floor(index / columns) * cell;
            const [lr, lg, lb, a] = particleColour(
                look,
                fadeOnColour,
                fade,
                this.modelLook,
            );
            // The brightness last: it scales the colour as it is drawn, alpha included.
            const r = (bump ? 0.5 + 0.5 * c : lr) * this.brightness;
            const g = (bump ? 0.5 + 0.5 * s : lg) * this.brightness;
            const b = (bump ? 0.5 : lb) * this.brightness;
            const drawnAlpha = a * this.brightness;

            for (let corner = 0; corner < 4; corner++) {
                const cx = QUAD_CORNERS[corner * 2];
                const cy = QUAD_CORNERS[corner * 2 + 1];
                const spunX = cx * c - cy * s;
                const spunY = cx * s + cy * c;
                // Position, colour, uv - see `CORNER_STRIDE`.
                const at = (i * 4 + corner) * CORNER_STRIDE;
                corners[at] = px + (rightX * spunX + upX * spunY) * size;
                corners[at + 1] = py + (rightY * spunX + upY * spunY) * size;
                corners[at + 2] = pz + (rightZ * spunX + upZ * spunY) * size;
                corners[at + 3] = r;
                corners[at + 4] = g;
                corners[at + 5] = b;
                corners[at + 6] = drawnAlpha;
                corners[at + 7] = originU + (cx * 0.5 + 0.5) * cell;
                corners[at + 8] = originV + (cy * 0.5 + 0.5) * cell;
            }
        }

        engine.written(count);
        this.filledWith(count);
    }

    /**
     * How many of this emitter's particles are drawn.
     *
     * Measured in the game: a weather field draws the energy's share of its particles, rounded,
     * the share clamped to 0..1; every other emitter draws what it has.
     */
    private drawnCount(frame: EmitterFrame): number {
        if (this.weatherHalf <= 0) {
            return this.particles.length;
        }

        const share = Math.min(1, Math.max(0, frame.energy));
        return Math.round(this.particles.length * share);
    }

    /** Shows the marker instead, because this emitter's texture does not resolve. */
    setMissingTexture(texture: THREE.Texture): void {
        this.materials.setMissingTexture(texture);
    }

    /**
     * Advances the emitter a step, and reports where its particles died.
     *
     * `dependent` marks an emitter that another one spawns - a trail or a death child. Those must
     * not emit by themselves: the engine only ever has them emit from a parent's particle, and
     * letting one emit on its own put an explosion's smoke trail at the blast's centre as a puff.
     */
    update(
        dt: number,
        frame: EmitterFrame = stillFrame(),
        dependent = false,
    ): AlamoVector3[] {
        // A weather field runs the game's other update: one burst, no deaths, a wrap each step.
        if (this.weatherHalf > 0) {
            return this.advanceWeather(dt, frame);
        }

        // Measured in the game: on the first tick that would carry the emitter past its freeze
        // time it bakes the particles it has - as they stand BEFORE that step - and never steps,
        // spawns, ages or fades again. A tick landing exactly on the freeze time still steps.
        // Every asteroid field, the junk fields and the galaxy's dust freeze this way; it is what
        // makes them a scene rather than a shower.
        const freezeTime = this.emitter.properties.freezeTime;
        if (this.frozen || (freezeTime > 0 && this.age + dt > freezeTime)) {
            // The frame it freezes on is written anew: its last live frame may have been drawn back
            // to front, which a frozen batch of the bump mode is not.
            const freezing = !this.frozen;
            this.frozen = true;
            // A frozen batch is always tested against the depth buffer - see `EmitterMaterials`.
            this.wear();
            // The bake is drawn as it was written. It is written again when the camera it faces
            // has moved, when it is depth-sorted and so follows the camera every frame - or once,
            // into a buffer that a material switch has just left empty. Measured on the asteroid
            // field: its effect arrives after the freeze, and a bump field is never sorted, so the
            // fresh effect buffer held nothing and the field vanished.
            if (
                freezing ||
                this.rewrite ||
                this.basisMoved(frame) ||
                (frame.camera !== null && this.sortsByDepth())
            ) {
                this.writeBuffers(frame);
                this.rewrite = false;
            }
            return [];
        }

        // Measured: at its first tick an emitter with a skip time is run forward, in tenths of a
        // second, until its clock is past that time - then the tick's own step follows. Every
        // freezing field sets skip equal to freeze, so the game shows an asteroid field populated
        // from its first frame and frozen on its second: a scene, never a shower filling up.
        // Deaths during the pre-simulation go unreported; nothing is watching yet.
        if (this.age === 0) {
            const skip = this.emitter.properties.skipTime;
            while (skip > 0 && this.age <= skip) {
                this.advance(PRESIMULATE_STEP_SECONDS, frame, dependent, false);
            }
        }

        return this.advance(dt, frame, dependent, true);
    }

    /** One step of the live simulation: age, move, kill, spawn, and write the buffers if asked. */
    private advance(
        dt: number,
        frame: EmitterFrame,
        dependent: boolean,
        write: boolean,
    ): AlamoVector3[] {
        this.age += dt;

        const linked = this.emitter.properties.linkToSystem;
        const follow = followFactor(this.emitter.properties);
        // Measured in the game: a linked emitter keeps its particles in its own space, so they go
        // wherever it goes and turn as it turns.
        const carry = linked ? frame.carry : undefined;
        const acceleration = this.accelerationIn(frame);
        const deaths: AlamoVector3[] = [];
        this.pullFrom(frame.matrix, frame);
        this.movedFrom.length = 0;
        this.moved.length = 0;
        this.momentShare = Number.NaN;

        for (let i = this.particles.length - 1; i >= 0; i--) {
            const particle = this.particles[i];

            if (carry !== undefined) {
                SPAWN_SCRATCH.set(
                    particle.position.x,
                    particle.position.y,
                    particle.position.z,
                ).applyMatrix4(carry);
                particle.position.x = SPAWN_SCRATCH.x;
                particle.position.y = SPAWN_SCRATCH.y;
                particle.position.z = SPAWN_SCRATCH.z;
            }

            const fromX = particle.position.x;
            const fromY = particle.position.y;
            const fromZ = particle.position.z;

            if (
                !stepParticle(
                    particle,
                    this.emitter,
                    dt,
                    frame.groundY,
                    acceleration,
                    frame.wind,
                    this.pullOn(particle),
                )
            ) {
                deaths.push(particle.position);

                // Swap-remove: draw order does not matter here, and splice on a few thousand
                // particles every frame does.
                this.particles[i] = this.particles[this.particles.length - 1];
                this.particles.pop();
                continue;
            }

            // Measured in the game: moved by the link strength's share of the emitter's speed,
            // every frame, on top of its own.
            if (follow !== 0) {
                particle.position.x += frame.delta.x * follow;
                particle.position.y += frame.delta.y * follow;
                particle.position.z += frame.delta.z * follow;
            }

            if (this.trailed) {
                this.movedFrom.push(fromX, fromY, fromZ);
                this.moved.push(particle);
            }
        }

        // `EveryVertex` asks for its whole count PER VERTEX, which is what turns one system into
        // an emitter at every point of a mesh - `pe_nebulonengines` is 2 a second across every
        // vertex of the Nebulon-B's engine block, not 2 a second at its origin.
        const mode = this.emitter.properties.emitFromMesh;

        // An emitter nobody is drawing does not spawn, and its clock is held with it - the same
        // rule the system as a whole follows, one level down. Unticking one emitter in the dock
        // otherwise let it fill its buffer unseen and hand the reader a burst that was over.
        // Measured: an emitter born at every vertex of a mesh takes the energy's share of the
        // count, rounded; every other emitter rolls the energy per attempt, below.
        const energy = frame.energy;
        const everyVertex =
            mode === "EveryVertex" && this.emissionMesh !== null;
        // The clock says how long before the end of this step each attempt's moment fell.
        const lags = this.clock.lags;
        const made = dependent || !this.on ? 0 : this.clock.advance(dt);
        const attempts = made * emissionMultiplier(mode, this.emissionMesh);
        const wanted = everyVertex ? Math.round(attempts * energy) : attempts;
        const moments = attempts === 0 ? 0 : lags.length;
        // Measured in the game: a new particle takes the emitter where it was at its moment,
        // between the last frame and this one - except the emitter's very first emission, which
        // takes it where this frame has it.
        const between =
            frame.before !== undefined && !this.clock.first && dt > 0;

        for (let i = 0; i < wanted; i++) {
            const particle = this.fresh(energy, !everyVertex);
            if (particle === null) {
                continue;
            }

            // Born ON the mesh rather than inside the emitter's shape volume. The shape still
            // decides the VELOCITY; only the position moves.
            let onMesh = false;
            if (mode !== "Disabled" && this.emissionMesh !== null) {
                const point = emissionPoint(
                    mode,
                    this.emissionMesh,
                    this.cursor,
                    this.random,
                );

                if (point !== null) {
                    particle.position = offsetAlongNormal(
                        point,
                        this.emitter.properties.emitFromMeshOffset,
                    );
                    onMesh = true;
                }
            }

            const moment =
                moments === 0
                    ? -1
                    : Math.min(moments - 1, Math.floor((i * moments) / wanted));
            const lag = moment < 0 ? 0 : lags[moment];
            const atMoment = between && lag > 0;

            if (atMoment) {
                this.momentAt(frame, 1 - lag / dt);
            }

            // The way it is thrown is the moment's, whatever the emitter. Its place is not: a
            // linked emitter's particle lives in the emitter's own space and a point on a mesh is
            // taken where the frame has the mesh, so both stand where the frame has the emitter.
            this.settle(
                particle,
                frame,
                dt,
                lag,
                atMoment,
                atMoment && !linked && !onMesh
                    ? this.momentMatrix
                    : frame.matrix,
                acceleration,
            );
        }

        if (write) {
            this.writeBuffers(frame);
        }

        return deaths;
    }

    /**
     * A particle fresh from the file's shapes, in the emitter's own coordinates, or null where the
     * energy's roll leaves it out.
     */
    private fresh(energy: number, rolled: boolean): Particle | null {
        // Measured: each spawn attempt fires only with the energy as its odds. The roll is
        // skipped at full energy, where it can never fail.
        if (rolled && energy < 1 && this.random() >= energy) {
            return null;
        }

        if (this.particles.length >= MAX_PARTICLES) {
            this.particles.shift();
        }

        const particle = spawnParticle(this.emitter, this.random);
        // Measured: born at the energy's share of the speed the file throws it at. What the
        // inward speed adds is no part of that, so it is kept whole.
        const kept = -this.emitter.properties.inwardSpeed * (1 - energy);
        particle.velocity.x =
            particle.velocity.x * energy + particle.inward.x * kept;
        particle.velocity.y =
            particle.velocity.y * energy + particle.inward.y * kept;
        particle.velocity.z =
            particle.velocity.z * energy + particle.inward.z * kept;

        return particle;
    }

    /**
     * Puts a fresh particle into the simulation: placed, thrown, moved on by the time since its
     * moment and added to the live ones.
     *
     * `through` is the transform its place goes through, or null for a place that is in the
     * simulation's space already - a child's, which its parent's particle hands it.
     */
    private settle(
        particle: Particle,
        frame: EmitterFrame,
        dt: number,
        lag: number,
        atMoment: boolean,
        through: THREE.Matrix4 | null,
        acceleration: AlamoVector3,
    ): void {
        this.place(
            particle,
            through,
            atMoment ? this.momentRotation : frame.rotation,
        );

        // Measured in the game: a new particle is moved on by how long ago its moment was, so
        // where it is does not depend on the frame it was emitted in. It is not asked whether its
        // life is over: that comes with the next step, so one that lives shorter than a frame is
        // there for the frame it was emitted in, and ends where it has got to.
        if (lag > 0) {
            particle.age += lag;
            this.pullFrom(atMoment ? this.momentMatrix : frame.matrix, frame);
            moveParticle(
                particle,
                this.emitter,
                lag,
                frame.groundY,
                acceleration,
                frame.wind,
                this.pullOn(particle),
            );

            // And by the link strength's share of the emitter's speed for that long.
            const follow = followFactor(this.emitter.properties);
            if (follow !== 0 && dt > 0) {
                const share = (follow * lag) / dt;
                particle.position.x += frame.delta.x * share;
                particle.position.y += frame.delta.y * share;
                particle.position.z += frame.delta.z * share;
            }
        }

        this.particles.push(particle);
    }

    /**
     * A trail child's step: this step's moments of its clock, once for every particle of its
     * parent that was moved in it.
     *
     * Measured in the game: the child has ONE clock. Each parent particle is handed that clock's
     * moments of the frame as it is moved, and a new particle is born where the parent particle
     * was at its moment, along the way it went in the frame - so a spark drags a line of smoke and
     * not a bead a frame. The child's time runs whether or not there is anything to trail; its
     * moments wait, and are made up for as any emitter's are. A burst emitter trails nothing.
     * What the child's own shape adds to the place is not put through the emitter's transform.
     */
    trailAlong(
        from: readonly number[],
        to: readonly Particle[],
        dt: number,
        frame: EmitterFrame,
    ): void {
        // Frozen: a baked batch takes nothing more in.
        if (this.frozen) {
            return;
        }

        // Hidden means not running here too: a trail is spawned by its parent rather than by its
        // own clock, so the check in `update` never sees it.
        if (!this.on || this.emitter.properties.useBursts || to.length === 0) {
            this.clock.pass(dt);
            return;
        }

        const made = this.clock.advance(dt);
        const lags = this.clock.lags;
        // The first emission stands where the parent particle has got to.
        const first = this.clock.first || dt <= 0;
        const between = frame.before !== undefined && !first;
        const acceleration = this.accelerationIn(frame);
        this.momentShare = Number.NaN;

        for (let parent = 0; parent < to.length; parent++) {
            const end = to[parent].position;
            const x = from[parent * 3];
            const y = from[parent * 3 + 1];
            const z = from[parent * 3 + 2];

            for (let i = 0; i < made; i++) {
                const particle = this.fresh(frame.energy, true);
                if (particle === null) {
                    continue;
                }

                const lag = lags[i];
                const share = first ? 1 : 1 - lag / dt;
                particle.position.x += x + (end.x - x) * share;
                particle.position.y += y + (end.y - y) * share;
                particle.position.z += z + (end.z - z) * share;

                const atMoment = between && lag > 0;
                if (atMoment) {
                    this.momentAt(frame, share);
                }
                this.settle(
                    particle,
                    frame,
                    dt,
                    lag,
                    atMoment,
                    null,
                    acceleration,
                );
            }
        }
    }

    /**
     * A death child's burst, where a particle of its parent ended.
     *
     * Measured in the game: only a burst emitter is set off, only one without a delay comes to
     * emit, and its bursts are counted over all the deaths - see `SpawnClock.once`. What the
     * child's own shape adds to the place is not put through the emitter's transform.
     */
    burstAt(at: AlamoVector3, frame: EmitterFrame): void {
        // Hidden means not running, and a baked batch takes nothing more in.
        if (!this.on || this.frozen) {
            return;
        }

        const made = this.clock.once();
        const lag = made === 0 ? 0 : this.clock.lags[0];
        const acceleration = this.accelerationIn(frame);

        for (let i = 0; i < made; i++) {
            const particle = this.fresh(frame.energy, true);
            if (particle === null) {
                continue;
            }

            particle.position.x += at.x;
            particle.position.y += at.y;
            particle.position.z += at.z;
            this.settle(particle, frame, 0, lag, false, null, acceleration);
        }
    }

    /** Writes what a parent's step added. Kept apart so a trail writes once a frame. */
    flush(frame: EmitterFrame): void {
        this.writeBuffers(frame);
    }

    /** Frees the streams. The materials stay: other placements of the system may wear them. */
    dispose(): void {
        freeStream(this.geometry);
        this.engine?.dispose();
        this.engine = null;
    }

    /**
     * This step's acceleration, in the space the simulation runs in.
     *
     * `objectSpaceAcceleration` makes the vector the EMITTER's own rather than the world's, and the
     * engine re-reads it through the emitter's transform every frame
     * (`AccelerationModifierPlugin::ModifyParticle`) rather than fixing it at spawn - so a ship
     * that turns takes its engine wash with it. 31 emitters set the flag, 18 with a real
     * acceleration, and they are almost all `Pte_*engines` pushing out of the nozzle.
     *
     * Gravity stays in world space either way. No shipped object-space emitter sets one, so the
     * question of whether the engine would tilt it never arises in practice.
     */
    private accelerationIn(frame: EmitterFrame): AlamoVector3 {
        const properties = this.emitter.properties;

        if (!properties.objectSpaceAcceleration) {
            return accelerationIn(properties);
        }

        SPAWN_SCRATCH.set(
            properties.acceleration.x,
            properties.acceleration.y,
            properties.acceleration.z,
        ).applyMatrix3(frame.rotation);

        return {
            x: SPAWN_SCRATCH.x,
            y: SPAWN_SCRATCH.y - properties.gravity,
            z: SPAWN_SCRATCH.z,
        };
    }

    /**
     * Moves a newborn particle out of the emitter's frame and into the simulation's.
     *
     * Both the position and the direction it was thrown in: `ShapeCreatorPlugin::InitializeParticle`
     * multiplies each by the emitter's transform, which is what aims an engine wash aft rather than
     * along the model's own axes. The caller says which transform: the frame's, or the one of the
     * particle's own moment - see {@link transformAt} - and none at all for a place that is in the
     * simulation's space already.
     *
     * Measured in the game: a particle takes no share of the emitter's speed into its own, and a
     * linked emitter leaves the direction it was born in unturned.
     */
    private place(
        particle: Particle,
        matrix: THREE.Matrix4 | null,
        rotation: THREE.Matrix3,
    ): void {
        if (matrix !== null) {
            SPAWN_SCRATCH.set(
                particle.position.x,
                particle.position.y,
                particle.position.z,
            ).applyMatrix4(matrix);
            particle.position = {
                x: SPAWN_SCRATCH.x,
                y: SPAWN_SCRATCH.y,
                z: SPAWN_SCRATCH.z,
            };
        }

        // The direction it was born in travels with the velocity: the inward speed runs along it,
        // and half the corpus's emitters set one.
        const linked = this.emitter.properties.linkToSystem;
        if (!linked) {
            SPAWN_SCRATCH.set(
                particle.inward.x,
                particle.inward.y,
                particle.inward.z,
            ).applyMatrix3(rotation);
            particle.inward = {
                x: SPAWN_SCRATCH.x,
                y: SPAWN_SCRATCH.y,
                z: SPAWN_SCRATCH.z,
            };
        }

        // What the inward speed added to the velocity. A linked emitter's stays as the file has
        // it, like the direction it runs along; everything else is turned.
        const pushed = linked ? -this.emitter.properties.inwardSpeed : 0;
        SPAWN_SCRATCH.set(
            particle.velocity.x - particle.inward.x * pushed,
            particle.velocity.y - particle.inward.y * pushed,
            particle.velocity.z - particle.inward.z * pushed,
        ).applyMatrix3(rotation);
        particle.velocity = {
            x: SPAWN_SCRATCH.x + particle.inward.x * pushed,
            y: SPAWN_SCRATCH.y + particle.inward.y * pushed,
            z: SPAWN_SCRATCH.z + particle.inward.z * pushed,
        };
    }

    /**
     * Says where the inward acceleration is measured from until it is said again: where the
     * emitter stands by this transform.
     */
    private pullFrom(matrix: THREE.Matrix4, frame: EmitterFrame): void {
        if (this.emitter.properties.inwardAcceleration === 0) {
            return;
        }

        PULL_CENTRE.setFromMatrixPosition(matrix);
        if (this.emitter.properties.linkToSystem) {
            PULL_INTO.copy(frame.matrix).invert();
        }
    }

    /**
     * The direction a particle's inward acceleration acts along, or null for an emitter that has
     * none.
     *
     * Measured in the game: from where the emitter stands to where the particle is now - nothing
     * at all for a particle exactly there. A linked emitter's particle is taken where it is in the
     * emitter's own space and the emitter where it stands in the scene, two places that have
     * nothing to do with each other: the game does it so, and so its linked effects are pulled
     * towards wherever the middle of the map lies from the unit. Here that is the model's own
     * middle.
     */
    private pullOn(particle: Particle): AlamoVector3 | null {
        if (this.emitter.properties.inwardAcceleration === 0) {
            return null;
        }

        PULL_AT.set(
            particle.position.x,
            particle.position.y,
            particle.position.z,
        );
        if (this.emitter.properties.linkToSystem) {
            PULL_AT.applyMatrix4(PULL_INTO);
        }
        PULL_AT.sub(PULL_CENTRE);

        if (PULL_AT.lengthSq() > 0) {
            PULL_AT.normalize();
        }
        PULL.x = PULL_AT.x;
        PULL.y = PULL_AT.y;
        PULL.z = PULL_AT.z;

        return PULL;
    }

    /** Has {@link momentMatrix} and {@link momentRotation} stand for a share of the step. */
    private momentAt(frame: EmitterFrame, share: number): void {
        if (share !== this.momentShare) {
            this.transformAt(frame, share);
            this.momentShare = share;
        }
    }

    /**
     * Works out the emitter's transform a share of the way from the last step to this one, into
     * {@link momentMatrix} and {@link momentRotation}.
     *
     * Measured in the game: the place goes straight from the one to the other and the turn by a
     * normalised blend of the two, at the share of the frame that had passed at the particle's
     * moment. A share below nought - a moment the emitter's first step passed over - carries the
     * frame's motion on backwards, as the game's does.
     */
    private transformAt(frame: EmitterFrame, share: number): void {
        if (frame.before === undefined) {
            this.momentMatrix.copy(frame.matrix);
            this.momentRotation.copy(frame.rotation);
            return;
        }

        frame.before.decompose(
            MOMENT_FROM.at,
            MOMENT_FROM.turn,
            MOMENT_FROM.scale,
        );
        frame.matrix.decompose(MOMENT_TO.at, MOMENT_TO.turn, MOMENT_TO.scale);

        // The same turn is written by a quaternion and by its negative: blended along the short way.
        const [from, to] = [MOMENT_FROM.turn, MOMENT_TO.turn];
        const way = from.dot(to) < 0 ? -1 : 1;
        from.set(
            from.x + (to.x * way - from.x) * share,
            from.y + (to.y * way - from.y) * share,
            from.z + (to.z * way - from.z) * share,
            from.w + (to.w * way - from.w) * share,
        ).normalize();

        this.momentMatrix.compose(
            MOMENT_FROM.at.lerp(MOMENT_TO.at, share),
            from,
            MOMENT_FROM.scale.lerp(MOMENT_TO.scale, share),
        );
        this.momentRotation.setFromMatrix4(this.momentMatrix);
    }

    /**
     * One step of a weather field.
     *
     * Measured in the game, which runs a weather emitter through an update of its own: every
     * particle is born at once - the file's per-second value is the count outright, lifetime
     * playing no part - uniformly inside the cube, with a random age; no gravity, no inward pull,
     * no ground and no later spawn; an age past the lifetime wraps round, so nothing ever dies;
     * and after the position moves it is wrapped back into the cube, axis by axis. Positions are
     * emitter-local throughout - the emitter's own transform is never applied, the field is placed
     * at draw time around the camera instead.
     */
    private advanceWeather(dt: number, frame: EmitterFrame): AlamoVector3[] {
        this.age += dt;
        const half = this.weatherHalf;

        if (!this.weatherBorn && this.on) {
            const count = Math.min(
                MAX_PARTICLES,
                Math.max(
                    0,
                    Math.ceil(this.emitter.properties.particlesPerSecond),
                ),
            );
            for (let i = 0; i < count; i++) {
                // No wind at birth: a field takes the wind in its step, below.
                const particle = spawnParticle(this.emitter, this.random);
                particle.position = {
                    x: (this.random() * 2 - 1) * half,
                    y: (this.random() * 2 - 1) * half,
                    z: (this.random() * 2 - 1) * half,
                };
                particle.age = this.random() * particle.lifetime;
                this.particles.push(particle);
            }
            this.weatherBorn = true;
        }

        // Measured: a field that declares itself affected by wind has FIVE times the scene's
        // wind added to its step, every frame, as a drift - the stored velocity is never touched,
        // and nothing is added at birth. The preview's scene wind is the viewer's wind setting.
        const blown = this.emitter.properties.affectedByWind
            ? frame.wind
            : ORIGIN;
        const driftX = blown.x * WEATHER_WIND_FACTOR;
        const driftY = blown.y * WEATHER_WIND_FACTOR;
        const driftZ = blown.z * WEATHER_WIND_FACTOR;

        for (const particle of this.particles) {
            particle.age += dt;
            if (particle.lifetime > 0 && particle.age > particle.lifetime) {
                particle.age %= particle.lifetime;
            }

            particle.position.x = wrapAxis(
                particle.position.x + (particle.velocity.x + driftX) * dt,
                half,
            );
            particle.position.y = wrapAxis(
                particle.position.y + (particle.velocity.y + driftY) * dt,
                half,
            );
            particle.position.z = wrapAxis(
                particle.position.z + (particle.velocity.z + driftZ) * dt,
                half,
            );
        }

        this.writeBuffers(frame);
        return [];
    }

    /**
     * Fixes the cube's centre for this write: the declared offset in front of the camera, in
     * simulation space, and its phase within the period cell.
     *
     * Row three of simulation-to-view is the view's z axis in simulation space, and the view looks
     * down its negative z, so the point in front of the camera lies the other way along it.
     */
    private placeWeatherCube(frame: EmitterFrame): void {
        const e = frame.toView.elements;
        const forward = WEATHER_FORWARD_SCRATCH.set(
            -e[2],
            -e[5],
            -e[8],
        ).normalize();
        const camera = frame.camera ?? ORIGIN;
        const offset = this.emitter.properties.weatherCubeDistance;

        this.weatherCentre.x = camera.x + forward.x * offset;
        this.weatherCentre.y = camera.y + forward.y * offset;
        this.weatherCentre.z = camera.z + forward.z * offset;
        this.weatherPhase = cubePhase(this.weatherCentre, this.weatherHalf);

        const blown = this.emitter.properties.affectedByWind
            ? frame.wind
            : ORIGIN;
        this.weatherDrift.x = blown.x * WEATHER_WIND_FACTOR;
        this.weatherDrift.y = blown.y * WEATHER_WIND_FACTOR;
        this.weatherDrift.z = blown.z * WEATHER_WIND_FACTOR;
    }

    /**
     * The copy of a weather particle that is drawn, in simulation space, and how much of it.
     *
     * Measured: the rendered position is the particle less the centre's phase, wrapped into the
     * cube, placed around the centre. The fade distance is the length of twice the centre minus
     * that local position - as the game computes it, which leaves the fade inert for any centre
     * farther from the origin than the cutoff plus the fade-out plus the half edge. Reproduced as
     * read; the numbers the file declares mean here what they mean in the game.
     */
    private weatherDrawOf(particle: Particle): number {
        const half = this.weatherHalf;
        const centre = this.weatherCentre;
        const phase = this.weatherPhase;
        const localX = wrapAxis(particle.position.x - phase.x, half);
        const localY = wrapAxis(particle.position.y - phase.y, half);
        const localZ = wrapAxis(particle.position.z - phase.z, half);

        this.weatherDrawn.x = centre.x + localX;
        this.weatherDrawn.y = centre.y + localY;
        this.weatherDrawn.z = centre.z + localZ;

        const dx = 2 * centre.x - localX;
        const dy = 2 * centre.y - localY;
        const dz = 2 * centre.z - localZ;
        const properties = this.emitter.properties;
        return weatherFade(
            Math.sqrt(dx * dx + dy * dy + dz * dz),
            properties.weatherCutoffDistance ?? 50,
            properties.weatherFadeoutDistance,
        );
    }

    private writeBuffers(frame: EmitterFrame): void {
        const tailed = this.emitter.properties.hasTail;
        // Measured: the weather fade multiplies the colour of an additive emitter and the alpha of
        // every other kind.
        const fadeOnColour = this.emitter.properties.blendMode === "Additive";
        if (this.weatherHalf > 0) {
            this.placeWeatherCube(frame);
        }
        const order = this.depthOrder(frame, this.drawnCount(frame));
        // Kept for the probe: the order and the count this frame was drawn with.
        this.lastFrame = frame;
        this.lastOrder = order === null ? null : [...order];
        this.lastDrawn = this.drawnCount(frame);

        if (this.engine !== null) {
            this.writeQuads(this.engine, frame, order);
            return;
        }

        const count = this.drawnCount(frame);
        this.reserve(count);
        const instances = this.instances;

        for (let i = 0; i < count; i++) {
            const particle = this.particles[order === null ? i : order[i]];
            const look = appearanceOf(particle, this.emitter);

            // A weather particle is drawn as its copy in the cube around the camera, faded by the
            // game's distance; every other kind is drawn where it is, whole.
            const weather = this.weatherHalf > 0;
            const fade = weather ? this.weatherDrawOf(particle) : 1;
            const drawn = weather ? this.weatherDrawn : particle.position;
            const [lr, lg, lb, la] = particleColour(
                look,
                fadeOnColour,
                fade,
                this.modelLook,
            );

            // The object's uniform scale, applied to the POSITION and the SIZE together, which is
            // what a scale on the world matrix does. It has to be here rather than on the system's
            // node because the billboard path adds the half-extent in VIEW space, after the model
            // matrix - a node scale would move every particle without resizing any of it.
            //
            // Offset, colour, alpha, size, rotation, frame, stretch - see `SPRITE_LAYOUT`.
            const at = i * SPRITE_STRIDE;
            instances[at] = drawn.x * this.scaleFactor;
            instances[at + 1] = drawn.y * this.scaleFactor;
            instances[at + 2] = drawn.z * this.scaleFactor;

            instances[at + 3] = lr * this.brightness;
            instances[at + 4] = lg * this.brightness;
            instances[at + 5] = lb * this.brightness;

            instances[at + 6] = la * this.brightness;
            instances[at + 7] = look.size * this.scaleFactor;
            instances[at + 8] = look.rotation;
            instances[at + 9] = look.frame;

            if (tailed) {
                // A streak takes its angle from where it is going, not from the rotation track -
                // the engine zeroes that track outright for a tailed emitter.
                const kite = this.kiteFor(particle, frame);
                instances[at + SPRITE_STRETCH] = kite.stretch;
                instances[at + 8] = kite.turns;
            }
        }

        this.geometry.instanceCount = count;
        this.filledWith(count);
        markWritten(this.instanceBuffer, count * SPRITE_STRIDE);
    }

    /**
     * Whether this emitter's particles are drawn back to front.
     *
     * Measured in the game: the depth-sort flag is read for the alpha, depth-sprite-alpha and opaque
     * modes, and for the bump mode as well while the emitter is not frozen - an additive batch sums
     * the same whatever the order. A live emitter that is not tested against the depth buffer is
     * left as it is held; a frozen batch is not asked that. The engine's default for the flag is
     * on, which is also what an older server sends by sending nothing.
     */
    private sortsByDepth(): boolean {
        const properties = this.emitter.properties;
        if (properties.depthSort === false) {
            return false;
        }
        const mode = properties.blendMode;
        const sorted =
            mode === "None" ||
            mode === "Transparent" ||
            mode === "DepthTransparent";

        return this.frozen
            ? sorted
            : !properties.noDepthTest && (sorted || mode === "Bump");
    }

    /**
     * The indices of the first `count` particles, farthest from the camera first, or null to draw
     * them in the order they are held. Squared distance, as the engine measures it, re-done against
     * the camera as it stands - for a weather field to each particle's drawn copy.
     */
    private depthOrder(frame: EmitterFrame, count: number): number[] | null {
        const camera = frame.camera;
        if (camera === null || !this.sortsByDepth()) {
            return null;
        }
        const order = this.drawIndex;
        order.length = count;
        if (this.depths.length < count) {
            this.depths = new Float32Array(
                roomFor(count, this.depths.length, this.expected),
            );
        }
        const weather = this.weatherHalf > 0;
        for (let i = 0; i < count; i++) {
            // The position as drawn - the object's uniform scale is applied to it in writeBuffers,
            // and the camera is in the unscaled simulation space.
            if (weather) {
                this.weatherDrawOf(this.particles[i]);
            }
            const position = weather
                ? this.weatherDrawn
                : this.particles[i].position;
            const dx = position.x * this.scaleFactor - camera.x;
            const dy = position.y * this.scaleFactor - camera.y;
            const dz = position.z * this.scaleFactor - camera.z;
            this.depths[i] = dx * dx + dy * dy + dz * dz;
            order[i] = i;
        }
        order.sort((a, b) => this.depths[b] - this.depths[a]);
        return order;
    }

    /**
     * One particle's streak, measured in the space the camera sees.
     *
     * The velocity has to reach view space for this: how long a streak looks depends on how much
     * of the motion is across the screen rather than towards it, which is a question about where
     * the camera is standing rather than about the particle.
     */
    private kiteFor(particle: Particle, frame: EmitterFrame): TailGeometry {
        // The effective velocity: a field's wind drift rides on top of the stored one.
        const drift = this.weatherDrift;
        const vx = particle.velocity.x + drift.x;
        const vy = particle.velocity.y + drift.y;
        const vz = particle.velocity.z + drift.z;

        this.viewVelocity
            .set(vx, vy, vz)
            .applyMatrix3(
                this.emitter.properties.worldOriented
                    ? GROUND_BASIS
                    : frame.toView,
            );

        return (
            tailGeometry(
                this.emitter.properties,
                this.viewVelocity,
                this.tailCeiling,
            ) ?? {
                stretch: 1,
                turns: 0,
            }
        );
    }
}

/**
 * Why a system's emitters are being held.
 *
 *   `clip`     - the animation's visibility track says this proxy's moment has not come.
 *   `part`     - the part it is anchored on is off screen, so nobody could watch it burn.
 *   `released` - it has been taken out of the scene and is finishing what it already threw.
 *   `stopped`  - the reader pressed Stop on the particle transport; a restart lifts it.
 *   `fading`   - the unit's rules switched it off, and it stays drawn until what it threw has
 *                finished. See `ParticleSystemInstance.setVisible`.
 */
export type EmissionHold = "clip" | "part" | "released" | "stopped" | "fading";

/**
 * One running particle system.
 *
 * Anchored on a bone, never parented to one. The bone is read as DATA - where to spawn, how fast
 * the emitter is travelling - and the particles live in the model's space, so following the bone
 * is something the file decides rather than something parenting imposes. Hanging the group off the
 * bone said the same thing about the simulation, but it also handed the effect to the bone's
 * subtree: three prunes a hidden subtree, and an Alamo visibility track hides the very chunk whose
 * destruction the blast covers. See {@link attachTo}.
 */
export class ParticleSystemInstance {
    readonly root = new THREE.Group();

    private readonly emitters: EmitterRenderer[] = [];
    /** The materials nobody else wears, which go with this placement; none where the rig shares them. */
    private readonly ownMaterials: readonly EmitterMaterials[];

    /** Where the emitter was last step, in simulation space. Null until the first one. */
    private previous: THREE.Vector3 | null = null;
    /** The emitter's whole transform at the last step. Null until the first one. */
    private previousMatrix: THREE.Matrix4 | null = null;
    private readonly beforeMatrix = new THREE.Matrix4();
    private readonly carryMatrix = new THREE.Matrix4();

    /**
     * The bone whose motion the emitters read, or null for a system standing on its own.
     *
     * Not the root's parent, deliberately - see the class comment. Held as a plain reference, so
     * nothing about the bone except its matrix reaches the simulation.
     */
    private anchor: THREE.Object3D | null = null;

    /**
     * Why the emitters may not spawn - one entry per reason, from whoever placed it.
     *
     * A SET rather than a flag, because the reasons are independent and their owners do not know
     * about each other. The clip holds a proxy whose moment has not come; hiding the part a system
     * is attached to holds it too; releasing a system to finish holds it for good. With one boolean the
     * last writer won, and `applyEmitterGating` - which runs every frame and resolved "the clip
     * says nothing about this" to TRUE - re-armed the emitters of a part that had just been hidden.
     *
     * Only SPAWNING stops either way: the particles already in the air step and die as they would
     * have, so a held effect trails away rather than vanishing mid-flight. Measured in the game: an
     * effect that is stopped while leaving its particles, and one whose proxy bone goes invisible,
     * both stop spawning and let the particles already out finish.
     */
    private readonly holds = new Set<EmissionHold>();

    /** Whether the emitters have been stepped while they could spawn. See {@link startsOverWhenShown}. */
    private ran = false;
    /** Whether a step has found the system off screen or trailing away. See {@link startsOverWhenShown}. */
    private steppedOff = false;

    /** The centre the renderer sorts this system by, in the world. See `drawOrder.ts`. */
    private readonly sortCentre = new THREE.Vector3();
    private readonly sortBox = new THREE.Box3();

    /** Emitters another emitter spawns, which must not also run a clock of their own. */
    private readonly dependent: ReadonlySet<number>;
    /** File indices in update and draw order: ascending priority ticket, file order on ties. */
    private readonly order: readonly number[];

    private readonly frame: EmitterFrame = stillFrame();

    /**
     * Sets the system's energy.
     *
     * Measured in the game: every particle group starts at 1.0, which is what a model's effects
     * and a system opened on its own play at. A weather phase's emitter intensity, a planet's
     * corruption, transport dust and surface effects are what change it in play.
     */
    setEnergy(energy: number): void {
        this.frame.energy = energy;
    }

    /** Whether any of its emitters is a weather field - what a weather phase's intensity reaches. */
    get hasWeather(): boolean {
        return this.emitters.some(
            (e) => e.description.properties.isWeatherParticle,
        );
    }

    constructor(
        readonly name: string,
        system: AlamoParticleContent,
        textures: ReadonlyMap<string, THREE.Texture> = new Map(),
        seed = 1,
        /**
         * The geometry the system is attached to, for the emitters that emit from a mesh.
         *
         * Supplied by the caller rather than looked up here, because only the viewport knows which
         * bone the system is attached to and what geometry that bone carries.
         */
        emissionMesh: EmissionMesh | null = null,
        /**
         * The space the particles live in - the model root.
         *
         * Null for a system standing on its own, which is already its own frame of reference.
         */
        private readonly space: THREE.Object3D | null = null,
        /**
         * The owning object's <c>Scale_Factor</c>, a uniform render scale.
         *
         * `DatabaseMapExport.xml` lists it on the base GameObjectType beside `Mass` and `LOD_Bias`,
         * and the reference applies it as a uniform scale on the object's world matrix - so it
         * scales where a particle spawns as well as how big it draws. Six shipped particle objects
         * declare one: 20.0 on the four hero powerup effects, 2.0 on the two bombing-run
         * explosions. Nothing read it, so all six drew at a fraction of their size.
         */
        scaleFactor = 1,
        /**
         * What the system's emitters decide, when the caller has it already - the rig prepares
         * each distinct system once and hands every placement the same answer. Worked out here
         * otherwise, and then this placement's alone.
         */
        shared?: PreparedParticleSystem,
    ) {
        const prepared = shared ?? prepareParticleSystem(system);
        this.ownMaterials = shared === undefined ? prepared.materials : [];
        system.emitters.forEach((emitter, index) => {
            // A distinct stream per emitter, seeded from the index: two emitters of one system must
            // not scatter identically, and the whole thing must still replay the same way twice.
            const renderer = new EmitterRenderer(
                emitter,
                seededRandom(seed + index * 7919),
                prepared.materials[index],
                emissionMesh,
                scaleFactor,
            );

            const texture = textures.get(emitter.colorTexture.toLowerCase());
            if (texture !== undefined) {
                renderer.setTexture(texture);
            }

            this.emitters.push(renderer);
            this.root.add(renderer.mesh);
        });

        // The order the emitters update and draw in, and the ones another emitter spawns: the
        // same for every placement of this system, so prepared once. See `particlePreparation.ts`.
        this.order = prepared.order;
        this.dependent = prepared.dependent;
        for (const emitter of this.emitters) {
            emitter.trailed =
                this.childIndexOf(emitter.description.spawnDuringLife) >= 0;
        }

        // One thing to the renderer's order: the system by its centre, each emitter by its place in
        // it. No render order of an emitter's own, which would be weighed before every distance.
        const id = ++sortUnits;
        this.order.forEach((index, rank) => {
            this.emitters[index].mesh.userData[SORT_UNIT] = {
                id,
                centre: this.sortCentre,
                rank,
            } satisfies SortUnit;
        });

        this.root.name = `particles:${name}`;
    }

    /** True once every emitter has finished and its last particle has died. */
    get exhausted(): boolean {
        return this.emitters.every((emitter) => emitter.exhausted);
    }

    /**
     * True once nothing this system threw is still in the air.
     *
     * NOT {@link exhausted}, which also asks whether the emitter has finished - and a continuous
     * emitter never finishes. For a system that has been told to stop spawning, "finished" will
     * never come, so what decides when it can be disposed is simply whether anything is left.
     */
    get empty(): boolean {
        return this.emitters.every((emitter) => emitter.live.length === 0);
    }

    /** Whether anything here needs the distortion pass, which is not worth its targets otherwise. */
    get hasVisibleHeat(): boolean {
        return (
            this.root.visible &&
            this.emitters.some(
                (emitter) =>
                    emitter.description.properties.isHeatParticle &&
                    emitter.visible,
            )
        );
    }

    /** Whether anything is currently holding the emitters, and what. */
    get heldBy(): EmissionHold[] {
        return [...this.holds];
    }

    /**
     * Whether this system has run and has since been off for a frame. One that has is somewhere in
     * its life or past the end of it - a burst effect's whole point is its first half second - so
     * showing it again starts it over rather than resuming it: see
     * `ParticleRig.setParticleSystemDrawn`.
     *
     * Measured in the game: whether an effect's proxy is hidden is looked at once a frame, and an
     * effect found shown again has every emitter that is not frozen reset - nothing in the air, its
     * clock at nought. So a switch off and on again inside one frame is never seen, and a system
     * that is still trailing away when it is shown again starts over as well.
     */
    get startsOverWhenShown(): boolean {
        return this.ran && this.steppedOff;
    }

    /** The bone this system is anchored on, for the callers that describe where an effect sits. */
    get anchorNode(): THREE.Object3D | null {
        return this.anchor;
    }

    /**
     * Whether the emitters may spawn this step.
     *
     * Every gate resolved HERE rather than by several writers of one flag: the reasons in
     * {@link holds}, and being drawn at all. A system nobody can see is not running - the
     * reader's tick, the effects master, the level gate and the unit's rules all hold an
     * effect back by not drawing it, and an emitter that goes on firing behind that is spending its
     * life where nobody can watch it. For a burst that is fatal: `p_explosion_empire_atat00` was
     * exhausted seconds before its row could be ticked on, so switching it on showed nothing at all.
     *
     * The clock is held with it - `EmitterRenderer.update` only advances it when it may spawn - so
     * a held system starts from its first frame rather than resuming somewhere in the middle.
     */
    private get spawning(): boolean {
        return this.holds.size === 0 && this.root.visible;
    }

    /** Every texture this system's emitters want, lowercased and de-duplicated - normal maps too. */
    textureNames(): string[] {
        return [
            ...new Set(
                this.emitters
                    .flatMap((emitter) => [
                        emitter.textureName.toLowerCase(),
                        emitter.normalTextureName.toLowerCase(),
                    ])
                    .filter((name) => name !== ""),
            ),
        ];
    }

    /** Every engine effect this system's emitters are drawn with, de-duplicated and sorted. */
    effectNames(): string[] {
        return [
            ...new Set(
                this.emitters
                    .map((emitter) => emitter.effectName)
                    .filter((name): name is string => name !== null),
            ),
        ].sort();
    }

    /**
     * How many emitters an engine effect reaches, out of how many name one.
     *
     * The viewport adds this to its sub-mesh count for the Renderer control: a particle file has
     * no sub-meshes, and a count of "0 of 0" would say its effects were not drawn when they are. A
     * heat sprite names no effect and is outside both numbers; a tailed emitter names one it never
     * takes, so it is in the total and never reached.
     */
    effectCoverage(): { translated: number; total: number } {
        let translated = 0;
        let total = 0;

        for (const emitter of this.emitters) {
            if (emitter.effectName === null) {
                continue;
            }

            total++;
            if (emitter.drawnThroughEffect) {
                translated++;
            }
        }

        return { translated, total };
    }

    /**
     * Draws each emitter through its translated engine effect where one is in hand and the
     * translation is on; the preview's own shader otherwise. Keys are lower-cased effect names.
     */
    applyEffects(
        effects: ReadonlyMap<string, TranslatedEffect>,
        states: ReadonlyMap<string, FxMaterialState>,
        enabled: boolean,
    ): void {
        for (const emitter of this.emitters) {
            const name = emitter.effectName?.toLowerCase();
            const effect =
                enabled && name !== undefined ? effects.get(name) : undefined;
            const state = name === undefined ? undefined : states.get(name);
            emitter.applyEffect(effect ?? null, state ?? null);
        }
    }

    /**
     * Roughly how far this system's particles reach, for framing.
     *
     * Taken from the emitter description rather than the geometry: the buffers start full of zeros
     * and fill in over the next seconds, so measuring them frames a point.
     */
    extent(): number {
        return systemExtent(
            this.emitters.map((emitter) => emitter.description),
        );
    }

    /** The emitters in file order. Names repeat - p_explosion_huge01 has three called "debre". */
    emitterNames(): string[] {
        return this.emitters.map((emitter) => emitter.mesh.name);
    }

    /** Every emitter's last frame, in file order, for the UI tests - see {@link EmitterProbe}. */
    probe(): EmitterProbe[] {
        return this.emitters.map((emitter) => emitter.probe());
    }

    /** Whether one emitter lies flat on the ground rather than facing the camera. */
    emitterWorldOriented(index: number): boolean {
        return (
            this.emitters[index]?.description.properties.worldOriented ?? false
        );
    }

    /** Which of them are heat distortions rather than sprites, so the dock can say so. */
    emitterIsHeat(): boolean[] {
        return this.emitters.map(
            (emitter) => emitter.description.properties.isHeatParticle,
        );
    }

    /** Whether one emitter is currently drawn. */
    emitterVisible(index: number): boolean {
        return this.emitters[index]?.visible ?? false;
    }

    /** One emitter's drawn object, for the callers that need to ask about its layer or bounds. */
    emitterMesh(index: number): THREE.Mesh | null {
        return this.emitters[index]?.mesh ?? null;
    }

    /**
     * One emitter's live particles, in simulation space.
     *
     * Read-only, and here because the questions worth asking about an effect - is it moving with
     * the hull, is anything alive at all - are questions about the simulation rather than the
     * pixels, and reading them off a screenshot is guesswork.
     */
    emitterParticles(index: number): readonly Particle[] {
        return this.emitters[index]?.live ?? [];
    }

    /**
     * Shows or hides one emitter, by its position in the file.
     *
     * By index rather than by name because names are not unique within a system, so a name-keyed
     * toggle would switch all three of that explosion's debris emitters at once.
     */
    setEmitterVisible(index: number, visible: boolean): void {
        const emitter = this.emitters[index];
        if (emitter !== undefined) {
            emitter.visible = visible;
        }
    }

    /** Routes a texture to whichever emitters name it. */
    setTexture(name: string, texture: THREE.Texture): void {
        const wanted = name.toLowerCase();

        for (const emitter of this.emitters) {
            if (emitter.textureName.toLowerCase() === wanted) {
                emitter.setTexture(texture);
            }
            if (emitter.normalTextureName.toLowerCase() === wanted) {
                emitter.setNormalTexture(texture);
            }
        }
    }

    /** Marks whichever emitters name a texture that turned out not to resolve. */
    setMissingTexture(name: string, texture: THREE.Texture): void {
        const wanted = name.toLowerCase();

        for (const emitter of this.emitters) {
            if (emitter.textureName.toLowerCase() === wanted) {
                emitter.setMissingTexture(texture);
            }
        }
    }

    /**
     * Places or lifts ONE reason to hold the emitters. Live particles are unaffected either way.
     *
     * Lifting a reason says only that this caller no longer objects - every other hold still
     * stands. Nothing here is a permission to spawn.
     */
    hold(reason: EmissionHold, held: boolean): void {
        if (held) {
            this.holds.add(reason);
        } else {
            this.holds.delete(reason);
        }
    }

    /**
     * Names the bone this system is anchored on.
     *
     * The caller parents {@link root} to the SIMULATION SPACE and says which bone the effect
     * belongs to here. Two things follow from the split. The bone's transform is cancelled out of
     * the simulation either way - that was already true - but now no ancestor of the bone can take
     * the effect off screen with it, which is what an explosion covering a chunk that is being
     * hidden needs, and what {@link ParticleSystemInstance.detach} then relies on.
     */
    attachTo(anchor: THREE.Object3D | null): void {
        this.anchor = anchor;
        this.previousMatrix = null;

        // A fresh reference point. Carrying the old one across would read the whole distance
        // between two bones as one step's movement and fling every linked particle.
        this.previous = null;
    }

    /**
     * Cuts the system loose from its bone, leaving everything it has thrown exactly where it is.
     *
     * For a system that has been removed but whose particles are allowed to finish: it no longer
     * belongs to anything, and going on reading a bone that is about to be disposed would report
     * its last stale matrix as motion.
     */
    detach(): void {
        this.attachTo(null);
    }

    update(
        dt: number,
        view: THREE.Matrix4 | null = null,
        wind?: AlamoVector3,
    ): void {
        const step = Math.min(Math.max(dt, 0), MAX_STEP_SECONDS);
        const frame = this.frameOf(step, view);

        if (wind !== undefined) {
            frame.wind = wind;
        }

        // Parents first, so a child sees this step's particles and this step's deaths.
        // Gated emission reuses the `dependent` path, which is already "step, but do not spawn".
        const held = !this.spawning;
        this.ran ||= !held && step > 0;
        this.steppedOff ||= !this.root.visible || this.holds.has("fading");
        const deaths: AlamoVector3[][] = new Array<AlamoVector3[]>(
            this.emitters.length,
        );
        for (const index of this.order) {
            deaths[index] = this.emitters[index].update(
                step,
                frame,
                this.dependent.has(index) || held,
            );
        }

        this.placeSortCentre();

        // A system trailing away goes off screen with its last particle.
        if (this.holds.has("fading") && this.empty) {
            this.holds.delete("fading");
            this.root.visible = false;
        }

        // The chains are emission too. A trail dragged off a particle that is still in the air
        // while the system is held would keep spawning behind the reader's back, which is the same
        // defect one level down.
        if (held) {
            return;
        }

        for (const index of this.order) {
            this.runChains(this.emitters[index], index, deaths, step, frame);
        }
    }

    /** The emitters' file indices in the order they update and draw: ascending ticket. */
    drawOrder(): number[] {
        return [...this.order];
    }

    /**
     * Puts the centre this system is sorted by where its particles are now: the middle of the box
     * round them, in the world. Left where it was while no emitter has any to draw.
     */
    private placeSortCentre(): void {
        const box = this.sortBox.makeEmpty();
        for (const emitter of this.emitters) {
            emitter.expandBounds(box);
        }

        if (!box.isEmpty()) {
            this.root.updateWorldMatrix(true, false);
            box.getCenter(this.sortCentre).applyMatrix4(this.root.matrixWorld);
        }
    }

    /**
     * Draws the system, or takes it off screen.
     *
     * `trailOff` is for a system the unit's own rules have just switched off - an ability ending, a
     * stun wearing off. The maintainer's word on the game: such an effect disappears slowly, the way
     * it appeared. Measured there: an effect whose proxy is hidden stops spawning, its particles in
     * flight live on and are drawn, and no setting of its file is asked. So it stays drawn until the
     * particles already out have finished. Everything else takes it off at once: the reader's own
     * tick, the effects master and a level say "not on screen", and a system that was off already
     * is not put back to trail.
     */
    setVisible(visible: boolean, trailOff = false): void {
        const trailing =
            !visible && trailOff && this.root.visible && !this.empty;

        this.hold("fading", trailing);
        this.root.visible = visible || trailing;
    }

    /** The owning model's whole look, for every emitter - see `cloakFade.ts`. */
    setLook(look: Look): void {
        for (const emitter of this.emitters) {
            emitter.modelLook = look;
        }
    }

    /** The brightness every emitter is drawn at - see `EmitterRenderer.brightness`. */
    setBrightness(brightness: number): void {
        for (const emitter of this.emitters) {
            emitter.brightness = brightness;
        }
    }

    dispose(): void {
        for (const emitter of this.emitters) {
            emitter.dispose();
        }
        this.ownMaterials.forEach((materials) => materials.dispose());

        this.root.removeFromParent();
    }

    /**
     * Drives the emitters that another emitter spawns.
     *
     * Two kinds, and 21 of the corpus's 409 systems use one: `spawnDuringLife` trails a child off
     * every live particle - an explosion's sparks each dragging their own smoke - and
     * `spawnOnDeath` fires one where a particle died. Neither child emits by itself, so this is
     * the only thing that makes them emit at all - see `trailAlong` and `burstAt` for the rules.
     */
    private runChains(
        parent: EmitterRenderer,
        index: number,
        deaths: AlamoVector3[][],
        step: number,
        frame: EmitterFrame,
    ): void {
        // A frozen parent no longer runs the modifiers that spawn its children, so its baked
        // particles trail nothing and die never.
        if (parent.isFrozen) {
            return;
        }
        const trail = this.childOf(parent.description.spawnDuringLife);

        if (trail !== null) {
            trail.trailAlong(parent.wentFrom, parent.went, step, frame);
            trail.flush(frame);
        }

        const onDeath = this.childOf(parent.description.spawnOnDeath);

        if (onDeath !== null) {
            for (const at of deaths[index]) {
                onDeath.burstAt(at, frame);
            }

            onDeath.flush(frame);
        }
    }

    /** The emitter a spawn link names, or null when the file names none. */
    private childOf(link: number): EmitterRenderer | null {
        const index = this.childIndexOf(link);
        return index >= 0 ? this.emitters[index] : null;
    }

    /** The index of the emitter a spawn link names, or -1. See {@link emitterIndexOf}. */
    private childIndexOf(link: number): number {
        return emitterIndexOf(
            this.emitters.map((e) => e.description),
            link,
        );
    }

    /**
     * Puts the group in the simulation's space, and reports what the anchor bone is doing.
     *
     * Two jobs, together because they are the same matrices. The group's own transform is
     * overwritten with whatever cancels its parent out, after which the local coordinates the
     * emitters write are the simulation space's coordinates and a particle that should be left
     * behind can be. Where the group actually hangs is then immaterial - it is the ANCHOR that
     * says what the effect is following, as ordinary data the emitters act on: where to spawn, how
     * far to carry a linked particle, where the emitter was a step ago.
     */
    private frameOf(dt: number, view: THREE.Matrix4 | null): EmitterFrame {
        const parent = this.root.parent;
        const space = this.space;

        if (space !== null && parent !== null) {
            // Read fresh: the animation mixer has already moved the bones this frame, but their
            // world matrices are only recomputed at render time.
            parent.updateWorldMatrix(true, false);
            space.updateWorldMatrix(true, false);

            this.root.matrixAutoUpdate = false;
            this.root.matrix
                .copy(parent.matrixWorld)
                .invert()
                .multiply(space.matrixWorld);
            this.root.matrixWorldNeedsUpdate = true;
        }

        // Where the emitters' coordinates are read: the space when there is one, and otherwise the
        // group itself, which is then its own frame of reference.
        const simulation = space ?? this.root;
        const anchor = this.anchor;

        if (anchor === null) {
            // A system standing on its own, or one cut loose to finish. Nothing is moving relative
            // to anything, and the frame is simply where the simulation space stands.
            simulation.updateWorldMatrix(true, false);
            this.frame.matrix.identity();
            this.frame.rotation.identity();
            this.frame.delta.set(0, 0, 0);
            this.frame.velocity.set(0, 0, 0);
            this.frame.before = undefined;
            this.frame.carry = undefined;
            this.viewFrom(simulation, view);
            simulation.getWorldPosition(GROUND_SCRATCH);
            this.frame.groundY = -GROUND_SCRATCH.y;

            return this.frame;
        }

        anchor.updateWorldMatrix(true, false);
        simulation.updateWorldMatrix(true, false);

        const toSpace = SPACE_SCRATCH.copy(simulation.matrixWorld).invert();

        this.frame.matrix.multiplyMatrices(toSpace, anchor.matrixWorld);
        this.frame.rotation.setFromMatrix4(this.frame.matrix);

        // Where it was a step ago, for the particles born between then and now.
        if (this.previousMatrix === null) {
            this.previousMatrix = new THREE.Matrix4();
            this.frame.before = undefined;
            this.frame.carry = undefined;
        } else if (this.previousMatrix.equals(this.frame.matrix)) {
            this.frame.before = undefined;
            this.frame.carry = undefined;
        } else {
            this.frame.before = this.beforeMatrix.copy(this.previousMatrix);
            // Out of where the emitter was and into where it is. An emitter scaled to nothing
            // has no way back out of it, and its particles then stay where they are.
            this.frame.carry =
                this.previousMatrix.determinant() === 0
                    ? undefined
                    : this.carryMatrix
                          .copy(this.previousMatrix)
                          .invert()
                          .premultiply(this.frame.matrix);
        }
        this.previousMatrix.copy(this.frame.matrix);

        MOTION_SCRATCH.setFromMatrixPosition(this.frame.matrix);

        // The first step has nothing to compare against, and treating the emitter's whole offset
        // from the origin as one frame's movement would fling every particle across the model.
        this.frame.delta.copy(MOTION_SCRATCH);
        if (this.previous === null) {
            this.previous = new THREE.Vector3();
            this.frame.delta.set(0, 0, 0);
        } else {
            this.frame.delta.sub(this.previous);
        }

        this.previous.copy(MOTION_SCRATCH);
        this.frame.velocity
            .copy(this.frame.delta)
            .divideScalar(Math.max(dt, 1e-6));

        this.viewFrom(simulation, view);

        // Where the scene's ground plane falls in the space the particles live in - it is the
        // SCENE's ground a falling particle lands on, not the model's own height.
        simulation.getWorldPosition(GROUND_SCRATCH);
        this.frame.groundY = -GROUND_SCRATCH.y;

        return this.frame;
    }

    /**
     * Records simulation space to view space, so the streaks do not each have to ask where the
     * camera is standing.
     */
    private viewFrom(space: THREE.Object3D, view: THREE.Matrix4 | null): void {
        if (view === null) {
            this.frame.toView.setFromMatrix4(IDENTITY);
            this.frame.camera = null;
            return;
        }
        VIEW_SCRATCH.multiplyMatrices(view, space.matrixWorld);
        this.frame.toView.setFromMatrix4(VIEW_SCRATCH);
        // The camera's own position, brought into the space the particles live in: the inverse
        // of simulation-to-view takes the view origin back. A frozen batch is sorted by distance
        // from it, so it is a question every frame, not once.
        this.frame.camera = CAMERA_SCRATCH.setFromMatrixPosition(
            CAMERA_MATRIX_SCRATCH.copy(VIEW_SCRATCH).invert(),
        );
    }
}

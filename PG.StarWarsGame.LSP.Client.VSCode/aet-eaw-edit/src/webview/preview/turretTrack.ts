// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The drag handle's geometry: an arc a turret may actually travel, and the knob sitting on it.
//
// Separate from `fireArc.ts` because it draws a different thing. An arc there is where a weapon may
// SHOOT, drawn out to its range; a track here is where a bone may TURN, drawn at a fixed radius
// near the joint. Sharing a module would invite sharing a radius, and they are not the same
// measurement.

import type { Point } from "./fireArc";
import type { TurretAxisRange } from "./turretHandles";

/**
 * The plane a track is drawn in, named by the axis it turns about.
 *
 * Both are the bone's OWN axes, the same convention the sweep uses: Alamo is Z-up and the
 * exporter's Z-up-to-Y-up rotation sits on the root node, so a bone still carries the file's axes -
 * X forward, Y lateral, Z up. Traverse turns about Z; elevation turns about Y.
 */
export type TrackPlane = "traverse" | "elevation";

/** Which plane an axis is drawn in. There are only the two, and no roll. */
export function trackPlane(range: TurretAxisRange): TrackPlane {
    return range.axis === "yaw" ? "traverse" : "elevation";
}

/**
 * A point on a track, at `degrees` off the bone's forward axis.
 *
 * Forward is local +X, so zero degrees is straight ahead - the same zero the aim readout uses and
 * the same one the fire bones point along.
 */
export function trackPoint(
    plane: TrackPlane,
    degrees: number,
    radius: number,
): Point {
    const angle = degrees * (Math.PI / 180);
    const along = Math.cos(angle) * radius;
    const across = Math.sin(angle) * radius;

    // Traverse swings X towards Y, which is lateral. Elevation swings X towards +Z, which is up -
    // hence the sign, matching the viewport's nose-up convention where a positive pitch raises the
    // barrel.
    return plane === "traverse" ? [along, across, 0] : [along, 0, across];
}

/**
 * The track itself, as a line strip.
 *
 * It spans the LEGAL RANGE and nothing more. A full circle on a turret bounded to plus or minus 45
 * would be a lie about the unit, and the stop has to be visible BEFORE it is reached rather than
 * discovered by pushing against it.
 */
export function trackPoints(
    range: TurretAxisRange,
    radius: number,
    segments: number,
): Point[] {
    const plane = trackPlane(range);
    const span = range.free ? 360 : range.limitDegrees * 2;
    const start = range.free ? 0 : -range.limitDegrees;

    // A full ring closes on itself, so its last point is its first and drawing it twice leaves a
    // visible seam on a translucent material.
    const count = range.free ? segments : segments + 1;
    const points: Point[] = [];

    for (let i = 0; i < count; i++) {
        points.push(trackPoint(plane, start + (i / segments) * span, radius));
    }

    return points;
}

/** A line-segment buffer for the track, closed when the axis is free. */
export function trackSegments(
    range: TurretAxisRange,
    radius: number,
    segments: number,
): number[] {
    const points = trackPoints(range, radius, segments);
    const positions: number[] = [];

    for (let i = 0; i + 1 < points.length; i++) {
        positions.push(...points[i], ...points[i + 1]);
    }

    if (range.free && points.length > 1) {
        positions.push(...points[points.length - 1], ...points[0]);
    }

    return positions;
}

/**
 * The two end stops, as short ticks across the track.
 *
 * Drawn rather than left to the track simply ending: a track that stops looks the same as a track
 * that was clipped, and the reader needs to see that the end is the engine's and not the drawing's.
 * A free axis has none, which is itself the thing worth seeing.
 */
export function stopTicks(
    range: TurretAxisRange,
    radius: number,
    tickLength: number,
): number[] {
    if (range.free) {
        return [];
    }

    const plane = trackPlane(range);
    const positions: number[] = [];

    for (const degrees of [-range.limitDegrees, range.limitDegrees]) {
        positions.push(
            ...trackPoint(plane, degrees, radius - tickLength / 2),
            ...trackPoint(plane, degrees, radius + tickLength / 2),
        );
    }

    return positions;
}

/** Where the knob sits: on the track, at the angle the turret is currently pointed. */
export function knobPoint(
    range: TurretAxisRange,
    degrees: number,
    radius: number,
): Point {
    return trackPoint(trackPlane(range), degrees, radius);
}

/**
 * How big a handle should be on this turret.
 *
 * Around the turret it turns: just outside the farthest thing its bone carries that the model shows
 * - see {@link turretReach} - so a track sits round its turret however large the hull is. It was a
 * fraction of the whole model, which swallowed the turrets of a capital ship: measured on a mod's
 * Star Destroyer, turrets reaching 15 units from their bone on a hull 1,232 units across had tracks
 * 74 units out.
 *
 * A turret bone that carries no geometry has only the hull to go by, and there the fraction of the
 * model stands, clamped at the bottom so a very small subject still leaves a knob big enough to
 * hit. That fraction is MEASURED rather than chosen. At 0.18 the Gargantuan's six turret tracks each
 * reached about a third of the hull's length and overlapped one another into a cyan thicket - and
 * six is a modest count, where a Star Destroyer carries dozens.
 *
 * Both lengths are in the model's own units, before the scale it is drawn at.
 */
export function trackRadius(modelSpan: number, turretReach: number): number {
    if (turretReach > 0) {
        return turretReach * TRACK_REACH_MARGIN;
    }

    return Math.max(modelSpan * TRACK_SPAN_FRACTION, MIN_TRACK_RADIUS);
}

/**
 * How far outside the turret's farthest corner its track runs.
 *
 * A tenth, judged on the AT-AT, whose turret bone sits at the back of its head: at a quarter the
 * knob stood a quarter of the head's length off the gun tips, at a tenth just clear of them. The
 * reach is a box's corner, which already lies outside a round turret.
 */
const TRACK_REACH_MARGIN = 1.1;

/**
 * How large the knob on a track is: a share of the track, and never more than a share of the model.
 *
 * A track is sized by what its turret bone carries, and a knob by its track. Where the bone carries most
 * of the model the track runs round all of it, and a knob of that share is a ball the size of a turret:
 * measured on the shipped units, 7.6 hundredths of the model's span on the SPMAT walker and 6.2 on the
 * Canderous assault tank, and as much on a unit that names its model's root bone as the turret bone.
 * Most turrets are far below the limit - those of a capital ship at a tenth of a hundredth - and keep
 * the share of their track.
 *
 * Both lengths are in the model's own units, before the scale it is drawn at.
 */
export function knobRadius(track: number, modelSpan: number): number {
    return Math.min(
        track * KNOB_TRACK_FRACTION,
        modelSpan * KNOB_SPAN_FRACTION,
    );
}

/** The knob as a fraction of its track's radius. */
export const KNOB_TRACK_FRACTION = 0.08;

/**
 * The most a knob may be, as a fraction of the model's span.
 *
 * Judged on pictures of the shipped units. Nine stand above it and are held to it, up to the SPMAT
 * walker's 7.6 hundredths; the T4B tank's traverse knob, at 3.1, is the largest that keeps the share of
 * its track.
 */
export const KNOB_SPAN_FRACTION = 0.032;

/**
 * How large the elevation track is: as its own bone sizes it, and larger where that would put its knob
 * on the traverse knob.
 *
 * At rest both knobs stand on their bone's forward axis. Two tracks of one size about one point put
 * them on the same spot, where the traverse knob takes every grab: measured on the AT-AT and on two
 * defence satellites, which turn and elevate on one bone. A barrel bone close in front of the turret
 * bone does nearly the same: on the Gargantuan the knobs stood 0.07 of the traverse radius apart and
 * cut into each other. The track then grows until its knob is {@link KNOB_GAP_FRACTION} of the
 * traverse radius from the traverse knob. Outwards, because a track drawn smaller would run inside
 * what its bone carries.
 *
 * `pivot` is where the elevation bone stands and `forward` the way it points, its X axis, both in the
 * traverse bone's space and in the pose the two turn from. The length of `forward` is the size the
 * elevation bone is drawn at there, so its radius is counted in the traverse bone's units.
 */
export function elevationRadius(
    own: number,
    traverse: number,
    pivot: Point,
    forward: Point,
): number {
    const gap = traverse * KNOB_GAP_FRACTION;
    // From the traverse knob to the elevation bone. The elevation knob stands `forward * radius`
    // on from there, so how far it is from the traverse knob is a quadratic in the radius.
    const out: Point = [pivot[0] - traverse, pivot[1], pivot[2]];
    const size = dot(forward, forward);
    const along = dot(out, forward);
    const inside = along * along - size * (dot(out, out) - gap * gap);

    // The knob's line never comes that near the traverse knob.
    if (size === 0 || inside <= 0) {
        return own;
    }

    const near = (-along - Math.sqrt(inside)) / size;
    const far = (-along + Math.sqrt(inside)) / size;

    return own > near && own < far ? far : own;
}

function dot(a: Point, b: Point): number {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/**
 * The least the two knobs of one turret stand apart at rest, as a share of the traverse track's radius.
 *
 * Measured on the shipped turrets whose two knobs are both easy to take: 0.32 on the AT-ST, 0.36 on
 * the Rebel anti-aircraft turret, 0.44 and more on the tanks.
 */
const KNOB_GAP_FRACTION = 0.3;

/** A box by its two corners, in the space of the bone that carries it. */
export interface ReachBox {
    min: { x: number; y: number; z: number };
    max: { x: number; y: number; z: number };
}

/**
 * How far what a turret carries reaches from its bone: the farthest corner of any of its boxes.
 * Nothing for a turret that carries nothing.
 */
export function reachOf(boxes: readonly ReachBox[]): number {
    let reach = 0;

    for (const { min, max } of boxes) {
        reach = Math.max(
            reach,
            Math.hypot(
                Math.max(Math.abs(min.x), Math.abs(max.x)),
                Math.max(Math.abs(min.y), Math.abs(max.y)),
                Math.max(Math.abs(min.z), Math.abs(max.z)),
            ),
        );
    }

    return reach;
}

/** One piece of what a turret bone carries: its box, and whether the model file shows it. */
export interface ReachPiece {
    box: ReachBox;
    shown: boolean;
}

/**
 * How far a turret reaches from its bone: the reach of the pieces the model file shows.
 *
 * A turret bone carries more than the turret that is drawn. Measured on the AT-AT: the head reaches
 * 21 units from its bone, and the muzzle flashes, on bones the file hides until a firing clip shows
 * them, reach 30. Counted with the rest they put the track at twice the gun tips.
 *
 * Every piece for a turret whose file shows none of them: it ships switched off, and what shows it
 * later is still that geometry.
 */
export function turretReach(pieces: readonly ReachPiece[]): number {
    const shown = pieces.filter((piece) => piece.shown);

    return reachOf(
        (shown.length > 0 ? shown : pieces).map((piece) => piece.box),
    );
}

const TRACK_SPAN_FRACTION = 0.06;
const MIN_TRACK_RADIUS = 6;

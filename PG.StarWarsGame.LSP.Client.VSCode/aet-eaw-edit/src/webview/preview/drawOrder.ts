// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The order the blended things of a frame are drawn in.
//
// Measured in the game: what is blended is drawn the farthest first, by the squared distance from
// the camera to the centre of each thing's box - not by its depth along the view, and not by where
// the object carrying it stands. A particle system is ONE such thing: its emitters run in their
// own order inside it, and no emitter of a near system is drawn before one of a far system.
//
// Three's own order knows neither. It sorts by the depth of each object's origin, and every
// emitter's object stands at the model's origin whatever its particles do, so the emitters of a
// whole scene were ordered by nothing but their rank.

import * as THREE from "three";

/** The `userData` key an object's {@link SortUnit} is kept under. */
export const SORT_UNIT = "aetSortUnit";

/**
 * What several objects are sorted as, together: a particle system's emitters.
 *
 * `centre` is in the world and is the unit's own to keep up to date; the objects of one unit hold
 * the same one. `rank` is an object's place inside its unit.
 */
export interface SortUnit {
    id: number;
    centre: THREE.Vector3;
    rank: number;
}

/** One entry of the renderer's list, as far as the order reads it. */
export interface DrawnItem {
    id: number;
    groupOrder: number;
    renderOrder: number;
    object: THREE.Object3D;
}

/**
 * The order the renderer's blended list is sorted by - see `WebGLRenderer.setTransparentSort`.
 *
 * An object's render order still comes first: it is said on purpose, for the sky behind the scene
 * and the handles and marks over it. Then the distance, then the place inside a unit.
 */
export class TransparentOrder {
    private readonly origin = new THREE.Vector3();
    private readonly scratch = new THREE.Vector3();
    /** Each object's squared distance in the frame that is being drawn, by its id. */
    private readonly distances = new Map<number, number>();
    private measured = -1;

    /**
     * @param camera The camera the frame is seen from.
     * @param frame A number that changes with every frame drawn, so each is measured anew.
     */
    constructor(
        private readonly camera: () => THREE.Object3D,
        private readonly frame: () => number,
    ) {}

    readonly compare = (a: DrawnItem, b: DrawnItem): number => {
        if (a.groupOrder !== b.groupOrder) {
            return a.groupOrder - b.groupOrder;
        }

        if (a.renderOrder !== b.renderOrder) {
            return a.renderOrder - b.renderOrder;
        }

        const frame = this.frame();
        if (frame !== this.measured) {
            this.measured = frame;
            this.distances.clear();
            this.origin.setFromMatrixPosition(this.camera().matrixWorld);
        }

        const far = this.distanceOf(b.object) - this.distanceOf(a.object);
        if (far !== 0) {
            return far;
        }

        // One distance: a unit's objects, which share a centre - or two things that happen to stand
        // equally far. Whole units, each in its own order, and an order that holds whatever is
        // compared with whatever: a sort is handed nothing less.
        const [keyA, keyB] = [tieKey(a), tieKey(b)];
        if (keyA !== keyB) {
            return keyA - keyB;
        }

        return (
            (unitOf(a.object)?.rank ?? 0) - (unitOf(b.object)?.rank ?? 0) ||
            a.id - b.id
        );
    };

    private distanceOf(object: THREE.Object3D): number {
        let distance = this.distances.get(object.id);

        if (distance === undefined) {
            distance = this.origin.distanceToSquared(
                centreOf(object, this.scratch),
            );
            this.distances.set(object.id, distance);
        }

        return distance;
    }
}

function unitOf(object: THREE.Object3D): SortUnit | undefined {
    return object.userData[SORT_UNIT] as SortUnit | undefined;
}

/** What keeps things at one distance apart: a unit's number, and below every unit an object's own. */
function tieKey(item: DrawnItem): number {
    return unitOf(item.object)?.id ?? -1 - item.id;
}

/** The point an object is sorted by, in the world: its unit's, else the centre of its geometry. */
function centreOf(object: THREE.Object3D, into: THREE.Vector3): THREE.Vector3 {
    const unit = unitOf(object);
    if (unit !== undefined) {
        return into.copy(unit.centre);
    }

    const geometry = (object as Partial<THREE.Mesh>).geometry;
    if (geometry?.getAttribute("position") !== undefined) {
        if (geometry.boundingSphere === null) {
            geometry.computeBoundingSphere();
        }

        if (geometry.boundingSphere !== null) {
            return into
                .copy(geometry.boundingSphere.center)
                .applyMatrix4(object.matrixWorld);
        }
    }

    return into.setFromMatrixPosition(object.matrixWorld);
}

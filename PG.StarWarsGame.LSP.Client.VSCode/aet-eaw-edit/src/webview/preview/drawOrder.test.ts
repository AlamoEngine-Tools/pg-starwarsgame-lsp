// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import * as THREE from "three";

import {
    type DrawnItem,
    SORT_UNIT,
    type SortUnit,
    TransparentOrder,
} from "./drawOrder";

/** A camera at `z` on the Z axis, and the order it gives while the frame number stands. */
function orderFrom(z: number): {
    order: TransparentOrder;
    camera: THREE.PerspectiveCamera;
    next: () => void;
} {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 0, z);
    camera.updateMatrixWorld(true);
    let frame = 1;
    return {
        order: new TransparentOrder(
            () => camera,
            () => frame,
        ),
        camera,
        next: () => {
            frame++;
        },
    };
}

let serial = 0;

/** The emitters of one particle system whose particles stand round `z`, in the order given. */
function system(name: string, z: number, ranks: number[]): DrawnItem[] {
    const centre = new THREE.Vector3(0, 0, z);
    const id = ++serial;
    return ranks.map((rank) => {
        // Every emitter's mesh stands at the model's origin, wherever its particles are.
        const object = new THREE.Mesh();
        object.name = `${name}${rank}`;
        object.userData[SORT_UNIT] = { id, centre, rank } satisfies SortUnit;
        return item(object);
    });
}

/** A mesh at the origin whose geometry stands round `z`. */
function meshRound(name: string, z: number): DrawnItem {
    const geometry = new THREE.BoxGeometry(2, 2, 2);
    geometry.translate(0, 0, z);
    const object = new THREE.Mesh(geometry);
    object.name = name;
    return item(object);
}

function item(object: THREE.Object3D, renderOrder = 0): DrawnItem {
    object.updateMatrixWorld(true);
    return { id: object.id, groupOrder: 0, renderOrder, object };
}

const names = (items: DrawnItem[]): string[] =>
    items.map((one) => one.object.name);

describe("TransparentOrder", () => {
    // Measured in the game: a particle system is one task of the transparent phase. Every emitter
    // used to be an object of its own, ordered by its rank before anything else: on a ship with 164
    // damage fires the smoke of a near fire was drawn before the flames of a far one.
    it("draws every emitter of a far system before any emitter of a near one", () => {
        const { order } = orderFrom(100);
        const [near1, near0] = system("near", 60, [1, 0]);
        const [far0, far1] = system("far", 10, [0, 1]);

        const drawn = [near1, far1, near0, far0].sort(order.compare);

        assert.deepEqual(names(drawn), ["far0", "far1", "near0", "near1"]);
    });

    it("keeps two systems at one distance whole", () => {
        const { order } = orderFrom(100);
        const [a0, a1] = system("a", 10, [0, 1]);
        const [b0, b1] = system("b", 10, [0, 1]);

        const drawn = [b1, a1, b0, a0].sort(order.compare);

        assert.deepEqual(names(drawn), ["a0", "a1", "b0", "b1"]);
    });

    // The centre of what is drawn, never the place of the object that carries it: a hull part's
    // origin is its bone, which may be anywhere on the model.
    it("orders a mesh by the centre of its geometry, the farthest first", () => {
        const { order } = orderFrom(100);
        const glass = meshRound("glass", 70);
        const [smoke] = system("smoke", 20, [0]);
        const shield = meshRound("shield", -40);

        const drawn = [glass, smoke, shield].sort(order.compare);

        assert.deepEqual(names(drawn), ["shield", "smoke0", "glass"]);
    });

    it("measures from where the camera stands in each frame", () => {
        const { order, camera, next } = orderFrom(100);
        const [front] = system("front", 60, [0]);
        const [back] = system("back", 10, [0]);
        assert.deepEqual(names([front, back].sort(order.compare)), [
            "back0",
            "front0",
        ]);

        camera.position.set(0, 0, -100);
        camera.updateMatrixWorld(true);
        next();

        assert.deepEqual(names([front, back].sort(order.compare)), [
            "front0",
            "back0",
        ]);
    });

    // The handles, the marks and the sky keep their places: a render order is said on purpose.
    it("keeps an object's render order above every distance", () => {
        const { order } = orderFrom(100);
        const sky = item(new THREE.Mesh(), -1);
        sky.object.name = "sky";
        const handle = item(new THREE.Mesh(), 3);
        handle.object.name = "handle";
        handle.object.position.set(0, 0, -500);
        handle.object.updateMatrixWorld(true);
        const [fire] = system("fire", 90, [0]);

        const drawn = [handle, fire, sky].sort(order.compare);

        assert.deepEqual(names(drawn), ["sky", "fire0", "handle"]);
    });

    it("draws an object with nothing to measure where it stands", () => {
        const { order } = orderFrom(100);
        const far = new THREE.Group();
        far.name = "far";
        far.position.set(0, 0, -20);
        const near = new THREE.Group();
        near.name = "near";
        near.position.set(0, 0, 80);

        const drawn = [item(near), item(far)].sort(order.compare);

        assert.deepEqual(names(drawn), ["far", "near"]);
    });

    // A sort handed an order that contradicts itself may leave anything anywhere.
    it("orders a unit's emitters and a thing at their very distance the same way round, whatever is compared", () => {
        const { order } = orderFrom(100);
        const [first, second] = system("fire", 10, [0, 1]);
        const glass = item(new THREE.Mesh());
        glass.object.name = "glass";
        glass.object.position.set(0, 0, 10);
        glass.object.updateMatrixWorld(true);
        const all = [first, second, glass];

        for (const a of all) {
            for (const b of all) {
                assert.equal(
                    Math.sign(order.compare(a, b)) +
                        Math.sign(order.compare(b, a)),
                    0,
                );
            }
        }
        assert.deepEqual(names([second, glass, first].sort(order.compare)), [
            "glass",
            "fire0",
            "fire1",
        ]);
    });
});

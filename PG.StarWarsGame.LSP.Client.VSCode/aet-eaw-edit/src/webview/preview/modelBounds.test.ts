// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import * as THREE from "three";

import { drawnBounds } from "./modelBounds";

/** A one-unit cube at the origin, scaled to the span asked for. */
function cube(span: number): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(span, span, span));
    mesh.updateMatrixWorld(true);

    return mesh;
}

describe("drawnBounds", () => {
    it("measures the meshes that are drawn", () => {
        const root = new THREE.Object3D();
        root.add(cube(10));

        const box = drawnBounds(root, () => true);

        assert.equal(box.isEmpty(), false);
        assert.equal(box.max.x - box.min.x, 10);
    });

    /**
     * The defect this exists for.
     *
     * A weapon's firing arc is a `LineSegments` cone parented under the model, and it is sized by a
     * gameplay stat rather than by the hull - on the Star Destroyer it spans 2000 x 6928 x 2801
     * against a hull of a few hundred units. `Box3.setFromObject` swallowed it whole, so pressing a
     * camera preset framed the weapon range and put the ship 27 times further away than the view it
     * replaced.
     */
    it("ignores an overlay that is not a mesh", () => {
        const root = new THREE.Object3D();
        root.add(cube(10));

        const arc = new THREE.LineSegments(
            new THREE.BoxGeometry(7000, 7000, 7000),
        );
        arc.updateMatrixWorld(true);
        root.add(arc);

        assert.equal(
            drawnBounds(root, () => true).max.x -
                drawnBounds(root, () => true).min.x,
            10,
        );
    });

    /**
     * Framing fits what you can SEE. Hidden detail levels, the damage variants that are not
     * selected, collision hulls and shadow volumes are all in the graph and all larger than nothing.
     */
    it("ignores a mesh the caller says is not drawn", () => {
        const root = new THREE.Object3D();
        const small = cube(10);
        const huge = cube(900);
        root.add(small, huge);

        const box = drawnBounds(root, (mesh) => mesh === small);

        assert.equal(box.max.x - box.min.x, 10);
    });

    it("is empty when nothing is drawn", () => {
        const root = new THREE.Object3D();
        root.add(cube(10));

        assert.equal(drawnBounds(root, () => false).isEmpty(), true);
    });

    it("takes world transforms into account", () => {
        const root = new THREE.Object3D();
        const moved = cube(2);
        moved.position.set(100, 0, 0);
        root.add(moved);
        root.updateMatrixWorld(true);

        const box = drawnBounds(root, () => true);

        assert.equal(box.min.x, 99);
        assert.equal(box.max.x, 101);
    });

    /**
     * A skinned mesh is drawn where its bones put it, and its file holds it in the pose it was bound
     * in. Measured on the AT-AT, whose hull is skinned and whose root bone stands it upright: read
     * from the file the box lay on its back, 103 units along the ground and 119 into it, and the
     * camera aimed 18 units under the ground in front of the walker.
     */
    it("measures a skinned mesh where its bones stand it", () => {
        const root = new THREE.Object3D();
        const bone = new THREE.Bone();
        const geometry = new THREE.BoxGeometry(2, 2, 10);
        // Ten units long from the bone, along the file's Z.
        geometry.translate(0, 0, 5);
        const count = geometry.getAttribute("position").count;
        geometry.setAttribute(
            "skinIndex",
            new THREE.Uint16BufferAttribute(new Array(count * 4).fill(0), 4),
        );
        geometry.setAttribute(
            "skinWeight",
            new THREE.Float32BufferAttribute(
                Array.from({ length: count * 4 }, (_, i) =>
                    i % 4 === 0 ? 1 : 0,
                ),
                4,
            ),
        );
        const mesh = new THREE.SkinnedMesh(geometry);
        root.add(bone, mesh);
        root.updateMatrixWorld(true);
        mesh.bind(new THREE.Skeleton([bone]));

        // The bone stands the mesh up: the file's Z is the world's Y.
        bone.rotation.x = -Math.PI / 2;
        root.updateMatrixWorld(true);

        const box = drawnBounds(root, () => true);

        assert.ok(Math.abs(box.min.y) < 1e-6, `it starts at ${box.min.y}`);
        assert.ok(Math.abs(box.max.y - 10) < 1e-6, `it ends at ${box.max.y}`);
        assert.ok(
            Math.abs(box.max.z - box.min.z - 2) < 1e-6,
            `it is ${box.max.z - box.min.z} deep`,
        );
    });

    /**
     * A geometry with a NaN vertex would otherwise poison the whole box, and the sphere taken from
     * it comes out NaN - which the caller reads as "no size at all" and frames a one-unit ball.
     */
    it("skips a geometry whose bounds are not finite", () => {
        const root = new THREE.Object3D();
        root.add(cube(10));

        const broken = new THREE.Mesh(new THREE.BufferGeometry());
        broken.geometry.setAttribute(
            "position",
            new THREE.BufferAttribute(new Float32Array([NaN, NaN, NaN]), 3),
        );
        broken.updateMatrixWorld(true);
        root.add(broken);

        const box = drawnBounds(root, () => true);

        assert.equal(box.max.x - box.min.x, 10);
    });

    /**
     * An overlay MESH, which the mesh test alone cannot catch: a firing-arc cone and a turret knob
     * are both `THREE.Mesh`, both hang inside the model on a bone, and both are drawn. Measured on
     * the Gargantuan with its arcs on: the framing radius went from 99 to 508.
     */
    it("prunes a whole subtree the caller marks as not the model", () => {
        const root = new THREE.Object3D();
        root.add(cube(10));

        const overlay = new THREE.Object3D();
        const cone = cube(1000);
        overlay.add(cone);
        root.add(overlay);
        root.updateMatrixWorld(true);

        const box = drawnBounds(
            root,
            () => true,
            (node) => node === overlay,
        );

        assert.equal(
            box.max.x - box.min.x,
            10,
            "the pruned subtree - and its children - are skipped",
        );
    });

    it("measures everything when no prune is given, as before", () => {
        const root = new THREE.Object3D();
        const overlay = new THREE.Object3D();
        overlay.add(cube(1000));
        root.add(cube(10), overlay);
        root.updateMatrixWorld(true);

        assert.equal(drawnBounds(root, () => true).max.x, 500);
    });
});

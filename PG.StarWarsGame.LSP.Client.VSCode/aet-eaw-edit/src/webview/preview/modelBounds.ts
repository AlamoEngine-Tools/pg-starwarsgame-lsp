// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// How big the model on screen actually is.
//
// `Box3.setFromObject` is the obvious answer and the wrong one: it measures EVERYTHING under the
// node, drawn or not, mesh or not. Three separate things live under the model root that are not the
// model -
//
//   - firing-arc cones, sized by a weapon's range rather than by the hull. The Star Destroyer's span
//     2000 x 6928 x 2801 against a hull of a few hundred units, and they are built whether or not
//     they are shown. Pressing a camera preset framed the weapon range and put the ship 27 times
//     further away than the view it replaced, which is the defect this file exists for.
//   - the detail and damage levels that are not selected, which are in the graph and hidden.
//   - collision hulls and shadow volumes, gated off by their shader archetype.
//
// So: only meshes, and only the ones the caller says are on screen.
//
// And a mesh's own box is the wrong answer for a SKINNED one. Its geometry is held in the pose it was
// bound in and its bones put it somewhere else: the file's models stand along Z, and the root bone
// is what stands them upright. Measured on the AT-AT, whose hull is skinned: read from the geometry
// its box lay on its back and the camera aimed 18 units under the ground in front of the walker. A
// skinned mesh is measured vertex by vertex where its bones stand it. Nothing asks for these bounds
// every frame.

import * as THREE from "three";

import { type MaterialExtras, resolveMaterial } from "./materials";

/** A mesh the exporter marked as a shadow volume, rather than part of the model's own shape. */
export function isShadowVolume(mesh: THREE.Mesh): boolean {
    const extras = (mesh.userData.alamo ?? {}) as MaterialExtras;

    return resolveMaterial(extras).archetype === "shadow-volume";
}

/**
 * A box around the drawn meshes under a root, in world space.
 *
 * Empty when nothing qualifies - the caller decides what to do with that, because "no geometry yet"
 * and "everything is hidden" want different answers and neither is this function's business.
 */
export function drawnBounds(
    root: THREE.Object3D,
    isDrawn: (mesh: THREE.Mesh) => boolean,
    prune: (node: THREE.Object3D) => boolean = () => false,
): THREE.Box3 {
    const box = new THREE.Box3();
    const corner = new THREE.Vector3();

    root.updateWorldMatrix(false, true);

    // A manual walk rather than `traverse`, because an overlay has to be skipped WITH its children:
    // a turret knob is a mesh inside an anchor, and a fire-arc cone carries its outline. The mesh
    // test below keeps lines out, but a firing arc and a knob are meshes too, drawn, and hung inside
    // the model on bones - so they need pruning by what they ARE, not by their type.
    const visit = (node: THREE.Object3D): void => {
        if (prune(node)) {
            return;
        }

        measure(node);

        for (const child of node.children) {
            visit(child);
        }
    };

    const measure = (node: THREE.Object3D): void => {
        // `instanceof Mesh` is doing real work here: LineSegments and Points are Object3Ds with
        // geometry, so anything that merely checks for a `geometry` property lets the overlays in.
        if (!(node instanceof THREE.Mesh) || !isDrawn(node)) {
            return;
        }

        if (isPosedBySkin(node)) {
            measureSkinned(node, box, corner);

            return;
        }

        const geometry = node.geometry;
        if (geometry.boundingBox === null) {
            geometry.computeBoundingBox();
        }

        const local = geometry.boundingBox;
        // A NaN vertex would spread through the box and out into the sphere, where the caller reads
        // the NaN radius as no size at all and frames a one-unit ball around the origin.
        if (
            local === null ||
            !isFinite(
                local.min.x +
                    local.min.y +
                    local.min.z +
                    local.max.x +
                    local.max.y +
                    local.max.z,
            )
        ) {
            return;
        }

        for (let i = 0; i < 8; i++) {
            corner
                .set(
                    (i & 1) === 0 ? local.min.x : local.max.x,
                    (i & 2) === 0 ? local.min.y : local.max.y,
                    (i & 4) === 0 ? local.min.z : local.max.z,
                )
                .applyMatrix4(node.matrixWorld);

            box.expandByPoint(corner);
        }
    };

    visit(root);

    return box;
}

/** Whether a mesh is one its bones place: skinned, bound, and carrying the weights that say how. */
function isPosedBySkin(mesh: THREE.Mesh): mesh is THREE.SkinnedMesh {
    return (
        mesh instanceof THREE.SkinnedMesh &&
        (mesh.skeleton as THREE.Skeleton | undefined) !== undefined &&
        mesh.geometry.getAttribute("skinIndex") !== undefined &&
        mesh.geometry.getAttribute("skinWeight") !== undefined
    );
}

/**
 * Grows a box by a skinned mesh as its bones stand it now.
 *
 * A vertex that is not finite is left out, as a geometry whose box is not finite is: one NaN would
 * spread through the box and out into the sphere taken from it.
 */
function measureSkinned(
    mesh: THREE.SkinnedMesh,
    box: THREE.Box3,
    vertex: THREE.Vector3,
): void {
    // Its own update, which the walk above does not run: it is what keeps the inverse of an attached
    // mesh's bind matrix in step with where the mesh stands.
    mesh.updateMatrixWorld(true);

    const count = mesh.geometry.getAttribute("position")?.count ?? 0;

    for (let i = 0; i < count; i++) {
        mesh.getVertexPosition(i, vertex).applyMatrix4(mesh.matrixWorld);

        if (isFinite(vertex.x + vertex.y + vertex.z)) {
            box.expandByPoint(vertex);
        }
    }
}

/**
 * How many triangles one geometry draws.
 *
 * An indexed geometry draws its INDEX buffer, not its vertices - reading the vertex count would
 * under-report every shipped mesh, all of which are indexed.
 */
export function triangleCount(geometry: THREE.BufferGeometry): number {
    const vertices = geometry.getAttribute("position")?.count ?? 0;

    return Math.floor((geometry.getIndex()?.count ?? vertices) / 3);
}

/**
 * The root of something this viewport DRAWS OVER the model - a firing arc, a turret handle - rather
 * than part of it.
 *
 * One flag for every overlay, checked everywhere the model is walked or measured: the mesh walk the
 * tree, the stats, the shader rebuild, the wireframe and the tint go through, plus the framing sphere
 * and the subject span. Both kinds of overlay hang INSIDE the model on bones, and both are meshes, so
 * neither a type test nor scoping to the part roots keeps them out - the same trap the particle
 * systems fell into first.
 *
 * Measured on the Gargantuan with both showing, before this: 24 overlay meshes walked as geometry,
 * 24 phantom tree rows, shader coverage counting 35 meshes where the model has 11, the knob handed a
 * model material on a shader rebuild and swept by the wireframe, the span five times the hull's and
 * the camera framing five times too far.
 */
export function isOverlay(node: THREE.Object3D): boolean {
    return node.userData.aetOverlay === true;
}

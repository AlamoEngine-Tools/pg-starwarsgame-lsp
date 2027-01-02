// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import * as THREE from "three";

import { type LoadedPart } from "./loadedPart";
import { axisRange, TURRET_AT_REST, type TurretHandle } from "./turretHandles";
import { type TurretHost, TurretRig } from "./turretRig";
import { standInContext } from "./viewportContext.testing";

/** A part whose one turret bone hangs under a mount, the way a hull carries one. */
function turretPart(): {
    part: LoadedPart;
    mount: THREE.Object3D;
    turret: THREE.Object3D;
} {
    const root = new THREE.Group();
    const mount = new THREE.Object3D();
    const turret = new THREE.Object3D();
    root.add(mount);
    mount.add(turret);
    return {
        part: {
            id: "p",
            root,
            bones: new Map([["turret", turret]]),
            bonesByIndex: new Map(),
            subjectId: "subject",
        },
        mount,
        turret,
    };
}

/**
 * A rig over a stand-in viewport holding the parts given, and the file's pose the animation layer
 * snapshotted for them. Nothing here projects or draws an arc.
 */
function rigWith(
    parts: ReadonlyMap<string, LoadedPart>,
    filePose: ReadonlyMap<
        THREE.Object3D,
        { quaternion: THREE.Quaternion }
    > = new Map(),
): TurretRig {
    const context = standInContext({
        camera: new THREE.PerspectiveCamera(),
        canvas: null,
        modelRoot: new THREE.Group(),
        parts,
        cameraRig: { modelSpan: () => 10 },
        assembly: { fireBoneAttachment: () => null },
        animation: { active: { restPose: filePose } },
        modelScale: 1,
    });
    const host = {
        onTurretAimed: null,
    } as unknown as TurretHost;
    return new TurretRig(context, host);
}

const handle: TurretHandle = {
    id: "weapon:turret",
    partId: "p",
    turretBone: "Turret",
    barrelBone: null,
    yaw: axisRange("yaw", 90),
    pitch: axisRange("pitch", 30),
};

const overlaysUnder = (node: THREE.Object3D): number =>
    node.children.filter((child) => child.userData.aetOverlay === true).length;

/** The handle anchors hanging under a node, which is where a handle's visibility is set. */
const anchorsUnder = (node: THREE.Object3D): THREE.Object3D[] =>
    node.children.filter((child) => child.userData.aetOverlay === true);

/**
 * Turrets in front of a real camera, for hover: each a bone under a mount with a 4-unit box mesh, at the
 * position given. The camera stands 30 units out on +Z looking at the origin; the canvas is 100 px square.
 * The whole model is drawn at `modelScale`, and `span` is what the camera rig measures it at, in the world.
 */
function hoverRig(
    turrets: { name: string; at: [number, number, number] }[],
    modelScale = 1,
    span: () => number = () => 10,
): {
    rig: TurretRig;
    part: LoadedPart;
    mounts: Map<string, THREE.Object3D>;
    handles: TurretHandle[];
    camera: THREE.PerspectiveCamera;
    canvas: { style: { cursor: string } };
} {
    const root = new THREE.Group();
    const bones = new Map<string, THREE.Object3D>();
    const mounts = new Map<string, THREE.Object3D>();
    for (const turret of turrets) {
        const mount = new THREE.Object3D();
        mount.position.set(...turret.at);
        const bone = new THREE.Object3D();
        bone.name = turret.name;
        bone.add(
            new THREE.Mesh(
                new THREE.BoxGeometry(4, 4, 4),
                new THREE.MeshBasicMaterial(),
            ),
        );
        mount.add(bone);
        root.add(mount);
        bones.set(turret.name.toLowerCase(), bone);
        mounts.set(turret.name, mount);
    }
    root.scale.setScalar(modelScale);
    root.updateMatrixWorld(true);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
    camera.position.set(0, 0, 30);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    const canvas = {
        getBoundingClientRect: () => ({
            left: 0,
            top: 0,
            width: 100,
            height: 100,
        }),
        setPointerCapture: () => undefined,
        style: { cursor: "" },
    };
    const part: LoadedPart = {
        id: "p",
        root,
        bones,
        bonesByIndex: new Map(),
        subjectId: "subject",
    };
    const context = standInContext({
        camera,
        canvas,
        modelRoot: root,
        parts: new Map([["p", part]]),
        cameraRig: { modelSpan: span },
        levels: { drawn: () => true },
        animation: { active: { restPose: new Map() } },
        modelScale,
    });
    const rig = new TurretRig(context, { onTurretAimed: null });
    const handles = turrets.map((turret) => ({
        ...handle,
        id: `weapon:${turret.name}`,
        turretBone: turret.name,
    }));
    return { rig, part, mounts, handles, camera, canvas };
}

/** A pointer at canvas pixel (x, y). */
const pointerAt = (x: number, y: number): PointerEvent =>
    ({
        clientX: x,
        clientY: y,
        pointerId: 1,
        preventDefault: () => undefined,
        stopImmediatePropagation: () => undefined,
    }) as unknown as PointerEvent;

/** Where a handle's yaw knob is drawn on the 100 px canvas. */
function knobPixel(
    mount: THREE.Object3D,
    camera: THREE.PerspectiveCamera,
): { x: number; y: number } {
    mount.updateMatrixWorld(true);
    let knob: THREE.Object3D | undefined;
    anchorsUnder(mount)[0].traverse((node) => {
        if (node instanceof THREE.Mesh && knob === undefined) {
            knob = node;
        }
    });
    const at = knob!.getWorldPosition(new THREE.Vector3()).project(camera);
    return { x: (at.x * 0.5 + 0.5) * 100, y: (-at.y * 0.5 + 0.5) * 100 };
}

/** How far a handle's yaw knob stands from its turret, in the world. */
function knobOut(mount: THREE.Object3D): number {
    mount.updateMatrixWorld(true);
    let knob: THREE.Object3D | undefined;
    anchorsUnder(mount)[0].traverse((node) => {
        if (node instanceof THREE.Mesh && knob === undefined) {
            knob = node;
        }
    });

    return knob!
        .getWorldPosition(new THREE.Vector3())
        .distanceTo(mount.getWorldPosition(new THREE.Vector3()));
}

/** The radius a handle's yaw knob is drawn with, in the world. */
function knobSize(mount: THREE.Object3D): number {
    mount.updateMatrixWorld(true);
    const knob = knobOf(anchorsUnder(mount)[0]) as THREE.Mesh;
    knob.geometry.computeBoundingSphere();

    return (
        knob.geometry.boundingSphere!.radius *
        knob.getWorldScale(new THREE.Vector3()).x
    );
}

/** The knob of the handle that hangs on an anchor. */
function knobOf(anchor: THREE.Object3D): THREE.Object3D {
    let knob: THREE.Object3D | undefined;
    anchor.traverse((node) => {
        if (node instanceof THREE.Mesh && knob === undefined) {
            knob = node;
        }
    });

    return knob!;
}

/** The colours the handle on an anchor is drawn in: its track's and its knob's. */
function lookOf(anchor: THREE.Object3D): {
    track: THREE.Color;
    knob: THREE.Color;
} {
    const track = anchor.children[0] as THREE.LineSegments;
    const knob = knobOf(anchor) as THREE.Mesh;

    return {
        track: (track.material as THREE.LineBasicMaterial).color,
        knob: (knob.material as THREE.MeshBasicMaterial).color,
    };
}

const led = (colour: THREE.Color): "red" | "green" | "blue" =>
    colour.r > colour.g && colour.r > colour.b
        ? "red"
        : colour.g > colour.b
          ? "green"
          : "blue";

describe("TurretRig", () => {
    it("aims a turret at rest until it is turned by hand", () => {
        const rig = rigWith(new Map());

        assert.deepEqual(rig.turretAim("weapon:turret"), TURRET_AT_REST);
    });

    it("turns a turret bone to the rest angle the XML declares", () => {
        const { part, turret } = turretPart();
        const rig = rigWith(new Map([["p", part]]));

        rig.setTurretRestAngles([
            {
                partId: "p",
                turretBone: "Turret",
                barrelBone: null,
                rest: { yaw: 90, pitch: 0 },
            },
        ]);

        // A quarter turn, whichever way round the traverse axis is signed.
        const angle = 2 * Math.acos(Math.min(1, Math.abs(turret.quaternion.w)));
        assert.ok(Math.abs(angle - Math.PI / 2) < 1e-6, `turned by ${angle}`);
    });

    it("hangs a yaw and a pitch track beside a handled turret and takes them off with the handle", () => {
        const { part, mount } = turretPart();
        const rig = rigWith(new Map([["p", part]]));

        rig.setTurretHandles([handle]);
        assert.equal(overlaysUnder(mount), 2);

        rig.setTurretHandles([]);
        assert.equal(overlaysUnder(mount), 0);
    });

    it("builds no handle for a turret bone the part does not have", () => {
        const { part, mount } = turretPart();
        const rig = rigWith(new Map([["p", part]]));

        rig.setTurretHandles([{ ...handle, turretBone: "Missing" }]);
        assert.equal(overlaysUnder(mount), 0);
    });

    it("says whether the arcs are shown", () => {
        const rig = rigWith(new Map());

        rig.setFireArcsVisible(true);
        assert.equal(rig.arcsShown, true);
        rig.setFireArcsVisible(false);
        assert.equal(rig.arcsShown, false);
    });

    it("hides the arcs from a shot without annotations, and puts them back", () => {
        const rig = rigWith(new Map());
        rig.setFireArcsVisible(true);

        const restore = rig.stageForCapture({
            width: 64,
            height: 64,
            background: null,
            grid: false,
            floor: true,
            particles: false,
            annotations: false,
        });
        assert.equal(rig.arcsShown, false);

        restore();
        assert.equal(rig.arcsShown, true);
    });

    it("turns a turret back to its rest angle after a clip put the file's pose back", () => {
        const { part, turret } = turretPart();
        const rig = rigWith(new Map([["p", part]]));
        rig.setTurretRestAngles([
            {
                partId: "p",
                turretBone: "Turret",
                barrelBone: null,
                rest: { yaw: 90, pitch: 0 },
            },
        ]);

        // What `AnimationRig.resetPose` does to every bone it snapshotted at load.
        turret.quaternion.identity();
        rig.reposeTurrets();

        const angle = 2 * Math.acos(Math.min(1, Math.abs(turret.quaternion.w)));
        assert.ok(Math.abs(angle - Math.PI / 2) < 1e-6, `turned by ${angle}`);
    });

    it("turns a turret on top of the pose a clip gives its bone, every frame, without piling up", () => {
        const { part, mount, turret } = turretPart();
        const rig = rigWith(new Map([["p", part]]));
        rig.setTurretHandles([handle]);
        rig.setTurretRestAngles([
            {
                partId: "p",
                turretBone: "Turret",
                barrelBone: null,
                rest: { yaw: 90, pitch: 0 },
            },
        ]);
        const clipPose = new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(1, 0, 0),
            Math.PI / 6,
        );
        const turn = new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(0, 0, 1),
            Math.PI / 2,
        );
        const expected = clipPose.clone().multiply(turn);

        // What the mixer does to a keyed bone: writes the clip's pose outright, every frame.
        for (let frame = 0; frame < 3; frame++) {
            rig.composeOnClip(() => turret.quaternion.copy(clipPose));
            assert.ok(
                turret.quaternion.angleTo(expected) < 1e-6,
                `frame ${frame} off by ${turret.quaternion.angleTo(expected)}`,
            );
        }

        // The tracks are measured from the clip's pose of the bone, so they move with it.
        rig.placeTurretAnchors();
        const yawTrack = anchorsUnder(mount)[0];
        assert.ok(
            yawTrack.quaternion.angleTo(clipPose) < 1e-6,
            `track off by ${yawTrack.quaternion.angleTo(clipPose)}`,
        );
    });

    it("keeps a turret's turn on a bone the clip does not key, without piling it up", () => {
        const { part, turret } = turretPart();
        const rig = rigWith(new Map([["p", part]]));
        rig.setTurretRestAngles([
            {
                partId: "p",
                turretBone: "Turret",
                barrelBone: null,
                rest: { yaw: 90, pitch: 0 },
            },
        ]);

        rig.composeOnClip(() => undefined);
        rig.composeOnClip(() => undefined);

        const angle = 2 * Math.acos(Math.min(1, Math.abs(turret.quaternion.w)));
        assert.ok(Math.abs(angle - Math.PI / 2) < 1e-6, `turned by ${angle}`);
    });

    it("measures from the authored pose again once the clip has stopped", () => {
        const { part, turret } = turretPart();
        const rig = rigWith(new Map([["p", part]]));
        rig.setTurretRestAngles([
            {
                partId: "p",
                turretBone: "Turret",
                barrelBone: null,
                rest: { yaw: 90, pitch: 0 },
            },
        ]);
        rig.composeOnClip(() =>
            turret.quaternion.setFromAxisAngle(
                new THREE.Vector3(1, 0, 0),
                Math.PI / 6,
            ),
        );

        // What `AnimationRig.resetPose` does when the clip stops.
        turret.quaternion.identity();
        rig.reposeTurrets();

        const expected = new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(0, 0, 1),
            Math.PI / 2,
        );
        assert.ok(
            turret.quaternion.angleTo(expected) < 1e-6,
            `off by ${turret.quaternion.angleTo(expected)}`,
        );
    });

    it("keeps a turret's turn single when the subject is synced again while a clip runs", () => {
        const { part, turret } = turretPart();
        const filePose = new Map([
            [turret, { quaternion: turret.quaternion.clone() }],
        ]);
        const rig = rigWith(new Map([["p", part]]), filePose);
        const rests = [
            {
                partId: "p",
                turretBone: "Turret",
                barrelBone: null,
                rest: { yaw: 90, pitch: 0 },
            },
        ];
        rig.setTurretHandles([handle]);
        rig.setTurretRestAngles(rests);
        // A clip that does not key this turret.
        rig.composeOnClip(() => undefined);

        // What the preview's subject sync does when it runs again: a clip start resets the damage
        // state, which runs it while the clip plays.
        rig.setTurretSweep([]);
        rig.setTurretHandles([handle]);
        rig.setTurretRestAngles(rests);
        rig.composeOnClip(() => undefined);
        rig.composeOnClip(() => undefined);

        const angle = 2 * Math.acos(Math.min(1, Math.abs(turret.quaternion.w)));
        assert.ok(Math.abs(angle - Math.PI / 2) < 1e-6, `turned by ${angle}`);
    });

    it("turns a turret from the file's pose even when its bone is already turned", () => {
        const { part, turret } = turretPart();
        const filePose = new Map([
            [turret, { quaternion: new THREE.Quaternion() }],
        ]);
        const rig = rigWith(new Map([["p", part]]), filePose);
        // Left turned by something before the turret layer first poses it.
        turret.quaternion.setFromAxisAngle(
            new THREE.Vector3(0, 0, 1),
            Math.PI / 4,
        );

        rig.setTurretRestAngles([
            {
                partId: "p",
                turretBone: "Turret",
                barrelBone: null,
                rest: { yaw: 90, pitch: 0 },
            },
        ]);

        const angle = 2 * Math.acos(Math.min(1, Math.abs(turret.quaternion.w)));
        assert.ok(Math.abs(angle - Math.PI / 2) < 1e-6, `turned by ${angle}`);
    });

    it("shows a turret's handles while the pointer is over its meshes, and hides them when it leaves", () => {
        const { rig, mounts, handles } = hoverRig([
            { name: "Turret", at: [0, 0, 0] },
        ]);
        rig.setTurretHandles(handles);
        const anchors = anchorsUnder(mounts.get("Turret")!);
        assert.equal(anchors.length, 2);
        assert.deepEqual(
            anchors.map((a) => a.visible),
            [false, false],
        );

        rig.onPointerMove(pointerAt(50, 50));
        assert.deepEqual(
            anchors.map((a) => a.visible),
            [true, true],
        );

        rig.onPointerMove(pointerAt(2, 2));
        assert.deepEqual(
            anchors.map((a) => a.visible),
            [false, false],
        );
    });

    it("keeps a shown turret's handles drawn wherever the pointer is", () => {
        const { rig, mounts, handles } = hoverRig([
            { name: "Turret", at: [0, 0, 0] },
        ]);
        rig.setTurretHandles(handles, new Set([handles[0].id]));
        const anchors = anchorsUnder(mounts.get("Turret")!);

        assert.deepEqual(
            anchors.map((a) => a.visible),
            [true, true],
        );
        rig.onPointerMove(pointerAt(2, 2));
        assert.deepEqual(
            anchors.map((a) => a.visible),
            [true, true],
        );
    });

    it("gives two turrets under the pointer to the one nearest the camera", () => {
        const { rig, mounts, handles } = hoverRig([
            { name: "Far", at: [0, 0, 0] },
            { name: "Near", at: [0, 0, 8] },
        ]);
        rig.setTurretHandles(handles);

        rig.onPointerMove(pointerAt(50, 50));

        assert.equal(anchorsUnder(mounts.get("Near")!)[0].visible, true);
        assert.equal(anchorsUnder(mounts.get("Far")!)[0].visible, false);
    });

    it("keeps a hovered turret's handles while the pointer moves from the turret onto them", () => {
        const { rig, mounts, handles, camera } = hoverRig([
            { name: "Turret", at: [0, 0, 0] },
        ]);
        rig.setTurretHandles(handles);
        rig.onPointerMove(pointerAt(50, 50));
        const knob = knobPixel(mounts.get("Turret")!, camera);
        assert.ok(Math.abs(knob.x - 50) > 10, `knob at ${knob.x}`);

        rig.onPointerMove(pointerAt(knob.x, knob.y));

        assert.equal(anchorsUnder(mounts.get("Turret")!)[0].visible, true);
    });

    it("lets no knob be grabbed while its handles are not drawn", () => {
        const { rig, mounts, handles, camera } = hoverRig([
            { name: "Turret", at: [0, 0, 0] },
        ]);
        rig.setTurretHandles(handles);
        rig.onPointerMove(pointerAt(50, 50));
        const knob = knobPixel(mounts.get("Turret")!, camera);
        rig.onPointerMove(pointerAt(2, 2));

        assert.equal(rig.grabKnob(pointerAt(knob.x, knob.y)), false);
    });

    it("hides the handles from a shot without annotations, and puts them back", () => {
        const { rig, mounts, handles } = hoverRig([
            { name: "Turret", at: [0, 0, 0] },
        ]);
        rig.setTurretHandles(handles, new Set([handles[0].id]));
        const anchors = anchorsUnder(mounts.get("Turret")!);

        const restore = rig.stageForCapture({
            width: 64,
            height: 64,
            background: null,
            grid: false,
            floor: false,
            particles: false,
            annotations: false,
        });
        assert.deepEqual(
            anchors.map((a) => a.visible),
            [false, false],
        );

        restore();
        assert.deepEqual(
            anchors.map((a) => a.visible),
            [true, true],
        );
    });

    it("forgets the hovered turret when the pointer leaves the canvas", () => {
        const { rig, mounts, handles } = hoverRig([
            { name: "Turret", at: [0, 0, 0] },
        ]);
        rig.setTurretHandles(handles);
        rig.onPointerMove(pointerAt(50, 50));

        rig.onPointerLeave();

        assert.equal(anchorsUnder(mounts.get("Turret")!)[0].visible, false);
    });

    it("finds a skinned turret by the hull vertices its bone carries", () => {
        // Four of five turreted land units measured carry no mesh under the turret bone: the turret is
        // the part of a skinned hull weighted to it. Here a hull of two boxes - one weighted to the root
        // bone on the left of the screen, one to the turret bone on the right.
        const root = new THREE.Group();
        const hullBone = new THREE.Bone();
        const turretBone = new THREE.Bone();
        turretBone.name = "Turret";
        turretBone.position.set(6, 0, 0);
        hullBone.add(turretBone);
        root.add(hullBone);
        const left = new THREE.BoxGeometry(4, 4, 4).translate(-6, 0, 0);
        const right = new THREE.BoxGeometry(4, 4, 4).translate(6, 0, 0);
        const positions = [
            ...left.attributes.position.array,
            ...right.attributes.position.array,
        ];
        const count = positions.length / 3;
        const half = left.attributes.position.count;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute(
            "position",
            new THREE.Float32BufferAttribute(positions, 3),
        );
        geometry.setAttribute(
            "skinIndex",
            new THREE.Uint16BufferAttribute(
                Array.from({ length: count }, (_, i) => [
                    i < half ? 0 : 1,
                    0,
                    0,
                    0,
                ]).flat(),
                4,
            ),
        );
        geometry.setAttribute(
            "skinWeight",
            new THREE.Float32BufferAttribute(
                Array.from({ length: count }, () => [1, 0, 0, 0]).flat(),
                4,
            ),
        );
        const hull = new THREE.SkinnedMesh(
            geometry,
            new THREE.MeshBasicMaterial(),
        );
        root.add(hull);
        root.updateMatrixWorld(true);
        hull.bind(new THREE.Skeleton([hullBone, turretBone]));

        const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
        camera.position.set(0, 0, 30);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld(true);
        const context = standInContext({
            camera,
            canvas: {
                getBoundingClientRect: () => ({
                    left: 0,
                    top: 0,
                    width: 100,
                    height: 100,
                }),
                setPointerCapture: () => undefined,
                style: {},
            },
            modelRoot: root,
            parts: new Map([
                [
                    "p",
                    {
                        id: "p",
                        root,
                        bones: new Map<string, THREE.Object3D>([
                            ["turret", turretBone],
                        ]),
                        bonesByIndex: new Map(),
                        subjectId: "subject",
                    },
                ],
            ]),
            cameraRig: { modelSpan: () => 10 },
            levels: { drawn: () => true },
            animation: { active: { restPose: new Map() } },
            modelScale: 1,
        });
        const rig = new TurretRig(context, { onTurretAimed: null });
        rig.setTurretHandles([handle]);
        const anchors = anchorsUnder(hullBone);
        const turretOnScreen = new THREE.Vector3(6, 0, 0).project(camera);
        const x = (turretOnScreen.x * 0.5 + 0.5) * 100;

        rig.onPointerMove(pointerAt(x, 50));
        assert.equal(anchors[0].visible, true, `at ${x}`);

        rig.onPointerMove(pointerAt(100 - x, 50));
        assert.equal(anchors[0].visible, false, "over the hull's own half");
    });

    it("takes a knob anywhere inside its drawn size when the camera is close", () => {
        const { rig, mounts, handles, camera } = hoverRig([
            { name: "Turret", at: [0, 0, 0] },
        ]);
        rig.setTurretHandles(handles, new Set([handles[0].id]));
        // Up close to the yaw knob, so it is drawn far larger than the 14 px floor.
        let knob: THREE.Object3D | undefined;
        anchorsUnder(mounts.get("Turret")!)[0].traverse((node) => {
            if (node instanceof THREE.Mesh && knob === undefined) {
                knob = node;
            }
        });
        const at = knob!.getWorldPosition(new THREE.Vector3());
        // One unit off a knob 0.35 across its radius: 37 px of the 100 px canvas.
        camera.position.set(at.x, at.y, at.z + 1);
        camera.lookAt(at);
        camera.updateMatrixWorld(true);

        assert.equal(rig.grabKnob(pointerAt(50 + 25, 50)), true);
    });

    it("still takes a small knob from 14 px away", () => {
        const { rig, mounts, handles, camera } = hoverRig([
            { name: "Turret", at: [0, 0, 0] },
        ]);
        rig.setTurretHandles(handles, new Set([handles[0].id]));
        const knob = knobPixel(mounts.get("Turret")!, camera);

        assert.equal(rig.grabKnob(pointerAt(knob.x + 13, knob.y)), true);
        rig.onPointerUp();
        assert.equal(rig.grabKnob(pointerAt(knob.x + 30, knob.y)), false);
    });

    // Measured on a mod's Star Destroyer: turrets of 13 to 18 units on a hull 1,232 units across,
    // whose handles were drawn 74 units out. The 4-unit box here reaches the square root of 12 from
    // its bone.
    for (const modelScale of [1, 2]) {
        it(`draws a turret's handles around the turret at model scale ${modelScale}`, () => {
            const { rig, mounts, handles } = hoverRig(
                [{ name: "Turret", at: [5, 0, 0] }],
                modelScale,
            );
            rig.setTurretHandles(handles, new Set([handles[0].id]));
            const out = knobOut(mounts.get("Turret")!);

            assert.ok(
                Math.abs(out - 1.1 * Math.sqrt(12) * modelScale) < 1e-6,
                `the knob is ${out} from its turret`,
            );
        });
    }

    // The 4-unit box reaches the square root of 12 from its bone, so its track is 3.81 and eight
    // hundredths of it 0.305.
    it("leaves a knob at eight hundredths of its track on a model large enough for it", () => {
        const { rig, mounts, handles } = hoverRig(
            [{ name: "Turret", at: [0, 0, 0] }],
            1,
            () => 100,
        );
        rig.setTurretHandles(handles, new Set([handles[0].id]));
        const size = knobSize(mounts.get("Turret")!);

        assert.ok(
            Math.abs(size - 0.08 * 1.1 * Math.sqrt(12)) < 1e-6,
            `the knob's radius is ${size}`,
        );
    });

    // Measured on the SPMAT walker, whose turret bone carries most of it: knobs of 5.9 and 7.6
    // hundredths of the walker's span. Here the turret is most of a model 5 units across.
    it("holds a knob to 3.2 hundredths of the model's span, however large its track", () => {
        const { rig, mounts, handles } = hoverRig(
            [{ name: "Turret", at: [0, 0, 0] }],
            1,
            () => 5,
        );
        rig.setTurretHandles(handles, new Set([handles[0].id]));
        const size = knobSize(mounts.get("Turret")!);

        assert.ok(
            Math.abs(size - 0.032 * 5) < 1e-6,
            `the knob's radius is ${size}`,
        );
    });

    // The span is measured in the world and the track in the model's own units: a model drawn twice
    // as large has twice the span, and its knob twice the radius.
    it("holds a knob to the span of a model drawn at another scale", () => {
        const { rig, mounts, handles } = hoverRig(
            [{ name: "Turret", at: [0, 0, 0] }],
            2,
            () => 10,
        );
        rig.setTurretHandles(handles, new Set([handles[0].id]));
        const size = knobSize(mounts.get("Turret")!);

        assert.ok(
            Math.abs(size - 0.032 * 10) < 1e-6,
            `the knob's radius is ${size}`,
        );
    });

    // A turret's model can land before its hull and is the whole model for that moment, so the span
    // measured while its handle is built is its own. The hull's span is the one that counts.
    it("sizes a knob again once the model's span is measured anew", () => {
        let span = 5;
        const { rig, mounts, handles } = hoverRig(
            [{ name: "Turret", at: [0, 0, 0] }],
            1,
            () => span,
        );
        rig.setTurretHandles(handles, new Set([handles[0].id]));
        const mount = mounts.get("Turret")!;
        assert.ok(
            Math.abs(knobSize(mount) - 0.032 * 5) < 1e-6,
            `held to the turret's own span: ${knobSize(mount)}`,
        );

        span = 100;
        rig.placeTurretAnchors();

        assert.ok(
            Math.abs(knobSize(mount) - 0.08 * 1.1 * Math.sqrt(12)) < 1e-6,
            `the knob's radius is ${knobSize(mount)}`,
        );
    });

    // Measured on the AT-AT: the head its turret bone carries reaches 21 units, and the muzzle
    // flashes, ordinary meshes on bones the model file hides, reach 30. Sized by the flashes, the
    // track stood at twice the gun tips.
    it("sizes a turret's handles by the pieces the model file shows", () => {
        const { rig, part, mounts, handles } = hoverRig([
            { name: "Turret", at: [5, 0, 0] },
        ]);
        const mount = mounts.get("Turret")!;
        const bone = mount.children[0];
        const muzzle = new THREE.Object3D();
        muzzle.userData.alamoBoneHidden = true;
        muzzle.position.set(20, 0, 0);
        muzzle.add(
            new THREE.Mesh(
                new THREE.BoxGeometry(4, 4, 4),
                new THREE.MeshBasicMaterial(),
            ),
        );
        bone.add(muzzle);
        part.bonesByIndex.set(1, bone).set(2, muzzle);
        part.root.updateMatrixWorld(true);

        rig.setTurretHandles(handles, new Set([handles[0].id]));
        const out = knobOut(mount);

        assert.ok(
            Math.abs(out - 1.1 * Math.sqrt(12)) < 1e-6,
            `the knob is ${out} from its turret`,
        );
    });

    // The model's span is 10 here, so a turret taken for one that carries nothing would get the
    // floor of 6.
    it("sizes a turret whose file shows none of its pieces by all of them", () => {
        const { rig, mounts, handles } = hoverRig([
            { name: "Turret", at: [5, 0, 0] },
        ]);
        const mount = mounts.get("Turret")!;
        mount.children[0].children[0].userData.alamo = { alamoHidden: true };

        rig.setTurretHandles(handles, new Set([handles[0].id]));
        const out = knobOut(mount);

        assert.ok(
            Math.abs(out - 1.1 * Math.sqrt(12)) < 1e-6,
            `the knob is ${out} from its turret`,
        );
    });

    // Measured on the T4B tank: its barrel bone stands at a gun tip, 23 units from the turret bone
    // and beside its axis, and carries 11 units of its own. With the traverse track's size of 28
    // the elevation knob floated 28 units past the muzzle.
    it("sizes the elevation track by what the barrel bone carries, where the model has one", () => {
        const { rig, part, mounts, handles } = hoverRig([
            { name: "Turret", at: [5, 0, 0] },
        ]);
        const turret = mounts.get("Turret")!.children[0];
        const barrel = new THREE.Object3D();
        barrel.name = "Barrel";
        barrel.position.set(10, 6, 0);
        barrel.add(
            new THREE.Mesh(
                new THREE.BoxGeometry(4, 4, 4),
                new THREE.MeshBasicMaterial(),
            ),
        );
        turret.add(barrel);
        part.bones.set("barrel", barrel);
        part.root.updateMatrixWorld(true);

        rig.setTurretHandles(
            [{ ...handles[0], barrelBone: "Barrel" }],
            new Set([handles[0].id]),
        );
        turret.updateMatrixWorld(true);
        let knob: THREE.Object3D | undefined;
        anchorsUnder(turret)[0].traverse((node) => {
            if (node instanceof THREE.Mesh && knob === undefined) {
                knob = node;
            }
        });
        const out = knob!
            .getWorldPosition(new THREE.Vector3())
            .distanceTo(barrel.getWorldPosition(new THREE.Vector3()));

        assert.ok(
            Math.abs(out - 1.1 * Math.sqrt(12)) < 1e-6,
            `the elevation knob is ${out} from the barrel bone`,
        );
    });

    // Measured on the AT-AT, which turns and elevates on one bone: both tracks had one size and both
    // knobs stood on one point.
    it("keeps the elevation knob of a one-bone turret off its traverse knob", () => {
        const { rig, mounts, handles } = hoverRig([
            { name: "Turret", at: [0, 0, 0] },
        ]);
        rig.setTurretHandles(handles, new Set([handles[0].id]));
        const mount = mounts.get("Turret")!;
        mount.updateMatrixWorld(true);
        const [yaw, pitch] = anchorsUnder(mount).map((anchor) =>
            knobOf(anchor).getWorldPosition(new THREE.Vector3()),
        );

        assert.ok(
            Math.abs(yaw.distanceTo(pitch) - 0.3 * 1.1 * Math.sqrt(12)) < 1e-6,
            `the knobs are ${yaw.distanceTo(pitch)} apart`,
        );
    });

    // And there the traverse knob took every grab, so the turret could not be elevated by hand.
    it("takes the elevation knob of a one-bone turret where it is drawn", () => {
        const { rig, mounts, handles, camera } = hoverRig([
            { name: "Turret", at: [0, 0, 0] },
        ]);
        rig.setTurretHandles(handles, new Set([handles[0].id]));
        const mount = mounts.get("Turret")!;
        mount.updateMatrixWorld(true);
        const at = knobOf(anchorsUnder(mount)[1])
            .getWorldPosition(new THREE.Vector3())
            .project(camera);
        const x = (at.x * 0.5 + 0.5) * 100;
        const y = (-at.y * 0.5 + 0.5) * 100;

        assert.equal(rig.grabKnob(pointerAt(x, y)), true);
        rig.onPointerMove(pointerAt(x, y + 20));
        const aim = rig.turretAim(handles[0].id);

        // A drag down the screen elevates and does not traverse.
        assert.notEqual(aim.pitch, 0);
        assert.equal(aim.yaw, 0);
    });

    // Both tracks were one cyan, so nothing but its place told a turret's two knobs apart. A track
    // takes the colour of the axis it turns about, as the scene draws its axes: the up axis green,
    // the side axis red.
    it("draws the traverse track green and the elevation track red, each knob as its track", () => {
        const { rig, mounts, handles } = hoverRig([
            { name: "Turret", at: [0, 0, 0] },
        ]);
        rig.setTurretHandles(handles, new Set([handles[0].id]));
        const [yaw, pitch] = anchorsUnder(mounts.get("Turret")!).map(lookOf);

        assert.deepEqual([led(yaw.track), led(yaw.knob)], ["green", "green"]);
        assert.deepEqual([led(pitch.track), led(pitch.knob)], ["red", "red"]);
    });

    it("brightens the track under the pointer in its own colour, and leaves the other as it was", () => {
        const { rig, mounts, handles, camera } = hoverRig([
            { name: "Turret", at: [0, 0, 0] },
        ]);
        rig.setTurretHandles(handles, new Set([handles[0].id]));
        const mount = mounts.get("Turret")!;
        const sum = (colour: THREE.Color): number =>
            colour.r + colour.g + colour.b;
        const before = anchorsUnder(mount).map(
            (anchor) => lookOf(anchor).track,
        );
        const knob = knobPixel(mount, camera);

        rig.onPointerMove(pointerAt(knob.x, knob.y));
        const [yaw, pitch] = anchorsUnder(mount).map(
            (anchor) => lookOf(anchor).track,
        );

        assert.equal(led(yaw), "green");
        assert.ok(sum(yaw) > sum(before[0]), "the traverse track is brighter");
        assert.equal(pitch, before[1]);
    });

    // Measured on the Gargantuan: a barrel bone a little in front of the turret bone, and the two
    // knobs 0.07 of the traverse radius apart, cutting into each other.
    it("moves the elevation track out where a barrel bone's own size puts the knobs together", () => {
        const { rig, part, mounts, handles } = hoverRig([
            { name: "Turret", at: [5, 0, 0] },
        ]);
        const mount = mounts.get("Turret")!;
        const turret = mount.children[0];
        const barrel = new THREE.Object3D();
        barrel.name = "Barrel";
        barrel.position.set(1, 0, 0);
        barrel.add(
            new THREE.Mesh(
                new THREE.BoxGeometry(4, 4, 4),
                new THREE.MeshBasicMaterial(),
            ),
        );
        turret.add(barrel);
        part.bones.set("barrel", barrel);
        part.root.updateMatrixWorld(true);

        rig.setTurretHandles(
            [{ ...handles[0], barrelBone: "Barrel" }],
            new Set([handles[0].id]),
        );
        mount.updateMatrixWorld(true);
        const yaw = knobOf(anchorsUnder(mount)[0]).getWorldPosition(
            new THREE.Vector3(),
        );
        const pitch = knobOf(anchorsUnder(turret)[0]).getWorldPosition(
            new THREE.Vector3(),
        );

        // The turret bone carries both boxes: the barrel's far corner is the square root of 17 out.
        assert.ok(
            Math.abs(yaw.distanceTo(pitch) - 0.3 * 1.1 * Math.sqrt(17)) < 1e-6,
            `the knobs are ${yaw.distanceTo(pitch)} apart`,
        );
    });

    // The shadow pass hangs its own mesh beside each shadow volume, with none of the file's marks
    // on it: an extruded silhouette, larger than the turret it belongs to.
    it("leaves the shadow pass's meshes out of a turret's size", () => {
        const { rig, part, mounts, handles } = hoverRig([
            { name: "Turret", at: [5, 0, 0] },
        ]);
        const mount = mounts.get("Turret")!;
        const helper = new THREE.Mesh(
            new THREE.BoxGeometry(4, 4, 4),
            new THREE.MeshBasicMaterial(),
        );
        helper.userData.aetShadowVolume = true;
        helper.position.set(30, 0, 0);
        mount.children[0].add(helper);
        part.root.updateMatrixWorld(true);

        rig.setTurretHandles(handles, new Set([handles[0].id]));
        const out = knobOut(mount);

        assert.ok(
            Math.abs(out - 1.1 * Math.sqrt(12)) < 1e-6,
            `the knob is ${out} from its turret`,
        );
    });

    it("shows a grab cursor over a knob, grabbing while it is dragged, and none elsewhere", () => {
        const { rig, mounts, handles, camera, canvas } = hoverRig([
            { name: "Turret", at: [0, 0, 0] },
        ]);
        rig.setTurretHandles(handles, new Set([handles[0].id]));
        const knob = knobPixel(mounts.get("Turret")!, camera);

        rig.onPointerMove(pointerAt(knob.x, knob.y));
        assert.equal(canvas.style.cursor, "grab");

        rig.grabKnob(pointerAt(knob.x, knob.y));
        assert.equal(canvas.style.cursor, "grabbing");

        rig.onPointerUp();
        assert.equal(canvas.style.cursor, "grab");

        rig.onPointerMove(pointerAt(2, 2));
        assert.equal(canvas.style.cursor, "");
    });

    it("puts every turned turret back where the model authored it, and says so for each", () => {
        const { rig, mounts, handles, camera } = hoverRig([
            { name: "Left", at: [-6, 0, 0] },
            { name: "Right", at: [6, 0, 0] },
        ]);
        const told: [string, { yaw: number; pitch: number }][] = [];
        rig.setTurretHandles(handles, new Set(handles.map((one) => one.id)));
        (
            rig as unknown as { host: { onTurretAimed: unknown } }
        ).host.onTurretAimed = (
            id: string,
            aim: { yaw: number; pitch: number },
        ) => told.push([id, aim]);
        for (const name of ["Left", "Right"]) {
            const knob = knobPixel(mounts.get(name)!, camera);
            rig.grabKnob(pointerAt(knob.x, knob.y));
            rig.onPointerMove(pointerAt(knob.x + 20, knob.y));
            rig.onPointerUp();
        }
        assert.notDeepEqual(rig.turretAim(handles[0].id), TURRET_AT_REST);
        assert.notDeepEqual(rig.turretAim(handles[1].id), TURRET_AT_REST);
        told.length = 0;

        rig.resetAllTurretAims();

        assert.deepEqual(rig.turretAim(handles[0].id), TURRET_AT_REST);
        assert.deepEqual(rig.turretAim(handles[1].id), TURRET_AT_REST);
        assert.deepEqual(
            told.map(([id]) => id).sort(),
            handles.map((one) => one.id).sort(),
        );
    });

    it("picks a turret whose handles were built while its model was not yet on its hull", () => {
        // A turret model that lands before its hull waits outside the scene, and its handles can be
        // built then. Its mesh sits 6 units along X from its bone; the pick box has to be measured in
        // the bone's own space, which the scene's matrices say nothing about while it waits.
        const modelRoot = new THREE.Group();
        const partRoot = new THREE.Group();
        partRoot.rotation.x = -Math.PI / 2;
        const bone = new THREE.Object3D();
        bone.name = "Turret";
        const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(4, 4, 4),
            new THREE.MeshBasicMaterial(),
        );
        mesh.position.set(6, 0, 0);
        bone.add(mesh);
        partRoot.add(bone);
        const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
        camera.position.set(0, 0, 40);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld(true);
        const canvas = {
            getBoundingClientRect: () => ({
                left: 0,
                top: 0,
                width: 100,
                height: 100,
            }),
            setPointerCapture: () => undefined,
            style: { cursor: "" },
        };
        const rig = new TurretRig(
            standInContext({
                camera,
                canvas,
                modelRoot,
                parts: new Map([
                    [
                        "p",
                        {
                            id: "p",
                            root: partRoot,
                            bones: new Map([["turret", bone]]),
                            bonesByIndex: new Map(),
                            subjectId: "subject",
                        },
                    ],
                ]),
                cameraRig: { modelSpan: () => 10 },
                levels: { drawn: () => true },
                animation: { active: { restPose: new Map() } },
                modelScale: 1,
            }),
            { onTurretAimed: null },
        );

        rig.setTurretHandles([handle]);

        // The hull arrives and the model is hung on it.
        modelRoot.add(partRoot);
        modelRoot.updateMatrixWorld(true);

        const at = mesh.getWorldPosition(new THREE.Vector3()).project(camera);
        rig.onPointerMove(
            pointerAt((at.x * 0.5 + 0.5) * 100, (-at.y * 0.5 + 0.5) * 100),
        );

        assert.deepEqual(
            anchorsUnder(partRoot).map((a) => a.visible),
            [true, true],
            "the turret's mesh does not pick it",
        );
    });

    it("picks a SKINNED turret whose handles were built while its model was not yet on its hull", () => {
        // The Gargantuan's main turret: its rigid meshes are helpers the file hides, and what draws
        // is a mesh skinned to the turret bone, hanging at the model's root.
        const modelRoot = new THREE.Group();
        const partRoot = new THREE.Group();
        const bone = new THREE.Bone();
        bone.name = "Turret";
        partRoot.add(bone);
        const geometry = new THREE.BoxGeometry(4, 4, 4);
        geometry.translate(6, 0, 0);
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
        const skinned = new THREE.SkinnedMesh(
            geometry,
            new THREE.MeshBasicMaterial(),
        );
        partRoot.add(skinned);
        skinned.bind(new THREE.Skeleton([bone]));
        const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
        camera.position.set(0, 0, 40);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld(true);
        const rig = new TurretRig(
            standInContext({
                camera,
                canvas: {
                    getBoundingClientRect: () => ({
                        left: 0,
                        top: 0,
                        width: 100,
                        height: 100,
                    }),
                    setPointerCapture: () => undefined,
                    style: { cursor: "" },
                },
                modelRoot,
                parts: new Map([
                    [
                        "p",
                        {
                            id: "p",
                            root: partRoot,
                            bones: new Map([["turret", bone]]),
                            bonesByIndex: new Map(),
                            subjectId: "subject",
                        },
                    ],
                ]),
                cameraRig: { modelSpan: () => 10 },
                levels: { drawn: () => true },
                animation: { active: { restPose: new Map() } },
                modelScale: 1,
            }),
            { onTurretAimed: null },
        );

        rig.setTurretHandles([handle]);
        modelRoot.add(partRoot);
        modelRoot.updateMatrixWorld(true);

        const at = new THREE.Vector3(6, 0, 0).project(camera);
        rig.onPointerMove(
            pointerAt((at.x * 0.5 + 0.5) * 100, (-at.y * 0.5 + 0.5) * 100),
        );

        assert.deepEqual(
            anchorsUnder(partRoot).map((a) => a.visible),
            [true, true],
            "the skinned turret does not pick it",
        );
    });
});

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The clips that run beside the one the reader picked (#445): the clip it took over from, fading out
// under it, and an attack playing over both.
//
// Measured in the game. A switch with a blend time keeps the old clip running - at its own speed, looping
// or holding its end as it did - while the new one's weight rises linearly to 1; the place is mixed
// straight and the turn the short way round. An overlay takes over a bone's pose whole: no weight, no
// fade, every bone except those its file leaves alone. It is dropped in the update it reaches its
// second-to-last frame, and the clips under it have those bones back.
//
// The picked clip stays on the three.js mixer, which is what the scrubber drives. These are sampled off
// their keys instead, since the mixer holds one value per bone and here there are up to three.

import * as THREE from "three";

import { alamoNodeName } from "./skeleton";

/** How fast an attack plays over another clip. Measured in the game. */
export const OVERLAY_SPEED = 3;

/** How far into a blend a further switch starts a new one instead of going on with it. Measured. */
const RESTART_WEIGHT = 0.25;

/** Where a node sits under its parent. */
export interface NodePose {
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
    scale: THREE.Vector3;
}

export interface LayerOptions {
    /** Where it starts, in seconds of the clip. */
    time?: number;
    speed?: number;
    loops?: boolean;
    /** The bones it leaves to the clip under it, by the name the exporter wrote. */
    leaves?: ReadonlySet<string>;
}

type Interpolated = THREE.KeyframeTrack & {
    createInterpolant(result?: Float32Array): THREE.Interpolant;
};

/** The channels a clip can key, and how many numbers each holds. */
const CHANNELS = { position: 3, quaternion: 4, scale: 3 } as const;

/** The nodes a clip drives on a model, by the names its tracks bind to. */
export function drivenNodes(
    root: THREE.Object3D,
    clip: THREE.AnimationClip,
): Map<string, THREE.Object3D> {
    const wanted = new Set(
        clip.tracks.map(
            (track) =>
                THREE.PropertyBinding.parseTrackName(track.name).nodeName,
        ),
    );
    const found = new Map<string, THREE.Object3D>();
    root.traverse((node) => {
        // First wins, which is how the mixer binds them.
        if (wanted.has(node.name) && !found.has(node.name)) {
            found.set(node.name, node);
        }
    });
    return found;
}

/** One clip sampled on its own, at its own playhead. */
export class LayeredClip {
    time: number;
    private readonly speed: number;
    private readonly loops: boolean;
    private readonly channels: {
        target: THREE.Vector3 | THREE.Quaternion;
        interpolant: THREE.Interpolant;
    }[] = [];
    /** Every node it drives, at the pose of the last {@link sample}. */
    readonly poses = new Map<THREE.Object3D, NodePose>();

    constructor(
        root: THREE.Object3D,
        readonly clip: THREE.AnimationClip,
        options: LayerOptions = {},
    ) {
        this.time = options.time ?? 0;
        this.speed = options.speed ?? 1;
        this.loops = options.loops ?? false;

        const nodes = drivenNodes(root, clip);
        for (const track of clip.tracks) {
            const { nodeName, propertyName } =
                THREE.PropertyBinding.parseTrackName(track.name);
            const node = nodes.get(nodeName);
            if (
                node === undefined ||
                !(propertyName in CHANNELS) ||
                options.leaves?.has(alamoNodeName(node)) === true
            ) {
                continue;
            }

            let pose = this.poses.get(node);
            if (pose === undefined) {
                pose = poseOf(node);
                this.poses.set(node, pose);
            }
            const channel = propertyName as keyof typeof CHANNELS;
            this.channels.push({
                target: pose[channel],
                interpolant: (track as Interpolated).createInterpolant(
                    new Float32Array(CHANNELS[channel]),
                ),
            });
        }
    }

    /** Whether it has played through. A looping clip never has. */
    get done(): boolean {
        return !this.loops && this.time >= this.clip.duration;
    }

    advance(dt: number): void {
        const time = this.time + dt * this.speed;
        const end = this.clip.duration;
        this.time = this.loops && end > 0 ? time % end : Math.min(time, end);
    }

    /** Reads every pose off the keys, at the playhead. */
    sample(): void {
        for (const { target, interpolant } of this.channels) {
            target.fromArray(
                interpolant.evaluate(this.time) as unknown as number[],
            );
        }
    }
}

/** A clip fading out under the one that took over from it. */
export interface FadingClip {
    from: LayeredClip;
    /** Seconds since the switch. */
    elapsed: number;
    /** How long the switch takes. */
    seconds: number;
    /** Every node either clip drives. */
    nodes: ReadonlySet<THREE.Object3D>;
}

/**
 * The fade a switch starts.
 *
 * A switch that comes within the first quarter of another's blend goes on with that one: the same old
 * clip goes on fading out, for what is left of its time, under the newest. Later than that, the clip just
 * left is the one that fades.
 */
export function fadeOf(
    root: THREE.Object3D,
    left: LayeredClip,
    running: FadingClip | null,
    to: THREE.AnimationClip,
    seconds: number,
): FadingClip | null {
    if (!(seconds > 0)) {
        return null;
    }

    const goesOn =
        running !== null && running.elapsed / running.seconds <= RESTART_WEIGHT;
    const from = goesOn ? running.from : left;

    return {
        from,
        elapsed: goesOn ? running.elapsed : 0,
        seconds: goesOn ? running.seconds : seconds,
        nodes: new Set([
            ...from.poses.keys(),
            ...drivenNodes(root, to).values(),
        ]),
    };
}

/** A copy of where a node sits. */
export function poseOf(node: THREE.Object3D): NodePose {
    return {
        position: node.position.clone(),
        quaternion: node.quaternion.clone(),
        scale: node.scale.clone(),
    };
}

/** Puts a node at a pose. */
export function putAt(node: THREE.Object3D, pose: NodePose): void {
    node.position.copy(pose.position);
    node.quaternion.copy(pose.quaternion);
    node.scale.copy(pose.scale);
}

/** Mixes a node's own pose with the one it comes from: none of it at 1, all of it at 0. */
export function mixFrom(
    node: THREE.Object3D,
    from: NodePose,
    weight: number,
): void {
    node.position.lerpVectors(from.position, node.position, weight);
    node.scale.lerpVectors(from.scale, node.scale, weight);

    // A straight mix of the four numbers, normalised, as the game does it; the sign picks the short way.
    const a = from.quaternion;
    const b = node.quaternion;
    const sign = a.dot(b) < 0 ? -1 : 1;
    b.set(
        a.x + (sign * b.x - a.x) * weight,
        a.y + (sign * b.y - a.y) * weight,
        a.z + (sign * b.z - a.z) * weight,
        a.w + (sign * b.w - a.w) * weight,
    ).normalize();
}

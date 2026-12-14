// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The skeleton: bone names, label policy and the path to a bone.
//
// Pure on purpose. The viewport owns the geometry - where a joint lands on screen - and this owns
// every decision about it, so the decisions can be tested. The tree's rows are previewTree.ts's.

/** One bone, as read back off the loaded scene. */
export interface FlatBone {
    /** Position in the model's bone list, which is what the XML and the animation tracks index by. */
    index: number;
    /** The Alamo name, with the exporter's uniqueness suffix already stripped. */
    name: string;
    /** Index of the parent bone, or -1 for a root. */
    parent: number;
    /** Whether the model marks the bone visible. Hidden bones still exist and still anchor things. */
    visible: boolean;
}

/** Something attached to a bone. */
export interface BoneAttachment {
    kind: "mesh" | "hardpoint";
    label: string;
    /**
     * The mesh's own identity, for the visibility toggle. Meshes only.
     *
     * The three.js uuid rather than the name: an assembled unit carries the same turret model eight
     * times, so `<MeshName>#<index>` is shared between eight different meshes and a name-keyed
     * toggle switches all of them at once.
     */
    meshId?: string;
    /** Whether it is currently drawn, so the tree can show a checked box. */
    visible?: boolean;
}

/** How many bone labels the viewport draws. */
export type LabelMode = "none" | "selected" | "all";

/**
 * The exporter appends `#index` to every glTF node name, because shipped skeletons repeat names - a
 * Star Destroyer hull carries twenty bones called `p_hp_imperial_damage`. This recovers the name the
 * XML actually references.
 */
export function alamoBoneName(
    nodeName: string,
): { name: string; index: number } | null {
    const hash = nodeName.lastIndexOf("#");
    if (hash <= 0) {
        return null;
    }

    const index = Number.parseInt(nodeName.slice(hash + 1), 10);
    if (!Number.isInteger(index) || index < 0) {
        return null;
    }

    return { name: nodeName.slice(0, hash), index };
}

/**
 * The name the exporter wrote on a node, not the one three.js kept.
 *
 * three's glTF loader passes every node name through `PropertyBinding.sanitizeNodeName`, which
 * turns whitespace into `_` and deletes `[ ] . : /` - a dot is a path separator in an animation
 * track name, so it cannot stay in a node name. The original is kept in `userData.name`, and that
 * is the name the XML references: `Weap_Turbo_LS_03_170._FP01` showed in the tree as
 * `Weap_Turbo_LS_03_170_FP01`, an author copied it, and the server rightly said no such bone
 * exists (#265). Never written back onto the node, for the same reason the loader took it off.
 */
export function alamoNodeName(node: {
    name: string;
    userData: Record<string, unknown>;
}): string {
    const original = node.userData.name;
    return typeof original === "string" ? original : node.name;
}

/**
 * Which bones want a label in the viewport.
 *
 * Only the policy: the viewport still drops labels that would overlap on screen, which needs
 * projected positions and cannot be decided here.
 */
export function labelCandidates(
    bones: readonly FlatBone[],
    mode: LabelMode,
    selected: ReadonlySet<number>,
): Set<number> {
    if (mode === "none") {
        return new Set();
    }

    // A SET, because the panel selects several at once - two fire bones, a shift-run in the tree.
    // It took one index, so a selection of three was labelled once and the other two read as
    // unselected.
    if (mode === "selected") {
        return new Set(selected);
    }

    return new Set(bones.map((bone) => bone.index));
}

/** The chain from a root down to <paramref name="index" />, for revealing a selection. */
export function ancestorsOf(
    bones: readonly FlatBone[],
    index: number,
): number[] {
    const byIndex = new Map(bones.map((bone) => [bone.index, bone]));
    const chain: number[] = [];

    let current = byIndex.get(index)?.parent ?? -1;
    // Bounded by the bone count: a malformed file could otherwise describe a parent cycle and hang
    // the panel rather than the reader, which already rejects such files.
    while (current >= 0 && chain.length <= bones.length) {
        chain.unshift(current);
        current = byIndex.get(current)?.parent ?? -1;
    }

    return chain;
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

/** A node's place and size on the canvas. */
export interface Placed {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** How many passes chains of unplaced nodes get to resolve before the rest go to the centre. */
const PASSES = 6;

/**
 * Places the nodes no saved spot names - junctions, and events added since the layout was saved -
 * at the spot their placed neighbours give. Some connect only to OTHER unplaced nodes, so it runs
 * in passes until those chains resolve; what is left over, a cycle or an orphan, lands at the centre
 * of the graph - never (0,0), which would stretch the minimap's extent and leave an empty region to
 * pan to.
 *
 * @param placed Every node with a spot, which `put` adds to.
 * @param spotOf Where a node goes from its placed neighbours; null while none of them is placed.
 */
export function placeFromNeighbours<T extends { id: string }>(
    unplaced: readonly T[],
    placed: ReadonlyMap<string, Placed>,
    spotOf: (node: T) => { x: number; y: number } | null,
    put: (node: T, spot: { x: number; y: number }) => void,
): void {
    for (let pass = 0; pass < PASSES; pass++) {
        let changed = false;
        for (const node of unplaced) {
            if (placed.has(node.id)) {
                continue;
            }
            const spot = spotOf(node);
            if (spot) {
                put(node, spot);
                changed = true;
            }
        }
        if (!changed) {
            break;
        }
    }

    const left = unplaced.filter((node) => !placed.has(node.id));
    if (left.length === 0) {
        return;
    }
    let cx = 0;
    let cy = 0;
    let n = 0;
    for (const p of placed.values()) {
        cx += p.x + p.w / 2;
        cy += p.y + p.h / 2;
        n += 1;
    }
    const centre = { x: n ? cx / n : 0, y: n ? cy / n : 0 };
    for (const node of left) {
        put(node, centre);
    }
}

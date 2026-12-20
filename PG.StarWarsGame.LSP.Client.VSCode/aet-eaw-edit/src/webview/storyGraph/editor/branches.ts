// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Which branch a node or an edge belongs to.
//
// An event carries its own branch; a junction takes its owner's. The node glow, the edge stroke
// and the overview all colour by the answer.

import { StoryGraphNodeDto } from "../../../protocol";
import { andJunctionId } from "./constants";
import { type EditorCore } from "./core";

export function createBranches(core: EditorCore) {
    const { area, editor } = core;

    // Sankey-style branch glow: a node's own branch (events) or its owner event's (AND/OR
    // junctions inherit it, so the coloured strand stays unbroken across them). Resolved from the
    // dto set at build/patch time - see `stampBranchGlow` - and stamped onto `StoryNode.branchGlow`
    // so the node/connection views paint it without any editor lookup on the hot render path.
    const junctionOwnerId = (id: string): string | null =>
        andJunctionId.exec(id)?.[1] ??
        (id.endsWith("#or") ? id.slice(0, -"#or".length) : null);

    const branchOfNodeId = (
        id: string,
        branchByEvent: Map<string, string>,
    ): string | null => {
        if (branchByEvent.has(id)) {
            return branchByEvent.get(id)!;
        }
        const owner = junctionOwnerId(id);
        return owner ? (branchByEvent.get(owner) ?? null) : null;
    };

    /** The branch a prereq edge belongs to (its target's, source as fallback) - the glow colour key. */
    const edgeBranchFrom = (
        fromId: string,
        toId: string,
        kind: string,
        branchByEvent: Map<string, string>,
    ): string | null => {
        if (kind !== "Prereq") {
            return null;
        }
        return (
            branchOfNodeId(toId, branchByEvent) ??
            branchOfNodeId(fromId, branchByEvent)
        );
    };

    /** Event id -> branch, for a whole incoming graph - one build, reused for every node and edge. */
    const branchIndex = (nodes: StoryGraphNodeDto[]): Map<string, string> => {
        const map = new Map<string, string>();
        for (const dto of nodes) {
            if (dto.kind === "Event" && dto.branch) {
                map.set(dto.id, dto.branch);
            }
        }
        return map;
    };

    /** Stamps `branchGlow` on every live node (junctions included) from the incoming branch index. */
    const stampBranchGlow = (branchByEvent: Map<string, string>): void => {
        for (const node of editor.getNodes()) {
            const next = branchOfNodeId(node.id, branchByEvent);
            if (next !== node.branchGlow) {
                node.branchGlow = next;
                void area.update("node", node.id);
            }
        }
    };

    return { branchIndex, branchOfNodeId, edgeBranchFrom, stampBranchGlow };
}

export type Branches = ReturnType<typeof createBranches>;

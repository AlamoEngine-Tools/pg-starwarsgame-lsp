// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Small operations on single nodes that the rest of the editor shares: removing and measuring
// one, a junction's owner and sources, the layout and connection keys, a node's size in the
// model and its simulation paint.

import { StoryGraphNodeDto } from "../../../protocol";
import { battleKeyOfNode } from "../../../storyBattles";
import { boxNodeSize } from "../battleOrder";
import { andJunctionId } from "./constants";
import { type EditorCore } from "./core";
import { EVENT_NODE_WIDTH, StoryNode, estimateEventNodeHeight } from "./node";

export function createNodeOps(core: EditorCore) {
    const { area, editor, session, simBattles, simFireCounts, simMarks } = core;

    /**
     * rete's `editor.removeNode` only splices the node out of the node list - connections attached
     * to it stay in the editor and render as edges pointing at nothing (and `patch()` deliberately
     * never reconciles `local:` connections away). Every staging-node removal must go through here.
     */
    const removeNodeWithConnections = async (id: string): Promise<void> => {
        for (const connection of [...editor.getConnections()]) {
            if (connection.source === id || connection.target === id) {
                await editor.removeConnection(connection.id);
            }
        }
        await editor.removeNode(id);
    };

    /**
     * Re-applies a node's dto and pushes the recomputed size into the area. The size MUST go
     * through `area.resize`: auto-arrange stamped every node element with an INLINE width/height
     * style (AreaPlugin's node view does that on resize), and inline styles beat the styled
     * component's `$w`/`$h` classes - `applyDto` alone updates the node object while the DOM
     * keeps the stale size. `area.resize` also re-anchors the node's connections.
     */
    const remeasure = async (
        node: StoryNode,
        dto?: StoryGraphNodeDto,
    ): Promise<void> => {
        node.applyDto(dto ?? node.dto);
        await area.resize(node.id, node.width, node.height);
        await area.update("node", node.id);
    };

    /** The event a junction belongs to (AND junctions embed their owner in the id). */
    const junctionOwner = (
        junction: StoryNode,
    ): { owner: StoryNode; groupIndex: number } | null => {
        const match = andJunctionId.exec(junction.id);
        const owner = match ? editor.getNode(match[1]) : undefined;
        return owner?.dto.kind === "Event" && owner.dto.threadUri
            ? { owner, groupIndex: Number(match![2]) }
            : null;
    };

    /** The Event labels currently wired into a staging AND-junction's input, in connection order. */
    const stagingSources = (junctionId: string): string[] =>
        editor
            .getConnections()
            .filter((c) => c.target === junctionId)
            .map((c) => editor.getNode(c.source)?.dto.label)
            .filter((label): label is string => Boolean(label));

    // Keyed on the thread's URI, not its base name: two threads can share a file name, and the
    // server has to be able to re-derive this from the model - which it cannot do from a name the
    // webview shortened.
    const layoutKey = (dto: StoryGraphNodeDto): string =>
        `${dto.threadUri ?? ""} ${dto.label}`.toLowerCase();

    const connectionKey = (
        fromId: string,
        toId: string,
        kind: string,
    ): string => `${fromId}>${toId}|${kind}`;

    const average = (
        positions: { x: number; y: number }[],
    ): { x: number; y: number } => ({
        x: positions.reduce((sum, p) => sum + p.x, 0) / positions.length,
        y: positions.reduce((sum, p) => sum + p.y, 0) / positions.length,
    });
    const battleOf = (
        nodeId: string,
    ): { status: string; tick: number } | null => {
        const key = battleKeyOfNode(nodeId);
        const battle = key ? simBattles.get(key) : undefined;
        return battle ? { status: battle.status, tick: battle.tick } : null;
    };
    const decorateFromSim = (node: StoryNode): void => {
        node.simFireCount = simFireCounts.get(node.id) ?? 0;
        const mark = simMarks.get(node.id);
        node.simGate = mark?.gateLabel
            ? { label: mark.gateLabel, progress: mark.gateProgress ?? null }
            : null;
        node.simBreakpoint = core.simBreakpoints.has(node.id);
        node.simBattle =
            node.dto.kind === "TacticalPlot" ? battleOf(node.id) : null;
    };
    const reached = (dto: StoryGraphNodeDto): boolean =>
        dto.lifecycle === "Fired" || dto.lifecycle === "Armed";

    // A node's rete size, computed without mounting it (mirrors StoryNode.applyDto).
    const modelSizeFor = (dto: StoryGraphNodeDto): { w: number; h: number } => {
        if (
            dto.kind === "AndJunction" ||
            dto.kind === "OrJunction" ||
            dto.kind === "StagingAnd" ||
            dto.kind === "StagingOr"
        ) {
            return { w: 48, h: 48 };
        }
        if (dto.kind === "Event") {
            return {
                w: EVENT_NODE_WIDTH,
                h: estimateEventNodeHeight(session, dto),
            };
        }
        return boxNodeSize(dto);
    };

    return {
        average,
        battleOf,
        connectionKey,
        decorateFromSim,
        junctionOwner,
        layoutKey,
        modelSizeFor,
        reached,
        remeasure,
        removeNodeWithConnections,
        stagingSources,
    };
}

export type NodeOps = ReturnType<typeof createNodeOps>;

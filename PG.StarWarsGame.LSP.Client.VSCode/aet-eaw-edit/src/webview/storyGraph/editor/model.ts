// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The graph model: the geometry of every node, whether rete has it mounted or not.
//
// The minimap, the swimlanes and the saved layout read the model, so they stay whole once a
// large graph mounts only the nodes in view.

import * as l10n from "@vscode/l10n";
import {
    StoryGraphEdgeDto,
    StoryGraphNodeDto,
    StoryLayoutEntryDto,
} from "../../../protocol";
import { baseName } from "../baseName";
import {
    canReuseStoredLayout,
    layoutEntryKey,
    nodeLayoutKey,
} from "../layoutReuse";
import { type Branches } from "./branches";
import { andJunctionId } from "./constants";
import { type EditorCore } from "./core";
import { overviewToken } from "./node";
import { type NodeOps } from "./nodeOps";

export function createModel(
    core: EditorCore,
    branches: Branches,
    nodeOps: NodeOps,
) {
    const {
        area,
        container,
        editor,
        graphModel,
        pendingDropPositions,
        pendingJunctionPositions,
        session,
    } = core;
    const { branchIndex, branchOfNodeId } = branches;
    const { average, layoutKey, modelSizeFor } = nodeOps;

    const rebuildModel = (): void => {
        graphModel.clear();
        for (const node of editor.getNodes()) {
            const view = area.nodeViews.get(node.id);
            graphModel.set(node.id, {
                dto: node.dto,
                w: node.width,
                h: node.height,
                x: view?.position.x ?? 0,
                y: view?.position.y ?? 0,
                colorToken: overviewToken(session, node.dto, node.branchGlow),
            });
        }
    };

    // Bounding boxes (graph coords) of Event nodes grouped by thread or chapter - the swimlanes.
    // Reads the model, so it's complete even when only part of the graph is mounted.
    const computeGroupBounds = (
        by: "thread" | "chapter",
    ): {
        key: string;
        title: string;
        x: number;
        y: number;
        w: number;
        h: number;
    }[] => {
        const groups = new Map<
            string,
            {
                title: string;
                minX: number;
                minY: number;
                maxX: number;
                maxY: number;
            }
        >();
        for (const m of graphModel.values()) {
            if (m.dto.kind !== "Event") {
                continue;
            }
            let key: string;
            let title: string;
            if (by === "thread") {
                if (!m.dto.threadUri) {
                    continue;
                }
                key = m.dto.threadUri;
                title = baseName(m.dto.threadUri);
            } else {
                if (typeof m.dto.storyChapter !== "number") {
                    continue;
                }
                key = String(m.dto.storyChapter);
                title = l10n.t("Chapter {0}", m.dto.storyChapter);
            }
            const x0 = m.x,
                y0 = m.y,
                x1 = m.x + m.w,
                y1 = m.y + m.h;
            const g = groups.get(key);
            if (g) {
                g.minX = Math.min(g.minX, x0);
                g.minY = Math.min(g.minY, y0);
                g.maxX = Math.max(g.maxX, x1);
                g.maxY = Math.max(g.maxY, y1);
            } else {
                groups.set(key, {
                    title,
                    minX: x0,
                    minY: y0,
                    maxX: x1,
                    maxY: y1,
                });
            }
        }
        // About 20 px around the nodes, as the reference draws its groups.
        const pad = 20;
        return [...groups.entries()].map(([key, g]) => ({
            key,
            title: g.title,
            x: g.minX - pad,
            y: g.minY - pad,
            w: g.maxX - g.minX + pad * 2,
            h: g.maxY - g.minY + pad * 2,
        }));
    };

    const saveAllPositions = (): void => {
        // Every node the panel showed, not only the events: a battle graph is a third portals,
        // junctions and script states, and a saved arrangement that left them out re-placed them
        // on every open. An event is named by thread and event, anything else by its id.
        const entries: StoryLayoutEntryDto[] = [];
        for (const m of graphModel.values()) {
            if (m.dto.kind === "StagingAnd" || m.dto.kind === "StagingOr") {
                continue; // client-only, gone once its output reaches an event
            }
            entries.push(
                m.dto.kind === "Event"
                    ? {
                          threadUri: m.dto.threadUri ?? "",
                          eventName: m.dto.label,
                          x: m.x,
                          y: m.y,
                      }
                    : {
                          threadUri: "",
                          eventName: "",
                          nodeId: m.dto.id,
                          x: m.x,
                          y: m.y,
                      },
            );
        }
        if (entries.length) {
            session.bus.emit("layoutChanged", entries);
        }
    };

    /**
     * A sensible spot for a node the server introduced mid-session. Junctions (and any node with
     * several relevant edges, e.g. an AND-junction with many prereq sources) are placed at the
     * midpoint between the average position of their already-rendered sources and targets, rather
     * than beside whichever single neighbour happened to be first in the edge list - otherwise the
     * junction lands next to one arbitrary parent instead of between the events it actually joins.
     */
    const placeNewNode = (
        dto: StoryGraphNodeDto,
        edges: StoryGraphEdgeDto[],
    ): { x: number; y: number } => {
        const sources: { x: number; y: number }[] = [];
        const targets: { x: number; y: number }[] = [];
        for (const edge of edges) {
            if (edge.toId === dto.id) {
                const view = area.nodeViews.get(edge.fromId);
                if (view) {
                    sources.push(view.position);
                }
            } else if (edge.fromId === dto.id) {
                const view = area.nodeViews.get(edge.toId);
                if (view) {
                    targets.push(view.position);
                }
            }
        }
        if (sources.length && targets.length) {
            const s = average(sources);
            const t = average(targets);
            return { x: (s.x + t.x) / 2, y: (s.y + t.y) / 2 };
        }
        if (sources.length) {
            const s = average(sources);
            return { x: s.x + 220, y: s.y };
        }
        if (targets.length) {
            const t = average(targets);
            return { x: t.x - 220, y: t.y };
        }
        const { k, x, y } = area.area.transform;
        const rect = container.getBoundingClientRect();
        return { x: (rect.width / 2 - x) / k, y: (rect.height / 2 - y) / k };
    };

    // placeNewNode's midpoint logic, but reading positions from graphModel (nodes aren't mounted).
    // Returns null when none of this node's neighbours are placed yet, so the caller can try again in
    // a later pass instead of dumping it at (0,0).
    const modelPlaceNode = (
        dto: StoryGraphNodeDto,
        edges: StoryGraphEdgeDto[],
    ): { x: number; y: number } | null => {
        const sources: { x: number; y: number }[] = [];
        const targets: { x: number; y: number }[] = [];
        for (const edge of edges) {
            if (edge.toId === dto.id) {
                const m = graphModel.get(edge.fromId);
                if (m) {
                    sources.push({ x: m.x, y: m.y });
                }
            } else if (edge.fromId === dto.id) {
                const m = graphModel.get(edge.toId);
                if (m) {
                    targets.push({ x: m.x, y: m.y });
                }
            }
        }
        if (sources.length && targets.length) {
            const s = average(sources);
            const t = average(targets);
            return { x: (s.x + t.x) / 2, y: (s.y + t.y) / 2 };
        }
        if (sources.length) {
            const s = average(sources);
            return { x: s.x + 220, y: s.y };
        }
        if (targets.length) {
            const t = average(targets);
            return { x: t.x - 220, y: t.y };
        }
        return null;
    };

    // Populate graphModel from stored positions without mounting anything. Returns false (→ slow
    // elk path) when any event lacks a saved position (first-ever open of this campaign).
    const buildModelFromLayout = (
        nodes: StoryGraphNodeDto[],
        edges: StoryGraphEdgeDto[],
        layout: StoryLayoutEntryDto[],
    ): boolean => {
        const stored = new Map(layout.map((e) => [layoutEntryKey(e), e]));
        const events = nodes.filter((n) => n.kind === "Event");
        if (
            events.length === 0 ||
            !canReuseStoredLayout(events.map(layoutKey), new Set(stored.keys()))
        ) {
            return false;
        }
        graphModel.clear();
        const branchByEvent = branchIndex(nodes);
        const colorFor = (dto: StoryGraphNodeDto): string =>
            overviewToken(session, dto, branchOfNodeId(dto.id, branchByEvent));
        for (const dto of nodes) {
            // A node with no stored entry - added since the layout was written, or a junction from
            // before junctions were saved - is left for the placement pass below rather than
            // discarding everyone else's positions.
            const e = stored.get(nodeLayoutKey(dto));
            if (e === undefined) {
                continue;
            }
            const { w, h } = modelSizeFor(dto);
            graphModel.set(dto.id, {
                dto,
                x: e.x,
                y: e.y,
                w,
                h,
                colorToken: colorFor(dto),
            });
        }
        // Everything still unplaced - junctions, and events added since the layout was saved - sits
        // at the midpoint of its neighbours. Some connect only to OTHER unplaced nodes, so iterate
        // until those chains resolve; anything left over (a cycle or an orphan) lands at the graph
        // centre - never (0,0), which would stretch the minimap's extent and leave an empty region
        // you can accidentally pan to.
        const junctions = nodes.filter((n) => !graphModel.has(n.id));
        for (let pass = 0; pass < 6; pass++) {
            let changed = false;
            for (const dto of junctions) {
                if (graphModel.has(dto.id)) {
                    continue;
                }
                const pos = modelPlaceNode(dto, edges);
                if (pos) {
                    graphModel.set(dto.id, {
                        dto,
                        x: pos.x,
                        y: pos.y,
                        ...modelSizeFor(dto),
                        colorToken: colorFor(dto),
                    });
                    changed = true;
                }
            }
            if (!changed) {
                break;
            }
        }
        if (junctions.some((dto) => !graphModel.has(dto.id))) {
            let cx = 0,
                cy = 0,
                n = 0;
            for (const m of graphModel.values()) {
                cx += m.x + m.w / 2;
                cy += m.y + m.h / 2;
                n += 1;
            }
            cx = n ? cx / n : 0;
            cy = n ? cy / n : 0;
            for (const dto of junctions) {
                if (!graphModel.has(dto.id)) {
                    graphModel.set(dto.id, {
                        dto,
                        x: cx,
                        y: cy,
                        ...modelSizeFor(dto),
                        colorToken: colorFor(dto),
                    });
                }
            }
        }
        return true;
    };

    // Rebuild the model from a fresh server graph WITHOUT refitting: existing nodes keep their
    // position, new nodes are placed (stored/drop position, else midpoint of neighbours). Used for a
    // windowed update (preview / push) so editing a big graph never has to mount the whole thing.
    const rebuildModelFromGraph = (
        nodes: StoryGraphNodeDto[],
        edges: StoryGraphEdgeDto[],
        layout: StoryLayoutEntryDto[],
    ): void => {
        const stored = new Map(layout.map((e) => [layoutEntryKey(e), e]));
        const oldPos = new Map<string, { x: number; y: number }>();
        for (const [id, m] of graphModel) {
            oldPos.set(id, { x: m.x, y: m.y });
        }
        graphModel.clear();
        const branchByEvent = branchIndex(nodes);
        const colorFor = (dto: StoryGraphNodeDto): string =>
            overviewToken(session, dto, branchOfNodeId(dto.id, branchByEvent));
        const rest: StoryGraphNodeDto[] = [];
        let placedFromDrop = false;
        for (const dto of nodes) {
            const old = oldPos.get(dto.id);
            const key = nodeLayoutKey(dto);
            const s = stored.get(key);
            const drop =
                dto.kind === "Event"
                    ? pendingDropPositions.get(key)
                    : undefined;
            // A junction born from a staging-node commit lands where the staging node stood.
            const owner =
                dto.kind === "AndJunction"
                    ? andJunctionId.exec(dto.id)?.[1]
                    : dto.kind === "OrJunction" && dto.id.endsWith("#or")
                      ? dto.id.slice(0, -"#or".length)
                      : undefined;
            const je = owner ? pendingJunctionPositions.get(owner) : undefined;
            const jpos =
                je?.kind === dto.kind ? { x: je.x, y: je.y } : undefined;
            const pos = old ?? drop ?? jpos ?? (s ? { x: s.x, y: s.y } : null);
            if (pos) {
                graphModel.set(dto.id, {
                    dto,
                    x: pos.x,
                    y: pos.y,
                    ...modelSizeFor(dto),
                    colorToken: colorFor(dto),
                });
                if (drop && key) {
                    pendingDropPositions.delete(key);
                    placedFromDrop = true;
                }
                if (jpos && owner) {
                    pendingJunctionPositions.delete(owner);
                }
            } else {
                rest.push(dto);
            } // new node with no known spot - placed below from its neighbours
        }
        for (let pass = 0; pass < 6; pass++) {
            let changed = false;
            for (const dto of rest) {
                if (graphModel.has(dto.id)) {
                    continue;
                }
                const pos = modelPlaceNode(dto, edges);
                if (pos) {
                    graphModel.set(dto.id, {
                        dto,
                        x: pos.x,
                        y: pos.y,
                        ...modelSizeFor(dto),
                        colorToken: colorFor(dto),
                    });
                    changed = true;
                }
            }
            if (!changed) {
                break;
            }
        }
        if (rest.some((dto) => !graphModel.has(dto.id))) {
            let cx = 0,
                cy = 0,
                n = 0;
            for (const m of graphModel.values()) {
                cx += m.x + m.w / 2;
                cy += m.y + m.h / 2;
                n += 1;
            }
            cx = n ? cx / n : 0;
            cy = n ? cy / n : 0;
            for (const dto of rest) {
                if (!graphModel.has(dto.id)) {
                    graphModel.set(dto.id, {
                        dto,
                        x: cx,
                        y: cy,
                        ...modelSizeFor(dto),
                        colorToken: colorFor(dto),
                    });
                }
            }
        }
        if (placedFromDrop) {
            saveAllPositions();
        } // persist the drop, like patch() does
    };

    return {
        buildModelFromLayout,
        computeGroupBounds,
        placeNewNode,
        rebuildModel,
        rebuildModelFromGraph,
        saveAllPositions,
    };
}

export type Model = ReturnType<typeof createModel>;

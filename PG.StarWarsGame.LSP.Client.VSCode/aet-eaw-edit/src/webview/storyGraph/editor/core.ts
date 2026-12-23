// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The core of one story editor: its rete instances and the state its modules share.

import { createRoot } from "react-dom/client";
import { NodeEditor } from "rete";
import { AreaExtensions, AreaPlugin } from "rete-area-plugin";
import {
    Presets as ArrangePresets,
    AutoArrangePlugin,
} from "rete-auto-arrange-plugin";
import {
    ConnectionPlugin,
    Presets as ConnectionPresets,
} from "rete-connection-plugin";
import { Presets, ReactPlugin, RenderEmit } from "rete-react-plugin";
import {
    StoryGraphEdgeDto,
    StoryGraphNodeDto,
    StorySimBattleDto,
    StorySimNodeStateDto,
} from "../../../protocol";
import { type RoutePoint } from "../edgeRoute";
import { StoryEditorBus } from "./bus";
import { type Session } from "./handle";
import {
    type AreaExtra,
    type Schemes,
    StoryConnection,
    StoryNode,
} from "./node";
import { inSession } from "./sessionContext";

/** How long after the last pan or zoom frame the canvas layer is dropped and drawn sharp again. */
const LAYER_SETTLE_MS = 150;

// GraphModel: authoritative geometry for EVERY node, independent of which nodes rete currently
// has mounted. Minimap, swimlanes and save-layout read this (not area.nodeViews) so they stay
// whole once node mounting is windowed. Synced by rebuildModel() after each full build/patch and
// upserted per node on drag (the 'nodetranslated' pipe).
export interface ModelNode {
    dto: StoryGraphNodeDto;
    x: number;
    y: number;
    w: number;
    h: number;
    colorToken: string;
}

/** One corner of one edge: the edge's `edgeKey`, and which of its corners. */
export interface CornerRef {
    key: string;
    index: number;
}

/** The views rete mounts for a node, a connection and a socket. */
export interface EditorViews {
    node: React.ComponentType<{ data: StoryNode; emit: RenderEmit<Schemes> }>;
    connection: React.ComponentType<{ data: StoryConnection }>;
    socket: React.ComponentType;
}

/**
 * The rete instances and the state the editor's modules share.
 *
 * A flag several modules write is a property here and is read as `core.<flag>` every time, so
 * nobody holds a copy that has gone stale.
 */
export function createCore(
    container: HTMLElement,
    bus: StoryEditorBus,
    session: Session,
    views: EditorViews,
) {
    const editor = new NodeEditor<Schemes>();
    const area = new AreaPlugin<Schemes, AreaExtra>(container);
    const render = new ReactPlugin<Schemes, AreaExtra>({ createRoot });
    const arrange = new AutoArrangePlugin<Schemes>();
    const connection = new ConnectionPlugin<Schemes, AreaExtra>();

    // rete mounts each of these in a root of its own, where the page's context does not reach.
    const NodeView = inSession(session, views.node);
    const ConnectionView = inSession(session, views.connection);

    render.addPreset(
        Presets.classic.setup({
            customize: {
                node: () => NodeView,
                connection: () => ConnectionView,
                socket: () => views.socket,
            },
        }),
    );
    arrange.addPreset(ArrangePresets.classic.setup());
    connection.addPreset(ConnectionPresets.classic.setup());

    editor.use(area);
    area.use(render);
    area.use(arrange);
    area.use(connection);

    AreaExtensions.selectableNodes(area, AreaExtensions.selector(), {
        accumulating: AreaExtensions.accumulateOnCtrl(),
    });
    AreaExtensions.simpleNodesOrder(area);

    // Promote the transformed content to its own GPU layer while it moves, so pan and zoom composite
    // instead of repainting the whole node tree each frame - a cheap, large win on big campaigns.
    // Only while it moves: a promoted layer keeps the picture drawn at one zoom and stretches it at
    // every other, which blurred the cards at editing zoom (measured on a card title: edge score
    // 66 at 100%, 26 at 200%). Once the view settles the layer is dropped, and the cards are drawn
    // again at the zoom they stand at.
    const holder = area.area.content.holder as HTMLElement;
    let settle: ReturnType<typeof setTimeout> | undefined;
    area.addPipe((context) => {
        if (context.type === "translated" || context.type === "zoomed") {
            holder.style.willChange = "transform";
            clearTimeout(settle);
            settle = setTimeout(() => {
                holder.style.willChange = "";
            }, LAYER_SETTLE_MS);
        }
        return context;
    });

    // Where a server-synthesized AND/OR junction should land, keyed by its owner Event node id -
    // set when a staging junction is committed (the junction should appear where the user had
    // placed the staging node, not at placeNewNode's centroid), consumed by patch(). Kind-matched:
    // one commit can materialise BOTH junction kinds at once (a multi-token group added to an
    // event with one existing prereq line creates its AND junction and the OR junction) and only
    // the kind the user actually placed should inherit the staging spot.
    const pendingJunctionPositions = new Map<
        string,
        { kind: string; x: number; y: number }
    >();

    const graphModel = new Map<string, ModelNode>();

    // Original (static analysis) lifecycles, so ending a simulation restores the pre-sim view.
    const staticLifecycles = new Map<string, string | null | undefined>();

    // Palette drag-and-drop: the drop position is known before the event exists server-side, so
    // it's stashed here (keyed the same way as `layout`) and consumed the moment the new node
    // shows up in a patch.
    const pendingDropPositions = new Map<string, { x: number; y: number }>();
    // Which model nodes / edges are currently mounted into rete (the visible window). Only meaningful
    // while `windowed`; the minimap always reads the full graphModel, not this.
    const mountedIds = new Set<string>();
    const mountedConnKeys = new Set<string>();
    /**
     * Simulation flow per edge, keyed like a mounted connection, for EVERY edge of the graph. The
     * rete connections only exist for a small graph's mounted window; a large campaign mounts none
     * and the LOD canvas draws its edges - so the flow has to live beside the model, not on the
     * connection objects, or a real campaign never shows a path taken. Measured on Underworld
     * (2492 nodes): zero flow edges before this existed.
     */
    const flowByEdge = new Map<
        string,
        { edge: StoryGraphEdgeDto; state: "active" | "spent" }
    >();
    /**
     * The rest of the simulation's paint, likewise beside the model. The server owns the
     * simulation; the view only paints its last state, and a node mounted after that state
     * arrived (a zoom across the LOD threshold, a relayout, a filter) reads its paint from here
     * rather than starting blank. Lifecycles need no map: they are written into the model's own
     * dto objects, which the mounted nodes share.
     */
    const simFireCounts = new Map<string, number>();
    const simMarks = new Map<string, StorySimNodeStateDto>();
    // The galactic session's word on each battle, keyed by battle key: what a tactical stub shows.
    const simBattles = new Map<string, StorySimBattleDto>();

    return {
        area,
        arrange,
        bus,
        connection,
        container,
        editor,
        flowByEdge,
        graphModel,
        mountedConnKeys,
        mountedIds,
        pendingDropPositions,
        pendingJunctionPositions,
        session,
        simBattles,
        simFireCounts,
        simMarks,
        staticLifecycles,

        applyingServerGraph: false,

        windowed: false, // big graph -> LOD overview + viewport windowing (only visible nodes mount)

        lodActive: false, // currently showing the overview (zoomed out, k < K_DETAIL)

        lastEdges: [] as StoryGraphEdgeDto[],

        simBreakpoints: new Set<string>() as ReadonlySet<string>,

        simRunning: false,

        lensActiveOnly: false,

        // The corner being dragged on a canvas-drawn edge, and the one last pressed (see edgeEditing).
        cornerDrag: null as (CornerRef & { at: RoutePoint }) | null,

        cornerPicked: null as CornerRef | null,
    };
}

export type EditorCore = ReturnType<typeof createCore>;

/** A client point in the graph's own coordinates. */
export function toGraph(
    core: EditorCore,
    clientX: number,
    clientY: number,
): RoutePoint {
    const { k, x, y } = core.area.area.transform;
    const rect = core.container.getBoundingClientRect();
    return {
        x: (clientX - rect.left - x) / k,
        y: (clientY - rect.top - y) / k,
    };
}

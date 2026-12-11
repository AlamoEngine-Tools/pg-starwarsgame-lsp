// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Corners set on an edge the layout does not hold yet.
//
// The layout names an edge through the saved campaign. An edge that is staged and not saved is not
// in it, so the server keeps no corners for it and the next graph message brings none - and every
// graph message replaces the corners the canvas shows. What was set here and not confirmed is
// therefore kept beside what the layout holds, laid over it with every graph, and sent again with
// the first graph that is not a preview, which is the first that can follow a save. A node dropped
// before it exists is kept the same way (see pendingDropPositions).

import type { StoryLayoutEdgeDto } from "../../protocol";
import { edgeKey, type RoutePoint, samePoints } from "./edgeRoute";

/** What a graph message means for the corners. */
export interface WaypointOverlay {
    /** The corners to draw, by `edgeKey`. */
    shown: Map<string, readonly RoutePoint[]>;
    /** What is still unconfirmed, by `edgeKey`. */
    unsaved: Map<string, StoryLayoutEdgeDto>;
    /** What to send to the layout again. */
    resend: StoryLayoutEdgeDto[];
}

/**
 * Lays the unconfirmed corners over the ones a graph message carried.
 *
 * An entry is confirmed, and let go, once the layout answers with the same corners. Until then it
 * is drawn where the graph has its edge. A graph that is not a preview takes it again. An entry
 * whose edge the graph lacks waits while changes are staged - a preview may bring the edge back -
 * and goes once nothing is staged, with its edge.
 */
export function overlayWaypoints(
    stored: readonly StoryLayoutEdgeDto[],
    unsaved: ReadonlyMap<string, StoryLayoutEdgeDto>,
    edges: readonly { fromId: string; toId: string; kind: string }[],
    graph: { live: boolean; staged: boolean },
): WaypointOverlay {
    const shown = new Map<string, readonly RoutePoint[]>(
        stored.map((w) => [edgeKey(w.fromId, w.toId, w.kind), w.waypoints]),
    );
    const inGraph = new Set(
        edges.map((e) => edgeKey(e.fromId, e.toId, e.kind)),
    );
    const still = new Map<string, StoryLayoutEdgeDto>();
    const resend: StoryLayoutEdgeDto[] = [];
    for (const [key, entry] of unsaved) {
        if (samePoints(shown.get(key) ?? [], entry.waypoints)) {
            continue;
        }
        if (!inGraph.has(key)) {
            if (graph.staged) {
                still.set(key, entry);
            }
            continue;
        }
        if (entry.waypoints.length > 0) {
            shown.set(key, entry.waypoints);
        } else {
            shown.delete(key);
        }
        still.set(key, entry);
        if (graph.live) {
            resend.push(entry);
        }
    }
    return { shown, unsaved: still, resend };
}

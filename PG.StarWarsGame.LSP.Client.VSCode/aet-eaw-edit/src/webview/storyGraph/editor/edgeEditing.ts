// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The corners an author sets on an edge, in Edit mode: a double-click adds one, it drags, and a
// double-click on it or Delete removes it.
//
// What each gesture does to an edge's corners, and how they are kept, is here once for both ways an
// edge is drawn. A mounted edge has elements of its own to take the pointer. An edge on the canvas
// has none - a graph over 60 nodes mounts no edge, and no graph does zoomed out - so its gestures are
// read off the routes the canvas draws, at the bottom of this file.

import { type StoryLayoutEdgeDto } from "../../../protocol";
import { type RoutePoint, waypointInsertIndex } from "../edgeRoute";
import { K_LABEL } from "./constants";
import { type EditorCore, toGraph } from "./core";
import {
    canvasDrawsEdges,
    edgeAt,
    type EdgeRun,
    edgeRuns,
    keyOf,
    type RunCorner,
    waypointAt,
} from "./edgeTrace";

/** How near an edge or a corner a press counts, in graph units: half the width a mounted edge takes. */
const HIT_REACH = 6;

/** Corners stand on whole units: they are written into the layout file. */
export const cornerPoint = (at: RoutePoint): RoutePoint => ({
    x: Math.round(at.x),
    y: Math.round(at.y),
});

/** An edge's corners with one added at `at`, on the stretch that passes nearest to it. */
export function cornerAdded(
    run: Pick<EdgeRun, "start" | "end" | "merges" | "waypoints">,
    at: RoutePoint,
): RoutePoint[] {
    const point = cornerPoint(at);
    const next = [...run.waypoints];
    next.splice(
        waypointInsertIndex(
            run.start,
            run.waypoints,
            run.end,
            run.merges,
            point,
        ),
        0,
        point,
    );
    return next;
}

/** An edge's corners with one moved to `at`, or null when that leaves it where it was. */
export function cornerMoved(
    kept: readonly RoutePoint[],
    index: number,
    at: RoutePoint,
): RoutePoint[] | null {
    const point = cornerPoint(at);
    const from = kept.at(index);
    return !from || (from.x === point.x && from.y === point.y)
        ? null
        : kept.map((w, i) => (i === index ? point : w));
}

export const cornerRemoved = (
    kept: readonly RoutePoint[],
    index: number,
): RoutePoint[] => kept.filter((_, i) => i !== index);

/** The keys that remove the corner last pressed. */
export const isRemoveKey = (key: string): boolean =>
    key === "Delete" || key === "Backspace";

/** Keeps an edge's corners: drawn from now on, and handed to the host for the layout. */
export function keepCorners(
    session: { keepWaypoints(edge: StoryLayoutEdgeDto): void },
    edge: { fromId: string; toId: string; kind: string },
    next: readonly RoutePoint[],
): void {
    session.keepWaypoints({
        fromId: edge.fromId,
        toId: edge.toId,
        kind: edge.kind,
        waypoints: next.map((w) => ({ x: w.x, y: w.y })),
    });
}

/** The gestures on the edges the canvas draws. */
export function installEdgeEditing(core: EditorCore): void {
    const { area, container, graphModel, mountedIds, session } = core;

    // From the zoom the corners are drawn at.
    const editing = (): boolean =>
        session.mode === "edit" &&
        canvasDrawsEdges(core) &&
        area.area.transform.k >= K_LABEL;

    // Zoomed out the reach stays as wide on screen as it is at full size.
    const reach = (): number => HIT_REACH / Math.min(1, area.area.transform.k);

    const runs = function* (): Generator<EdgeRun> {
        const runOf = edgeRuns(core);
        for (const edge of core.lastEdges) {
            const run = runOf(edge);
            if (run) {
                yield run;
            }
        }
    };

    const runNamed = (key: string): EdgeRun | null => {
        for (const run of runs()) {
            if (keyOf(run.edge) === key) {
                return run;
            }
        }
        return null;
    };

    /** Whether a card lies over the point: a mounted one, or the stand-in the canvas draws for one. */
    const covered = (e: MouseEvent, at: RoutePoint): boolean => {
        if (e.target instanceof Element && e.target.closest("[data-node-id]")) {
            return true;
        }
        for (const [id, m] of graphModel) {
            if (
                !mountedIds.has(id) &&
                at.x >= m.x &&
                at.x <= m.x + m.w &&
                at.y >= m.y &&
                at.y <= m.y + m.h
            ) {
                return true;
            }
        }
        return false;
    };

    const cornerUnder = (e: MouseEvent): RunCorner | null => {
        if (!editing() || session.waypoints.size === 0) {
            return null;
        }
        const at = toGraph(core, e.clientX, e.clientY);
        const corner = waypointAt(runs(), at, reach());
        return corner && !covered(e, at) ? corner : null;
    };

    const redraw = (): void => session.areaChanged.schedule();

    const keep = (run: EdgeRun, next: readonly RoutePoint[]): void => {
        keepCorners(session, run.edge, next);
        redraw();
    };

    // The corner last pressed is the one Delete removes, until the next press anywhere.
    const unpick = (): void => {
        window.removeEventListener("pointerdown", unpick, true);
        window.removeEventListener("keydown", onKey, true);
        core.cornerPicked = null;
        redraw();
    };
    const onKey = (e: KeyboardEvent): void => {
        const picked = core.cornerPicked;
        const typing =
            e.target instanceof Element &&
            e.target.closest("input, textarea, select, [contenteditable]");
        if (!picked || !editing() || typing || !isRemoveKey(e.key)) {
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        unpick();
        const run = runNamed(picked.key);
        if (run && picked.index < run.waypoints.length) {
            keep(run, cornerRemoved(run.waypoints, picked.index));
        }
    };

    const onDrag = (e: PointerEvent): void => {
        if (core.cornerDrag) {
            core.cornerDrag.at = cornerPoint(
                toGraph(core, e.clientX, e.clientY),
            );
            redraw();
        }
    };
    const endDrag = (e: PointerEvent): void => {
        window.removeEventListener("pointermove", onDrag, true);
        window.removeEventListener("pointerup", endDrag, true);
        window.removeEventListener("pointercancel", endDrag, true);
        const drag = core.cornerDrag;
        // Let go first: a run holds the corner where it was kept once nothing drags it.
        core.cornerDrag = null;
        redraw();
        if (!drag || e.type === "pointercancel") {
            return;
        }
        const run = runNamed(drag.key);
        const next = run && cornerMoved(run.waypoints, drag.index, drag.at);
        if (run && next) {
            keep(run, next);
        }
    };

    // Capturing, so a press an edge takes is not also the canvas's pan or zoom.
    container.addEventListener(
        "pointerdown",
        (e) => {
            const corner = e.button === 0 ? cornerUnder(e) : null;
            if (!corner) {
                return;
            }
            e.stopPropagation();
            const picked = { key: keyOf(corner.run.edge), index: corner.index };
            core.cornerPicked = picked;
            core.cornerDrag = {
                ...picked,
                at: corner.run.waypoints[corner.index],
            };
            window.addEventListener("pointerdown", unpick, true);
            window.addEventListener("keydown", onKey, true);
            window.addEventListener("pointermove", onDrag, true);
            window.addEventListener("pointerup", endDrag, true);
            window.addEventListener("pointercancel", endDrag, true);
            redraw();
        },
        true,
    );

    container.addEventListener(
        "dblclick",
        (e) => {
            if (!editing()) {
                return; // the canvas zooms
            }
            const corner = cornerUnder(e);
            if (corner) {
                e.stopPropagation();
                unpick();
                keep(
                    corner.run,
                    cornerRemoved(corner.run.waypoints, corner.index),
                );
                return;
            }
            const at = toGraph(core, e.clientX, e.clientY);
            const run = edgeAt(runs(), at, reach());
            if (run && !covered(e, at)) {
                e.stopPropagation();
                keep(run, cornerAdded(run, at));
            }
        },
        true,
    );

    container.addEventListener("pointermove", (e) => {
        const cursor = core.cornerDrag || cornerUnder(e) ? "move" : "";
        if (container.style.cursor !== cursor) {
            container.style.cursor = cursor;
        }
    });
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// An edge of the story graph as rete renders it, and the sockets it runs between.

import { useState } from "react";
import {
    cornerAdded,
    cornerMoved,
    cornerPoint,
    cornerRemoved,
    isRemoveKey,
    keepCorners,
} from "../editor/edgeEditing";
import { ConnSvg, SocketDot } from "../styles/edges";
import { branchColor } from "../nodes/nodeLook";
import { useEditorSession } from "../editor/sessionContext";
import { type EditorHandle } from "../editor/handle";
import { StoryConnection } from "../editor/node";
import {
    mergePoint,
    routePath,
    routeThrough,
    type RoutePoint,
} from "../edgeRoute";
import { Presets } from "rete-react-plugin";

export const { RefSocket } = Presets.classic;

export function StoryConnectionView(props: {
    data: StoryConnection;
}): React.JSX.Element | null {
    const session = useEditorSession<EditorHandle>();
    // The route is drawn from the two dots rather than from the preset's curve: square-cornered,
    // through the corners an author set, and through the merge point where this edge joins others
    // of its kind (see edgeRoute).
    const { start, end } = Presets.classic.useConnection();
    // A waypoint being dragged, where it is now; kept once the drag ends.
    const [dragging, setDragging] = useState<{
        index: number;
        at: RoutePoint;
    } | null>(null);
    const [, redraw] = useState(0);
    if (!start || !end) {
        return null;
    }
    const connection = props.data;
    // The connection plugin's drag preview is a plain ClassicPreset.Connection: no `merges`, no
    // waypoints, nothing to keep.
    const editable = connection instanceof StoryConnection;
    const merges = connection.merges ?? false;
    const kept = connection.waypoints ?? [];
    const waypoints = dragging
        ? kept.map((w, i) => (i === dragging.index ? dragging.at : w))
        : kept;
    const path = routePath(routeThrough(start, waypoints, end, merges));
    const merge = merges ? mergePoint(end) : null;

    const editing = (): boolean => editable && session.mode === "edit";
    // In the canvas's own coordinates, which the route is drawn in, whatever the zoom.
    const pointAt = (e: React.MouseEvent<SVGElement>): RoutePoint => {
        const matrix = e.currentTarget.ownerSVGElement?.getScreenCTM();
        const at = matrix
            ? new DOMPoint(e.clientX, e.clientY).matrixTransform(
                  matrix.inverse(),
              )
            : new DOMPoint(e.clientX, e.clientY);
        return cornerPoint(at);
    };
    // The gestures are the ones an edge on the canvas has; what they do is shared (see edgeEditing).
    const keep = (next: RoutePoint[]): void => {
        connection.waypoints = next;
        keepCorners(
            session,
            {
                fromId: connection.source,
                toId: connection.target,
                kind: connection.kind,
            },
            next,
        );
        redraw((n) => n + 1);
    };
    const remove = (index: number): void => keep(cornerRemoved(kept, index));

    // Sankey-style branch glow: prereq edges feeding a branch carry its hue, so a branch's flow
    // reads as one coloured strand even where it crosses other paths.
    // `?? null` matters: the connection plugin's transient drag pseudo-connection is a plain
    // ClassicPreset.Connection with no `branch` field (undefined) - coalesce it so the guard below
    // doesn't call branchColor(session, undefined).
    const branch = props.data.branch ?? null;
    const c = branch !== null ? branchColor(session, branch) : null;
    return (
        <ConnSvg
            className={
                "k-" +
                (props.data.kind ?? "") +
                " flow-" +
                (props.data.flow ?? "idle")
            }
            data-testid="connection"
        >
            {c !== null ? (
                <path
                    className="glow-underlay"
                    d={path}
                    style={{
                        stroke: `color-mix(in srgb, ${c} 40%, transparent)`,
                    }}
                />
            ) : null}
            <path
                d={path}
                style={c !== null ? { stroke: c, strokeWidth: 2.5 } : undefined}
            />
            {/* What a double-click lands on: wider than the line, and invisible. In any mode but
                Edit the click goes on to the canvas, which zooms. */}
            <path
                className="edge-hit"
                data-testid="edge-hit"
                d={path}
                style={{
                    stroke: "transparent",
                    strokeWidth: 12,
                    strokeDasharray: "none",
                    markerEnd: "none",
                    animation: "none",
                    pointerEvents: editable ? "stroke" : "none",
                }}
                onDoubleClick={(e) => {
                    if (!editing()) {
                        return;
                    }
                    e.stopPropagation();
                    keep(
                        cornerAdded(
                            { start, end, merges, waypoints: kept },
                            pointAt(e),
                        ),
                    );
                }}
            />
            {merge !== null ? (
                <circle
                    className="merge-dot"
                    data-testid="merge-dot"
                    cx={merge.x}
                    cy={merge.y}
                    r={4}
                    style={c !== null ? { stroke: c } : undefined}
                />
            ) : null}
            {waypoints.map((w, i) => (
                <circle
                    key={i}
                    className="waypoint"
                    data-testid="waypoint"
                    cx={w.x}
                    cy={w.y}
                    r={5}
                    tabIndex={-1}
                    style={c !== null ? { stroke: c } : undefined}
                    onPointerDown={(e) => {
                        if (!editing()) {
                            return; // the canvas pans, as from anywhere else
                        }
                        e.stopPropagation();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        e.currentTarget.focus();
                        setDragging({ index: i, at: kept[i] });
                    }}
                    onPointerMove={(e) => {
                        if (dragging?.index === i) {
                            setDragging({ index: i, at: pointAt(e) });
                        }
                    }}
                    onPointerUp={(e) => {
                        if (dragging?.index !== i) {
                            return;
                        }
                        e.currentTarget.releasePointerCapture(e.pointerId);
                        setDragging(null);
                        const next = cornerMoved(kept, i, dragging.at);
                        if (next) {
                            keep(next);
                        }
                    }}
                    onDoubleClick={(e) => {
                        if (!editing()) {
                            return;
                        }
                        e.stopPropagation();
                        remove(i);
                    }}
                    onKeyDown={(e) => {
                        if (editing() && isRemoveKey(e.key)) {
                            e.preventDefault();
                            e.stopPropagation();
                            remove(i);
                        }
                    }}
                />
            ))}
        </ConnSvg>
    );
}

export function StorySocketView(): React.JSX.Element {
    return <SocketDot data-testid="socket" />;
}

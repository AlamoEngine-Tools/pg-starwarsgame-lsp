// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What the story graph draws over and under its canvas: the zoom readout, the minimap, the
// overview drawn when zoomed out, the simulation's flow and the swimlanes.

import * as l10n from "@vscode/l10n";
import {
    PointerEvent as ReactPointerEvent,
    useEffect,
    useReducer,
    useRef,
    useState,
} from "react";
import { onThemeChange } from "../shared/themeChange";
import { startFlowLoop } from "./flowLoop";
import { useEditorSession } from "./editor/sessionContext";
import { type EditorHandle } from "./editor/handle";
import { EVENT_STRIP_H } from "./editor/node";
import { prefersReducedMotion } from "../shared/reducedMotion";

// Tall enough for the two pills over it to stand apart: the lanes pill centred on the right edge,
// the zoom pill below it on the lower-right corner.
const MINIMAP_H = 200;

/**
 * The canvas's zoom in percent, in the zoom pill between its two buttons. It follows the canvas
 * however it was zoomed - the wheel, the buttons, a fit - through the same pan/zoom bridge the
 * minimap reads.
 */
export function CanvasZoomReadout(props: {
    getHandle: () => EditorHandle | null;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const [, force] = useReducer((x: number) => x + 1, 0);
    useEffect(() => session.areaChanged.subscribe(() => force()), [session]);
    const zoom = props.getHandle()?.zoomLevel() ?? 1;

    return (
        <span
            className="zoom-readout"
            title={l10n.t(
                "Zoom - scroll over the graph, or press zoom in or out",
            )}
        >
            {l10n.t("{0}%", Math.round(zoom * 100))}
        </span>
    );
}

/**
 * A hand-built overview of the whole graph (the rete minimap plugin can only overlay the canvas, not
 * dock here). Draws every node scaled to the graph extent plus the current viewport rectangle;
 * click/drag pans. Width is dynamic - measured from its flex slot - with a fixed height. Stays live
 * via the `onAreaChanged` bridge (pan/zoom/node-move) and re-reads node geometry on every render.
 */
export function Minimap(props: {
    getHandle: () => EditorHandle | null;
    /** Whether the thread regions are drawn, as they are on the canvas. */
    showThreads: boolean;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const [, force] = useReducer((x: number) => x + 1, 0);
    const wrapRef = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(150);
    const dragging = useRef(false);
    useEffect(() => session.areaChanged.subscribe(() => force()), [session]);
    useEffect(() => {
        const el = wrapRef.current;
        if (!el) {
            return;
        }
        const measure = (): void =>
            setWidth(Math.max(60, Math.round(el.clientWidth)));
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    const handle = props.getHandle();
    const data = handle?.getMinimap(props.showThreads);

    let inner: React.JSX.Element;
    if (!data || data.nodes.length === 0) {
        inner = (
            <div className="minimap minimap-empty">{l10n.t("no nodes")}</div>
        );
    } else {
        // Extent comes from the NODES only. The viewport rect is measured in graph coordinates, so
        // zooming out inflates it without bound (w = canvasWidth / k); letting it drive the extent
        // collapsed `scale` toward zero and rendered every node sub-pixel - the minimap went blank
        // exactly when a large campaign was zoomed out far enough to fit on screen. The viewport is
        // still drawn, just clipped to the node extent.
        let minX = Infinity,
            minY = Infinity,
            maxX = -Infinity,
            maxY = -Infinity;
        for (const r of data.nodes) {
            minX = Math.min(minX, r.x);
            minY = Math.min(minY, r.y);
            maxX = Math.max(maxX, r.x + r.w);
            maxY = Math.max(maxY, r.y + r.h);
        }
        const pad = 60;
        minX -= pad;
        minY -= pad;
        maxX += pad;
        maxY += pad;
        const scale = Math.min(
            width / (maxX - minX),
            MINIMAP_H / (maxY - minY),
        );
        // Centre the drawing in the (usually wider) box so it isn't jammed to the top-left.
        const offX = (width - (maxX - minX) * scale) / 2;
        const offY = (MINIMAP_H - (maxY - minY) * scale) / 2;
        const sx = (x: number): number => (x - minX) * scale + offX;
        const sy = (y: number): number => (y - minY) * scale + offY;
        const panFromEvent = (e: ReactPointerEvent<SVGSVGElement>): void => {
            const rect = e.currentTarget.getBoundingClientRect();
            handle?.panTo(
                (e.clientX - rect.left - offX) / scale + minX,
                (e.clientY - rect.top - offY) / scale + minY,
            );
        };
        inner = (
            <svg
                className="minimap"
                width={width}
                height={MINIMAP_H}
                onPointerDown={(e) => {
                    dragging.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    panFromEvent(e);
                }}
                onPointerMove={(e) => {
                    if (dragging.current) {
                        panFromEvent(e);
                    }
                }}
                onPointerUp={() => {
                    dragging.current = false;
                }}
            >
                <title>{l10n.t("Overview - click or drag to navigate")}</title>
                {/* The far view: thread regions, then each node as its block, its reward a line. */}
                {data.regions.map((r, i) => (
                    <rect
                        key={`r${i}`}
                        className="mm-region"
                        x={sx(r.x)}
                        y={sy(r.y)}
                        width={r.w * scale}
                        height={r.h * scale}
                        style={{ fill: `var(${r.token})` }}
                    />
                ))}
                {data.nodes.map((n, i) => (
                    <g key={i}>
                        <rect
                            className="mm-node"
                            x={sx(n.x)}
                            y={sy(n.y)}
                            width={n.w * scale}
                            height={n.h * scale}
                            style={{ fill: `var(${n.fill})` }}
                        />
                        {n.line ? (
                            <rect
                                className="mm-line"
                                x={sx(n.x)}
                                y={sy(n.y + n.lineY)}
                                width={n.w * scale}
                                height={Math.max(1, EVENT_STRIP_H * scale)}
                                style={{ fill: `var(${n.line})` }}
                            />
                        ) : null}
                    </g>
                ))}
                {/* Clamped to the drawn extent so a zoomed-out viewport (which can be many times
                    the graph's size) still reads as a bordered box hugging the edges, rather than
                    an off-screen rectangle leaving only a flat wash of fill behind. */}
                {(() => {
                    const vx0 = Math.max(data.viewport.x, minX);
                    const vy0 = Math.max(data.viewport.y, minY);
                    const vx1 = Math.min(
                        data.viewport.x + data.viewport.w,
                        maxX,
                    );
                    const vy1 = Math.min(
                        data.viewport.y + data.viewport.h,
                        maxY,
                    );
                    return (
                        <rect
                            className="mm-view"
                            x={sx(vx0)}
                            y={sy(vy0)}
                            width={Math.max(0, (vx1 - vx0) * scale)}
                            height={Math.max(0, (vy1 - vy0) * scale)}
                        />
                    );
                })()}
            </svg>
        );
    }
    return (
        <div className="minimap-wrap" ref={wrapRef}>
            {inner}
        </div>
    );
}

/**
 * The zoomed-out overview: one cheap SVG (no per-node React roots) drawing every node as a coloured
 * rect and every edge as a line, straight from graphModel, portalled into rete's transformed content
 * holder so pan/zoom carries it exactly like the nodes it stands in for. Shown only while the graph
 * is in LOD mode (large + zoomed out); zooming past K_DETAIL mounts the real nodes and this returns
 * null. This is what makes opening a large campaign instant - nothing is mounted into rete.
 */
export function LodOverview(props: {
    getHandle: () => EditorHandle | null;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const canvasRef = useRef<HTMLCanvasElement>(null);
    // A screen-space canvas sitting behind the nodes (z-index below .canvas). Redrawing a few
    // thousand rects/lines imperatively is ~1-2ms, so pan/zoom stays smooth - unlike an SVG in the
    // transformed holder, which re-rasterised every element on each zoom frame. Always mounted; the
    // draw is a cheap clear when the graph is small (not windowed).
    useEffect(() => {
        let raf = 0;
        const draw = (): void => {
            if (raf) {
                return;
            }
            raf = requestAnimationFrame(() => {
                raf = 0;
                const c = canvasRef.current;
                if (c) {
                    props.getHandle()?.drawLodTo(c);
                }
            });
        };
        draw();
        const unA = session.areaChanged.subscribe(draw);
        const unG = session.geometryChanged.subscribe(draw);
        // The canvas keeps the colours it was drawn in, so a theme switch draws it again.
        const unT = onThemeChange(draw);
        return () => {
            if (raf) {
                cancelAnimationFrame(raf);
            }
            unA();
            unG();
            unT();
        };
    }, [props, session]);
    return <canvas ref={canvasRef} className="lod-canvas" />;
}

/**
 * The simulation's flow on a screen-space canvas over the LOD overview: the edges the story ran
 * along, as a marching dash that keeps moving. Animates only while there is flow to show and the
 * viewer has not asked for reduced motion; then it is one static paint per change. Hidden by the
 * flow lens. Rete's SVG connections carry the same animation for a small, fully mounted graph, so
 * the handle paints here only when the overview is the thing drawing the edges.
 */
export function FlowOverlay(props: {
    getHandle: () => EditorHandle | null;
    hidden: boolean;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const { hidden } = props;
    // The getter is a new arrow on every render. Read through a ref, so a render does not restart the
    // loop - and with it the animation - as depending on it did.
    const getHandle = useRef(props.getHandle);
    getHandle.current = props.getHandle;
    useEffect(
        () =>
            startFlowLoop({
                canvas: () => canvasRef.current,
                handle: () => getHandle.current(),
                hidden,
                reduced: prefersReducedMotion(),
                now: () => performance.now(),
                requestFrame: (frame) => requestAnimationFrame(frame),
                cancelFrame: (id) => cancelAnimationFrame(id),
                redrawOn: [
                    (redraw) => session.areaChanged.subscribe(redraw),
                    (redraw) => session.geometryChanged.subscribe(redraw),
                    (redraw) => onThemeChange(redraw),
                ],
            }),
        [hidden, session],
    );
    return <canvas ref={canvasRef} className="lod-canvas flow-canvas" />;
}

/**
 * What lies behind the nodes - the dotted grid, then a tinted region per thread or chapter, or with
 * both on the threads as regions and the chapters as dashed outlines - drawn on a screen-space canvas
 * and redrawn on pan/zoom. Like the LOD overview, this avoids the transformed-holder divs the
 * swimlanes used to be, which re-rasterised (and stuttered) on every zoom frame.
 */
export function SwimlaneCanvas(props: {
    getHandle: () => EditorHandle | null;
    showThread: boolean;
    showChapter: boolean;
    showGrid: boolean;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const { showThread, showChapter, showGrid } = props;
    useEffect(() => {
        let raf = 0;
        const draw = (): void => {
            if (raf) {
                return;
            }
            raf = requestAnimationFrame(() => {
                raf = 0;
                const c = canvasRef.current;
                if (c) {
                    props
                        .getHandle()
                        ?.drawSwimlanesTo(c, showThread, showChapter, showGrid);
                }
            });
        };
        draw();
        const unA = session.areaChanged.subscribe(draw);
        const unG = session.geometryChanged.subscribe(draw);
        const unT = onThemeChange(draw);
        return () => {
            if (raf) {
                cancelAnimationFrame(raf);
            }
            unA();
            unG();
            unT();
        };
    }, [props, showThread, showChapter, showGrid, session]);
    return <canvas ref={canvasRef} className="swimlane-canvas" />;
}

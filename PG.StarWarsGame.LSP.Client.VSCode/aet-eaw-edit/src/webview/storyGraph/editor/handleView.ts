// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The handle's part that answers for the viewport: fit, pan and zoom, the minimap's data, the
// overview and the swimlanes.

import { AreaExtensions } from "rete-area-plugin";
import { StoryGraphEdgeDto } from "../../../protocol";
import { colourResolver } from "../../shared/resolveColour";
import {
    type CanvasEdgeStyle,
    MUTED_EDGE_TOKEN,
    canvasEdgeStyle,
} from "../canvasEdgeStyle";
import { zoomAboutCentre } from "../canvasZoom";
import {
    edgeKey,
    edgeMerges,
    mergePoint,
    mergingTargets,
    routeThrough,
} from "../edgeRoute";
import { LINE_RATIO, createLabelSizer, wrapLabel } from "../lodLabel";
import { lodShape } from "../lodShape";
import { blockLook, overviewLevel } from "../overviewLook";
import { laneToken } from "../palette";
import { rewardDot, rewardLinkedIds } from "../rewardDot";
import { type Branches } from "./branches";
import {
    K_DETAIL,
    K_LABEL,
    LABEL_MEASURE_PX,
    LABEL_PAD,
    LABEL_SAMPLE,
} from "./constants";
import { type EditorCore } from "./core";
import { type EditorHandle } from "./handle";
import { drawGround } from "./groundDraw";
import { type LodWindow } from "./lodWindow";
import { type Model } from "./model";
import { EVENT_BORDER, EVENT_STRIP_H, edgeEnds, rewardDotY } from "./node";
import { type NodeOps } from "./nodeOps";
import { drawBlock, drawPlate } from "./overviewDraw";

export function viewHandle(
    core: EditorCore,
    branches: Branches,
    nodeOps: NodeOps,
    model: Model,
    lodWindow: LodWindow,
): Pick<
    EditorHandle,
    | "fit"
    | "toGraphPosition"
    | "centerNode"
    | "viewportCentre"
    | "getMinimap"
    | "panTo"
    | "zoomLevel"
    | "zoomTo"
    | "isWindowed"
    | "drawLodTo"
    | "getGroupBounds"
    | "drawSwimlanesTo"
> {
    const { area, container, editor, graphModel, mountedIds, session } = core;
    const { branchIndex, edgeBranchFrom } = branches;
    const { reached } = nodeOps;
    const { computeGroupBounds } = model;
    const { fitModel, reconcileWindow } = lodWindow;

    return {
        fit(): void {
            // Fit the whole MODEL whenever the mounted set is not the whole graph - which is any
            // windowed graph, and ALSO any graph at all while zoomed out past K_DETAIL, where
            // reconcileWindow has unmounted everything to show the overview. Keying on `windowed`
            // alone left `zoomAt` fitting an empty node list on a small graph, which fits nothing.
            const mounted = editor.getNodes();

            if (core.windowed || mounted.length === 0) {
                void fitModel();
            } else {
                void AreaExtensions.zoomAt(area, mounted);
            }
        },
        toGraphPosition(
            clientX: number,
            clientY: number,
        ): { x: number; y: number } {
            const { k, x, y } = area.area.transform;
            const rect = container.getBoundingClientRect();
            return {
                x: (clientX - rect.left - x) / k,
                y: (clientY - rect.top - y) / k,
            };
        },
        centerNode(nodeId: string): void {
            // Flash the node so it's findable in a large graph. Toggle a class on the node's DOM
            // wrapper (a forced reflow restarts the animation if the same node is re-jumped); the
            // keyframes' box-shadow transiently overrides the branch-glow inline box-shadow.
            const flash = (): void => {
                const element = area.nodeViews.get(nodeId)?.element as
                    HTMLElement | undefined;
                if (element) {
                    element.classList.remove("story-flash");
                    void element.offsetWidth;
                    element.classList.add("story-flash");
                    window.setTimeout(
                        () => element.classList.remove("story-flash"),
                        1600,
                    );
                }
            };
            // Keyed on whether the node is MOUNTED, never on whether the graph is windowed.
            //
            // `windowed` is a node-COUNT decision (see shouldWindow), while mounting is a ZOOM one:
            // reconcileWindow unmounts everything below K_DETAIL for every graph size, small ones
            // included, because the overview canvas sits behind the nodes. Unmounting calls
            // editor.removeNode, so on any graph too small to be windowed - a filtered one, most
            // often - getNode returned undefined while zoomed out and the jump silently did
            // nothing. The model path below already handles a node that is not mounted, at any size.
            const mounted = editor.getNode(nodeId);

            if (mounted !== undefined && area.nodeViews.has(nodeId)) {
                void AreaExtensions.zoomAt(area, [mounted]);
                flash();
                return;
            }

            // Not mounted. Centre the viewport on its model position at a zoom past K_DETAIL so the
            // reconcile mounts it, then flash once it exists.
            const m = graphModel.get(nodeId);
            if (!m) {
                return;
            }
            const cx = m.x + m.w / 2,
                cy = m.y + m.h / 2;
            const w = container.clientWidth,
                h = container.clientHeight;
            const k = Math.max(area.area.transform.k, K_DETAIL + 0.15);
            area.area.transform.x = w / 2 - cx * k;
            area.area.transform.y = h / 2 - cy * k;
            void area.area
                .zoom(k, 0, 0)
                .then(() => reconcileWindow())
                .then(() => flash());
        },
        viewportCentre(): { x: number; y: number } {
            const { k, x, y } = area.area.transform;
            const rect = container.getBoundingClientRect();
            return {
                x: (rect.width / 2 - x) / k,
                y: (rect.height / 2 - y) / k,
            };
        },
        getMinimap(showThreads: boolean) {
            // The far view: the blocks the overview draws below K_LABEL, in their colours.
            const simulating = session.mode === "simulate";
            const nodes = [...graphModel.values()].map((m) => ({
                x: m.x,
                y: m.y,
                w: m.w,
                h: m.h,
                ...blockLook(m.dto, simulating),
                lineY:
                    m.dto.kind === "Event"
                        ? EVENT_BORDER +
                          rewardDotY(session, m.dto) -
                          EVENT_STRIP_H / 2
                        : 0,
            }));
            const regions = showThreads
                ? computeGroupBounds("thread").map((g) => ({
                      x: g.x,
                      y: g.y,
                      w: g.w,
                      h: g.h,
                      token: laneToken("thread:" + g.key),
                  }))
                : [];
            const { k, x, y } = area.area.transform;
            const rect = container.getBoundingClientRect();
            // Visible canvas mapped back into graph coordinates (screen (0,0) → graph (-x/k, -y/k)).
            const viewport = {
                x: -x / k,
                y: -y / k,
                w: rect.width / k,
                h: rect.height / k,
            };
            return { nodes, regions, viewport };
        },
        panTo(graphX: number, graphY: number): void {
            const { k } = area.area.transform;
            const rect = container.getBoundingClientRect();
            void area.area.translate(
                rect.width / 2 - graphX * k,
                rect.height / 2 - graphY * k,
            );
        },
        zoomLevel(): number {
            return area.area.transform.k;
        },
        zoomTo(zoom: number): void {
            const rect = container.getBoundingClientRect();
            const { ox, oy } = zoomAboutCentre(
                area.area.transform,
                { width: rect.width, height: rect.height },
                zoom,
            );
            // The 'zoomed' pipe then reconciles the mounted window and tells the foot, as a wheel does.
            void area.area.zoom(zoom, ox, oy);
        },
        isWindowed(): boolean {
            return core.windowed;
        },
        drawLodTo(canvas: HTMLCanvasElement): void {
            const ctx = canvas.getContext("2d");
            if (!ctx) {
                return;
            }
            // Once per frame, never per node: it reads the computed style, and the whole point of
            // this overview is that a large campaign stays cheap to draw. Per frame rather than
            // cached across frames is what lets a theme switch land without anything listening.
            const colour = colourResolver(container);
            const w = container.clientWidth,
                h = container.clientHeight;
            const dpr = window.devicePixelRatio || 1;
            if (
                canvas.width !== Math.round(w * dpr) ||
                canvas.height !== Math.round(h * dpr)
            ) {
                canvas.width = Math.round(w * dpr);
                canvas.height = Math.round(h * dpr);
            }
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, w, h);
            // Two reasons to paint: a windowed graph always needs stand-ins for the nodes it has
            // not mounted and the edges rete is not drawing, and ANY graph zoomed past K_DETAIL is
            // showing the overview instead of real nodes. This used to test `windowed` alone, on
            // the assumption that a small graph is always fully mounted - no longer true now that
            // zooming out unmounts one, which left a blank canvas rather than an overview.
            if (!core.windowed && !core.lodActive) {
                return;
            }
            const { k, x, y } = area.area.transform;
            // Edges: culled to the viewport, on the mounted connections' square-cornered routes at
            // every zoom - straight lines across a large campaign zoomed out were a tangle (the
            // maintainer, 2026-12-08). Output (right) → input (left) to match the left-to-right
            // layout. Drawn for ALL edges (windowed mode mounts no rete connections), so connections
            // are consistent regardless of what's on screen. The merge and waypoint dots only from
            // K_LABEL up: below it they are smaller than a pixel.
            const merging = mergingTargets(
                core.lastEdges,
                (id) => graphModel.get(id)?.dto,
            );
            const showDots = k >= K_LABEL;
            const mergeRadius = 4 * k;
            // Coloured as a mounted connection is - Requires in its branch's colour, other kinds in
            // theirs (see canvasEdgeStyle) - and bucketed by style, so a frame is one stroke per
            // distinct style rather than one per edge. No glow: that is what was too slow.
            const branches = branchIndex(
                [...graphModel.values()].map((m) => m.dto),
            );
            const buckets = new Map<
                string,
                { style: CanvasEdgeStyle; edges: StoryGraphEdgeDto[] }
            >();
            for (const e of core.lastEdges) {
                const style = canvasEdgeStyle(
                    e.kind,
                    edgeBranchFrom(e.fromId, e.toId, e.kind, branches),
                    session.branchColourOf,
                );
                const bucket = buckets.get(style.key);
                if (bucket) {
                    bucket.edges.push(e);
                } else {
                    buckets.set(style.key, { style, edges: [e] });
                }
            }
            // The active-path lens: while a simulation runs, everything the story has not run
            // along recedes and the flow canvas draws the paths taken over it.
            const dimUnreached = core.simRunning && core.lensActiveOnly;
            for (const { style, edges: bucketEdges } of buckets.values()) {
                const plain = style.token === MUTED_EDGE_TOKEN;
                ctx.globalAlpha = dimUnreached ? 0.15 : plain ? 0.4 : 0.85;
                ctx.strokeStyle = colour(style.token);
                ctx.lineWidth = plain ? 1 : 1.5;
                ctx.setLineDash(style.dash as number[]);
                ctx.beginPath();
                // The hollow dots on the lines: merge points and waypoints, each drawn once.
                const dots = new Map<string, { x: number; y: number }>();
                const dot = (at: { x: number; y: number }): void => {
                    dots.set(`${at.x},${at.y}`, {
                        x: at.x * k + x,
                        y: at.y * k + y,
                    });
                };
                for (const e of bucketEdges) {
                    const a = graphModel.get(e.fromId),
                        b = graphModel.get(e.toId);
                    if (!a || !b) {
                        continue;
                    }
                    // At the dots the mounted node draws: an event's band, or its reward dot.
                    const ends = edgeEnds(session, e, a, b);
                    const x1 = ends.x1 * k + x,
                        y1 = ends.y1 * k + y;
                    const x2 = ends.x2 * k + x,
                        y2 = ends.y2 * k + y;
                    if (
                        (x1 < 0 && x2 < 0) ||
                        (x1 > w && x2 > w) ||
                        (y1 < 0 && y2 < 0) ||
                        (y1 > h && y2 > h)
                    ) {
                        continue;
                    } // fully off one side
                    const merge = edgeMerges(e, merging);
                    const end = { x: ends.x2, y: ends.y2 };
                    const waypoints =
                        session.waypoints.get(
                            edgeKey(e.fromId, e.toId, e.kind),
                        ) ?? [];
                    const route = routeThrough(
                        { x: ends.x1, y: ends.y1 },
                        waypoints,
                        end,
                        merge,
                    );
                    ctx.moveTo(x1, y1);
                    for (const q of route.slice(1)) {
                        ctx.lineTo(q.x * k + x, q.y * k + y);
                    }
                    if (showDots) {
                        if (merge) {
                            dot(mergePoint(end));
                        }
                        waypoints.forEach(dot);
                    }
                }
                ctx.stroke();
                if (dots.size > 0) {
                    ctx.setLineDash([]);
                    ctx.fillStyle = colour("--colour-panel");
                    ctx.beginPath();
                    for (const at of dots.values()) {
                        ctx.moveTo(at.x + mergeRadius, at.y);
                        ctx.arc(at.x, at.y, mergeRadius, 0, 2 * Math.PI);
                    }
                    ctx.fill();
                    ctx.stroke();
                }
            }
            ctx.setLineDash([]);
            // Nodes: an event is a plate from K_LABEL up, its name in the band, and a block below;
            // junctions and stubs keep their silhouettes. Off-screen nodes skipped. Font and colours
            // set once per frame, names truncated (no per-node clip).
            const showLabels = k >= K_LABEL;
            let advancePerPx = 0;
            let sizeFor:
                | ((
                      width: number,
                      height: number,
                  ) => { fontPx: number; maxLines: number })
                | null = null;
            let lastFontPx = 0;
            // Resolved with the rest of the frame's colours rather than re-read here: it was the
            // one canvas colour that already followed the theme, and now they all do.
            const labelColor = colour("--colour-editor-ink");
            if (showLabels) {
                // Measure the font once per frame instead of assuming 0.55em per character. The
                // guess is what made the truncation land in the wrong place, so most names were
                // sliced down to their first few characters.
                ctx.font = `${LABEL_MEASURE_PX}px sans-serif`;
                advancePerPx =
                    ctx.measureText(LABEL_SAMPLE).width /
                    LABEL_SAMPLE.length /
                    LABEL_MEASURE_PX;

                // Sized so the graph's longest label fits - from the whole model, not just what is
                // on screen, so the text does not resize while panning. The BOX, though, is each
                // node's own: they differ by several hundred pixels (an event's height follows its
                // param count), and one size for all of them either overflowed the short ones or
                // truncated them. See createLabelSizer.
                let longest = "";
                for (const m of graphModel.values()) {
                    if (m.dto.kind !== "Event") {
                        continue;
                    }
                    if (m.dto.label.length > longest.length) {
                        longest = m.dto.label;
                    }
                }
                sizeFor = createLabelSizer(
                    longest,
                    advancePerPx,
                    Math.min(13, Math.max(8, Math.round(k * 55))),
                );
                ctx.textBaseline = "middle";
            }
            // An event is a plate or a block (see overviewLook); the reward dots need to know which
            // rewards an edge leaves, once for the frame.
            const level = overviewLevel(k);
            const simulating = session.mode === "simulate";
            const linked = rewardLinkedIds(
                core.lastEdges,
                (id) => graphModel.get(id)?.dto,
            );
            // The event's name in its band, sized for the frame (see createLabelSizer).
            const writeName = (
                label: string,
                bx: number,
                by: number,
                bw: number,
                bh: number,
            ): void => {
                if (sizeFor === null || bw <= 30) {
                    return;
                }
                ctx.fillStyle = labelColor;
                const sized = sizeFor(
                    Math.max(0, bw - LABEL_PAD * 2),
                    Math.max(0, bh - 2),
                );
                // Never taller than the band: zoomed out the band is a few pixels, and a name in the
                // frame's size ran over its edges.
                const fontPx = Math.max(
                    5,
                    Math.min(sized.fontPx, Math.floor(bh * 0.7)),
                );
                const maxLines = Math.max(
                    1,
                    Math.min(
                        sized.maxLines,
                        Math.floor(bh / (fontPx * LINE_RATIO)),
                    ),
                );
                // Only when it actually changes: parsing the font shorthand per node is the cost
                // that made one size per frame attractive, and nodes of a size cluster.
                if (fontPx !== lastFontPx) {
                    ctx.font = `${fontPx}px sans-serif`;
                    lastFontPx = fontPx;
                }
                // Arithmetic from the measured advance rather than measureText per node -
                // hundreds of these are drawn per frame.
                const lines = wrapLabel(
                    label,
                    bw - LABEL_PAD * 2,
                    maxLines,
                    (s) => s.length * advancePerPx * fontPx,
                );
                // Centred in the band, so a one-line name still sits mid-band.
                const step = fontPx * LINE_RATIO;
                let ly = by + bh / 2 - ((lines.length - 1) * step) / 2;
                for (const line of lines) {
                    ctx.fillText(line, bx + LABEL_PAD, ly);
                    ly += step;
                }
            };
            for (const m of graphModel.values()) {
                // A mounted node draws itself; its stand-in rect would only sit behind it. For most
                // nodes that is merely wasted paint, but a junction's box is transparent (the
                // diamond is its shape), so the rect showed through as a coloured square around it.
                if (mountedIds.has(m.dto.id)) {
                    continue;
                }

                const sx = m.x * k + x,
                    sy = m.y * k + y,
                    sw = m.w * k,
                    sh = m.h * k;
                if (sx + sw < 0 || sy + sh < 0 || sx > w || sy > h) {
                    continue;
                }
                const color = colour(m.colorToken);
                // Same dimming the mounted node gets from the lens class, so crossing the LOD
                // threshold does not brighten what the detail view greys out.
                const dim =
                    dimUnreached && m.dto.kind === "Event" && !reached(m.dto)
                        ? 0.25
                        : 1;
                if (m.dto.kind === "Event") {
                    const box = { sx, sy, sw, sh, k };
                    // The strip's top in the card's content box, where the mounted card has it.
                    const stripY =
                        rewardDotY(session, m.dto) - EVENT_STRIP_H / 2;
                    ctx.globalAlpha = dim;
                    if (level === "plate") {
                        drawPlate(
                            ctx,
                            colour,
                            m.dto,
                            box,
                            m.colorToken,
                            stripY,
                            rewardDot(
                                m.dto,
                                session.rewardTypeParams.get(
                                    m.dto.rewardType ?? "",
                                ) ?? [],
                                linked.has(m.dto.id),
                            ),
                            (bx, by, bw, bh) =>
                                writeName(m.dto.label, bx, by, bw, bh),
                        );
                    } else {
                        drawBlock(
                            ctx,
                            colour,
                            blockLook(m.dto, simulating),
                            box,
                            stripY,
                        );
                    }
                    continue;
                }
                // A junction keeps the silhouette it has when mounted - a circle for AND, a
                // rotated square for OR - so structure stays readable zoomed out instead of
                // becoming another rectangle. Rects keep the cheap path: fillRect/strokeRect are
                // measurably faster than a path, and they are the overwhelming majority.
                const shape = lodShape(m.dto.kind);
                if (shape === "rect") {
                    ctx.globalAlpha = 0.28 * dim;
                    ctx.fillStyle = color;
                    ctx.fillRect(sx, sy, sw, sh);
                    ctx.globalAlpha = 0.9 * dim;
                    ctx.strokeStyle = color;
                    ctx.lineWidth = 1.5;
                    ctx.strokeRect(sx, sy, sw, sh);
                } else {
                    const cx = sx + sw / 2,
                        cy = sy + sh / 2;
                    ctx.beginPath();
                    if (shape === "circle") {
                        ctx.ellipse(cx, cy, sw / 2, sh / 2, 0, 0, Math.PI * 2);
                    } else {
                        // The diamond is inset like the mounted node's inner square, so the two
                        // read as the same figure rather than as two different sizes.
                        const rx = sw * 0.35,
                            ry = sh * 0.35;
                        ctx.moveTo(cx, cy - ry);
                        ctx.lineTo(cx + rx, cy);
                        ctx.lineTo(cx, cy + ry);
                        ctx.lineTo(cx - rx, cy);
                        ctx.closePath();
                    }
                    ctx.globalAlpha = 0.28 * dim;
                    ctx.fillStyle = color;
                    ctx.fill();
                    ctx.globalAlpha = 0.9 * dim;
                    ctx.strokeStyle = color;
                    ctx.lineWidth = 1.5;
                    ctx.stroke();
                }
            }
            ctx.globalAlpha = 1;
        },
        getGroupBounds(by: "thread" | "chapter") {
            return computeGroupBounds(by);
        },
        drawSwimlanesTo(
            canvas: HTMLCanvasElement,
            showThread: boolean,
            showChapter: boolean,
            showGrid: boolean,
        ): void {
            const ctx = canvas.getContext("2d");
            if (!ctx) {
                return;
            }
            // One read for the frame, as in drawLodTo. There are far fewer lanes than nodes, but
            // the resolver also memoises, so a lane repeating a hue costs nothing after the first.
            const colour = colourResolver(container);
            const w = container.clientWidth,
                h = container.clientHeight;
            const dpr = window.devicePixelRatio || 1;
            if (
                canvas.width !== Math.round(w * dpr) ||
                canvas.height !== Math.round(h * dpr)
            ) {
                canvas.width = Math.round(w * dpr);
                canvas.height = Math.round(h * dpr);
            }
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, w, h);
            const { k, x, y } = area.area.transform;
            drawGround(ctx, colour, { k, x, y, w, h }, computeGroupBounds, {
                thread: showThread,
                chapter: showChapter,
                grid: showGrid,
            });
        },
    };
}

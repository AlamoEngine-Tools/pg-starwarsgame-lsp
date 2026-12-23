// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// An edge of the story graph, drawn as SVG, and the dot of a socket it starts or ends at.

import styled from "styled-components";
import { EDGE_KINDS } from "../palette";

export const ConnSvg = styled.svg`
    overflow: visible !important;
    position: absolute;
    pointer-events: none;
    width: 9999px;
    height: 9999px;

    path {
        fill: none;
        stroke-width: 2px;
        stroke: var(--colour-data-neutral);
        marker-end: url(#story-arrow);
    }

    /* Where edges of one kind join in front of an event's input: hollow, in the edges' colour,
       never dashed, so it reads as a point on the line rather than as part of its pattern. */
    circle {
        fill: var(--colour-panel);
        stroke-width: 2px;
        stroke: var(--colour-data-neutral);
    }

    /* A waypoint is the same hollow dot, a little larger, and the one part of an edge that takes
       the pointer: dragged in Edit mode, focused to be deleted. */
    circle.waypoint {
        pointer-events: all;
        cursor: move;
        outline: none;
    }

    circle.waypoint:focus-visible,
    circle.waypoint:focus {
        stroke-width: 3px;
    }

    /* Generated from EDGE_KINDS, which the colour key swatches read too - a swatch and the edge it
       describes cannot drift apart if both come from the one list. TacticalEntry deliberately
       shares Tactical's presentation: it is the same relation seen from the stub side. */

    ${EDGE_KINDS.filter((k) => k.kind !== "Prereq")
        .map((k) => {
            const kinds =
                k.kind === "Tactical"
                    ? ["&.k-Tactical", "&.k-TacticalEntry"]
                    : [`&.k-${k.kind}`];
            const paths = kinds.map((s) => `${s} path`).join(", ");
            const dots = kinds.map((s) => `${s} circle`).join(", ");
            return `${paths} { stroke: var(${k.token}); ${k.dash ? `stroke-dasharray: ${k.dash};` : ""} } ${dots} { stroke: var(${k.token}); }`;
        })
        .join("\n    ")}
    /* Sankey glow underlay: a fat translucent stroke UNDER the crisp edge. A plain wide path is
           far cheaper than an SVG filter (drop-shadow was the main pan/zoom perf sink on big
           campaigns) and still reads as a coloured halo. No arrowhead on the underlay. */
    path.glow-underlay {
        stroke-width: 7px;
        marker-end: none;
        stroke-linecap: round;
    }

    /* Simulation flow: a step travelling along the edge is a marching dash in the fired colour;
       once it has passed, the edge keeps that colour at lower weight so the path the story took
       stays readable. The marching dash is motion, so reduced-motion viewers get the colour only. */
    @keyframes story-flow {
        to {
            stroke-dashoffset: -28px;
        }
    }

    &.flow-active path:not(.glow-underlay) {
        stroke: var(--lifecycle-fired, var(--colour-passed));
        stroke-width: 3px;
        stroke-dasharray: 10 4;
        animation: story-flow 0.5s linear infinite;
    }

    /* The path taken keeps moving, slowly: the maintainer's spec is a flow view, and a still
       tint reads as a colour key rather than as something that ran. Same dash the LOD flow
       canvas draws, so a graph looks the same whether rete or the canvas holds its edges. */

    &.flow-spent path:not(.glow-underlay) {
        stroke: var(--lifecycle-fired, var(--colour-passed));
        stroke-width: 2.5px;
        stroke-dasharray: 6 8;
        animation: story-flow 2.4s linear infinite;
    }

    @media (prefers-reduced-motion: reduce) {
        &.flow-active path:not(.glow-underlay),
        &.flow-spent path:not(.glow-underlay) {
            animation: none;
            stroke-dasharray: none;
        }
    }
`;

export const SocketDot = styled.div`
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--colour-data-neutral);
    opacity: 0.55;
    cursor: crosshair;

    &:hover {
        opacity: 1;
    }
`;

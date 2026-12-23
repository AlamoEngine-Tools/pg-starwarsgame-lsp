// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The box of a story node that is no event: an AND or OR junction, a portal and a tactical plot.

import styled from "styled-components";

/** AND/OR/Portal/TacticalPlot - nothing on them is editable, so they keep the old compact shape. */
export const NodeBox = styled.div<{
    selected?: boolean;
    $w: number;
    $h: number;
}>`
    position: relative;
    width: ${(p) => p.$w}px;
    height: ${(p) => p.$h}px;
    background: var(--colour-panel);
    color: var(--colour-editor-ink);
    border: 2px solid var(--colour-faint);
    border-radius: var(--radius-6);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: var(--space-2) var(--space-8);
    cursor: pointer;
    /* The OR node's box is transparent - the rotated inner square is its shape - so outlining the
       box draws a rectangle around a diamond. Outline the diamond instead: an outline on a rotated
       element rotates with it. */

    ${(p) =>
        p.selected
            ? `
        &:not(.k-OrJunction):not(.k-StagingOr) {
            outline: 2px solid var(--colour-focus);
            outline-offset: 2px;
        }
        &.k-OrJunction .diamond, &.k-StagingOr .diamond {
            outline: 2px solid var(--colour-focus);
            outline-offset: 2px;
        }
    `
            : ""}
    .title {
        font-size: var(--font-size-12);
        font-family: var(--font-family-ui);
        text-align: center;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    &.unreachable {
        opacity: 0.4;
    }

    /* A battle's place in the order of play, under its name: the same words the Mod Browser uses. */

    .battle-order {
        font-size: var(--font-size-10);
        font-family: var(--font-family-ui);
        color: var(--colour-muted);
        text-align: center;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    &.k-AndJunction,
    &.k-OrJunction,
    &.k-StagingAnd,
    &.k-StagingOr {
        padding: 0;
        align-items: center;
        justify-content: center;
    }

    &.k-AndJunction,
    &.k-StagingAnd {
        border-radius: 50%;
    }

    /* The diamond is an inner rotated square, NOT a transform on the node box itself: rete reads
       socket positions from offsetLeft/offsetTop, which ignore CSS transforms, so a rotated box
       leaves the sockets visually at the diamond's upper-left/lower-right edges while the edges
       anchor elsewhere. The box stays unrotated (sockets sit at its true left/right middle = the
       diamond's corners); only the decorative inner square rotates. */

    &.k-OrJunction,
    &.k-StagingOr {
        border: none;
        background: transparent;
    }

    .diamond {
        position: absolute;
        inset: 15%;
        transform: rotate(45deg);
        border: 2px solid var(--colour-faint);
        border-radius: var(--radius-3);
        background: var(--colour-panel);
    }

    &.k-OrJunction .title,
    &.k-StagingOr .title {
        position: relative;
        z-index: 1;
    }

    &.k-Portal,
    &.k-TacticalPlot,
    &.k-GalacticPortal {
        border-style: dashed;
        border-radius: var(--radius-6);
    }

    /* A portal to another panel is a doorway, so it takes the pointer that says so. */

    &.k-TacticalPlot,
    &.k-GalacticPortal {
        cursor: pointer;
    }

    /* Dashed = "not yet attached", same visual language as Portal/TacticalPlot's "not fully
       resolved" - nothing about a staging junction is saved until its output reaches an event. */

    &.k-StagingAnd {
        border-style: dashed;
    }

    &.k-StagingOr .diamond {
        border-style: dashed;
    }

    .discard {
        position: absolute;
        top: -8px;
        right: -8px;
        width: 14px;
        height: 14px;
        line-height: 12px;
        text-align: center;
        border-radius: 50%;
        background: var(--colour-panel);
        border: var(--space-1) solid var(--colour-faint);
        color: var(--colour-muted);
        cursor: pointer;
        font-size: var(--font-size-10);
        padding: 0;
    }

    .discard:hover {
        color: var(--colour-critical);
    }

    .jump {
        position: absolute;
        bottom: -8px;
        right: -8px;
        width: 14px;
        height: 14px;
        line-height: 12px;
        text-align: center;
        border-radius: 50%;
        background: var(--colour-panel);
        border: var(--space-1) solid var(--colour-faint);
        color: var(--colour-muted);
        cursor: pointer;
        font-size: var(--font-size-10);
        padding: 0;
    }

    .jump:hover {
        color: var(--colour-focus);
    }

    /* The way back sits on the side the galaxy is on: a battle's portals point left, to the
       galactic level, the way the tactical stub's arrow points right, into the battle. */

    .jump.back {
        right: auto;
        left: -8px;
    }

    /* top uses calc(50% - 7px), not transform: translateY(-50%) - rete positions connection
       endpoints from offsetTop/offsetLeft (rete-render-utils' getElementCenter), which does not
       reflect CSS transforms, so a translateY-centered socket draws edges anchored below it. */

    .input-socket {
        position: absolute;
        left: -7px;
        top: calc(50% - 7px);
    }

    .output-socket {
        position: absolute;
        right: -7px;
        top: calc(50% - 7px);
    }
`;

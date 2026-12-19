// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// One area of the story graph page's stylesheet, in the Shell after the palette's.

import { hoverGround, selectedGround } from "../../shared/grounds";
import { playerCss, problemsPanelCss } from "../../shared/dockChrome";

/** The dock's inventories and decision rows, the foot's player and lenses, and the trace. */
export const shellContentCss = `
    /* Content: inventories. A row is a button - it opens its detail beside the dock - and reads
       the name at the left and the value at the right, ellipsised, one line. */

    .sim-inventory {
        display: flex;
        flex-direction: column;
        font-size: var(--font-size-12);
    }

    .sim-group {
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
    }

    .sim-group-title {
        display: flex;
        align-items: center;
        gap: var(--space-4);
        font-size: var(--font-size-smaller);
        color: var(--colour-muted);
        padding: var(--space-2) 0 0;
    }

    .sim-row {
        display: flex;
        align-items: center;
        gap: var(--space-4);
        min-width: 0;
        width: 100%;
        padding: var(--space-2) var(--space-4);
        border: none;
        border-radius: var(--radius-3);
        background: transparent;
        color: var(--colour-ink);
        font: inherit;
        text-align: left;
        box-sizing: border-box;
    }

    button.sim-row {
        cursor: pointer;
    }

    button.sim-row:hover:not(.selected),
    .sim-row.decision:hover:not(.selected) {
        ${hoverGround}
    }

    .sim-row.selected {
        ${selectedGround}
    }

    .sim-row.gone {
        text-decoration: line-through;
        color: var(--colour-muted);
    }

    .sim-row-name {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .sim-row-value {
        flex: none;
        max-width: 45%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--colour-muted);
        font-variant-numeric: tabular-nums;
    }

    .sim-row.selected .sim-row-value {
        color: inherit;
    }

    /* A decision row is two controls: the row opens the choices, the check applies the one the
       event itself supplies. */

    .sim-row.decision {
        padding: 0;
    }

    .sim-row-main {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: var(--space-4);
        padding: var(--space-2) var(--space-4);
        border: none;
        background: transparent;
        color: inherit;
        font: inherit;
        text-align: left;
        cursor: pointer;
    }

    .sim-planet-list {
        display: flex;
        flex-direction: column;
        max-height: 180px;
        overflow-y: auto;
    }

    /* A link is dockChromeCss's .link; a fired one takes the lifecycle colour. */
    .link.fired {
        color: var(--lifecycle-fired, var(--colour-passed));
    }

    .sim-answer {
        display: inline-flex;
        align-items: center;
        gap: var(--space-4);
        justify-content: flex-start;
        width: 100%;
    }

    .sim-answer.active {
        border-color: var(--colour-focus);
    }

    .sim-chip-row {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-4);
    }

    .sim-pick {
        padding: var(--space-1) var(--space-6);
        font-size: var(--font-size-smaller);
    }

    .sim-arm-line {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-4);
        padding: var(--space-2) 0;
    }

    .sim-arm-line.satisfied {
        color: var(--lifecycle-fired, var(--colour-passed));
    }

    .sim-arm-member {
        display: inline-flex;
        align-items: center;
        gap: var(--space-4);
    }

    .sim-arm-or,
    .sim-arm-and {
        color: var(--colour-muted);
        font-size: var(--font-size-smaller);
        text-transform: uppercase;
    }

    .sim-row-value.lc-Fired {
        color: var(--lifecycle-fired, var(--colour-passed));
    }

    .sim-row-value.lc-Armed {
        color: var(--lifecycle-armed, var(--colour-warning));
    }

    .sim-row-value.lc-Disabled {
        color: var(--lifecycle-disabled, var(--colour-error));
    }

    /* Foot: the transport is the shared player - the status readout in the scrubber's slot, the
       speed one slider under it. Break on gates takes the far end of the transport row, where a
       player keeps its record button. */

    ${playerCss}
    .sim-transport .sim-break-gates {
        margin-left: auto;
    }

    /* The view toggles' plate: the canvas's top-left corner, the colour key's opposite. */

    .lens-corner {
        left: 8px;
        top: 8px;
    }

    /* Lenses. Each hides one thing; a node that is not an Event has no lifecycle class and is
       left alone by the path lens. */

    &.lens-active-only [data-testid="node"].lc-Waiting,
    &.lens-active-only [data-testid="node"].lc-Inactive,
    &.lens-active-only [data-testid="node"].lc-Disabled,
    &.lens-active-only [data-testid="connection"].flow-idle {
        opacity: 0.22;
    }

    /* Armed is not passed either: it waits for the story to reach it. Lighter than the waiting
       tier, since it is in play, but never as strong as a node the story has run through - so
       the path taken reads at a glance. */

    &.lens-active-only [data-testid="node"].lc-Armed {
        opacity: 0.6;
    }

    &.lens-hide-flow
        [data-testid="connection"].flow-active
        path:not(.glow-underlay),
    &.lens-hide-flow
        [data-testid="connection"].flow-spent
        path:not(.glow-underlay) {
        stroke: revert-layer;
        stroke-width: revert-layer;
        stroke-dasharray: revert-layer;
        animation: none;
    }

    &.lens-hide-lua [data-testid="node"].k-LuaState,
    &.lens-hide-lua [data-testid="connection"].k-LuaLink {
        display: none;
    }

    /* Trace: the problems bar's frame, its search plate on the lower right corner. The frame does
       not scroll - only its row list does - so the plate stays on the corner while the rows move. */

    .sim-trace {
        position: relative;
        overflow: hidden;
        border-top: var(--space-1) solid var(--colour-line);
        background: var(--colour-sidebar);
        flex-shrink: 0;
        font-size: var(--font-size-11);
        padding: 0 var(--space-4) var(--space-2);
    }

    /* Room past the last row, so it can be scrolled out from under the plate. */

    .sim-trace .problem-list {
        padding-bottom: calc(var(--space-24) + var(--space-16));
    }

    .sim-trace-row {
        display: grid;
        grid-template-columns:
            36px minmax(80px, 1.2fr) 70px minmax(60px, 0.8fr)
            minmax(60px, 0.8fr) 2fr;
        gap: var(--space-6);
        align-items: center;
        padding: var(--space-1) var(--space-4);
        border-radius: var(--radius-3);
        font-variant-numeric: tabular-nums;
    }

    .sim-trace-row > span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        min-width: 0;
    }

    .sim-trace-row.clickable {
        cursor: pointer;
    }

    .sim-trace-row.clickable:hover {
        ${hoverGround}
    }

    .sim-trace-row.muted {
        display: block;
        color: var(--colour-muted);
        font-style: italic;
    }

    .sim-trace-tick {
        color: var(--colour-muted);
    }

    .sim-trace-cause {
        color: var(--colour-muted);
    }

    .sim-trace-row.cause-trigger .sim-trace-node,
    .sim-trace-row.cause-prereq .sim-trace-node,
    .sim-trace-row.cause-poll .sim-trace-node,
    .sim-trace-row.cause-world .sim-trace-node,
    .sim-trace-row.cause-lua .sim-trace-node,
    .sim-trace-row.cause-manual .sim-trace-node {
        color: var(--lifecycle-fired, var(--colour-passed));
    }

    .sim-trace-row.cause-breakpoint {
        color: var(--colour-breakpoint);
    }

    .sim-trace-row.cause-ignored {
        color: var(--colour-muted);
    }

    .sim-trace-detail {
        color: var(--colour-muted);
    }

    @media (max-width: 700px) {
        .sim-trace-row {
            grid-template-columns: 36px 1fr 70px;
        }

        .sim-trace-change,
        .sim-trace-via,
        .sim-trace-detail {
            display: none;
        }
    }

    /* ── Bottom panels (full width) ────────────────────────────────────── */

    ${problemsPanelCss}
    .bottom-panels {
        flex-shrink: 0;
        display: flex;
        flex-direction: column;
    }

    /* The trace shares the problems bar's title row, so its bar stays sticky over a long
       scrolling list. The paddings are this editor's own measured values, kept deliberately: the
       shared block carries the localisation grids' 2px/6px, and the two differ by a pixel or two
       from a calibration that was done here. */

    /* No stacking of its own: the resize handle overlaps the bar's top edge and has to win. With
       the frame a flex column and the row list the scroller, the bar no longer needs to stick. */

    .panel-bar {
        background: var(--colour-sidebar);
        padding: var(--space-1) var(--space-4) var(--space-2);
    }

    .problems {
        position: relative;
        overflow-y: auto;
        border-top: var(--space-1) solid var(--colour-line);
        background: var(--colour-sidebar);
        flex-shrink: 0;
        font-size: var(--font-size-12);
        padding: var(--space-2) var(--space-4);
    }

`;

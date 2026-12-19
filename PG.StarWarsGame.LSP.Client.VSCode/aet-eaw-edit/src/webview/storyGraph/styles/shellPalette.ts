// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// One area of the story graph page's stylesheet, in the Shell after the canvas's.

import { onTint } from "../../shared/grounds";
import { detailsFlyoutCss, searchPlateCss } from "../../shared/dockChrome";

/** The dock's palette of types and their documentation, the minimap, and the simulation player's readout. */
export const shellPaletteCss = `
    /* The .toggle variant lived here: a third hand-rolled folding heading, on a div with an
       onClick, so it could not be reached by keyboard at all. DockSection carries the cursor, the
       hover and a real button. */
    /* Colour family: just a gap between groups - no box (the tile tint is the grouping). */

    .tile-family {
        margin-bottom: var(--space-6);
    }

    /* Geometry comes from the shared dock chrome, so a palette tile is the same object as a tile in
       the localisation docks. Only the colour is this editor's own: tiles are tinted by type family,
       which is what makes the palette scannable. */

    .palette-tile {
        border-style: solid;
        border-width: var(--space-1);
        cursor: grab;
        /* For the info pill in its corner. */
        position: relative;
        /* The tile is its family's colour washed into the panel: see fadedBg. */
        ${onTint}
    }

    /* The pill in a type tile's corner: it opens the type's documentation beside the dock, and it
       is the tile's only mark - red where the engine does not run the type, yellow where nobody
       has verified it. The look is the shared info badge's; this is where it stands. */

    .palette-tile .tile-info {
        position: absolute;
        top: var(--space-2);
        right: var(--space-2);
    }

    .palette-tile .tile-info.active {
        opacity: 1;
        background: var(--colour-toolbar-hover);
    }

    ${detailsFlyoutCss}

    ${searchPlateCss}

    /* What the documentation flyout holds. Prose wraps here, unlike a card's facts, and the two
       names in its head are a type's two names, so neither is cut short while there is room. */

    .type-doc .details-body {
        font-size: var(--font-size-12);
        line-height: 1.45;
    }

    .type-doc p {
        margin: 0;
    }

    .type-doc-notes {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
    }

    .type-doc-notes li {
        display: flex;
        align-items: flex-start;
        gap: var(--space-6);
    }

    .type-doc-notes li svg {
        flex-shrink: 0;
        margin-top: var(--space-2);
    }

    .type-doc-notes .sev-warning svg {
        color: var(--colour-warning);
    }
    .type-doc-notes .sev-error svg {
        color: var(--colour-error);
    }

    .type-doc-heading {
        display: flex;
        align-items: baseline;
        gap: var(--space-6);
        padding-top: var(--space-4);
        border-top: var(--space-1) solid var(--colour-line);
        font-size: var(--font-size-11);
        color: var(--colour-muted);
    }

    .type-doc-heading .section-count {
        margin-left: auto;
    }

    .type-doc-none {
        color: var(--colour-muted);
    }

    .type-doc-params {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-8);
    }

    /* A parameter: its position, its name, what it holds, then the sentence under the three. */

    .type-doc-params li {
        display: grid;
        grid-template-columns: auto auto 1fr auto;
        align-items: baseline;
        column-gap: var(--space-6);
        row-gap: var(--space-2);
    }

    .type-doc-params .param-position {
        color: var(--colour-muted);
        font-variant-numeric: tabular-nums;
    }

    .type-doc-params .param-name {
        font-weight: 600;
    }

    .type-doc-params .param-kind {
        min-width: 0;
        color: var(--colour-muted);
        font-family: var(--font-family-code);
        font-size: var(--font-size-11);
        overflow-wrap: anywhere;
    }

    .type-doc-params .param-optional {
        color: var(--colour-muted);
        font-size: var(--font-size-11);
    }

    .type-doc-params .param-text {
        grid-column: 2 / -1;
        color: var(--colour-muted);
    }

    .palette-tile:hover {
        outline: var(--space-1) solid var(--colour-focus);
    }

    /* A palette tile is smaller than the dock's shared tile. There are two hundred type tiles and
       a type's display name is two or three short words, so the size is fitted to those names
       (--palette-tile-w and -h) and the dock shows more of them at once. The three structural
       tiles - New event, AND, OR - are the same size: they are the same kind of thing to drag,
       and at the shared size they stood one to a row above a grid of two. Where the reader has
       asked for technical names every row is taller: an identifier runs to three lines where a
       display name fits two. */

    .palette-scroll .tile-grid {
        grid-template-columns: repeat(auto-fill, var(--palette-tile-w));
        grid-auto-rows: var(--palette-tile-h);
    }

    .palette-scroll.technical-names .tile-grid {
        grid-auto-rows: var(--palette-tile-h-technical);
    }

    .palette-scroll .palette-tile {
        gap: var(--space-2);
        padding: var(--space-4);
    }

    /* Whole words. The shared tile breaks a label anywhere, which is right for a raw token and
       cuts a display name in the middle of a word; here a line breaks at a space, at the break
       opportunities a technical name is given after each underscore, and inside a word only when
       that word alone is wider than the tile. */

    .palette-scroll .palette-tile .tile-label {
        font-size: var(--font-size-11);
        overflow-wrap: break-word;
        word-break: normal;
    }

    .palette-scroll.technical-names .palette-tile .tile-label {
        -webkit-line-clamp: 3;
    }

    .palette-empty {
        font-size: var(--font-size-11);
        color: var(--colour-muted);
    }

    /* ── Minimap (dock overview) ───────────────────────────────────────── */

    .minimap-wrap {
        flex: 1;
        min-width: 0;
        display: flex;
    }

    .minimap {
        display: block;
        border: var(--space-1) solid var(--colour-line);
        border-radius: var(--radius-3);
        background: var(--colour-editor-ground);
        cursor: crosshair;
    }

    .minimap.minimap-empty {
        flex: 1;
        height: 200px;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: var(--font-size-11);
        color: var(--colour-muted);
    }

    .minimap .mm-node {
        opacity: 0.9;
    }

    .minimap .mm-region {
        opacity: 0.15;
    }

    .minimap .mm-view {
        fill: var(--colour-focus);
        fill-opacity: 0.12;
        stroke: var(--colour-focus);
        stroke-width: 1;
    }

    /* ── Simulation (storyGraph/SimDock) ───────────────────────────────── */

    /* The player's status readout, in the slot the preview's player gives its scrubber: dock-wide,
       the state at the left and the tick and clock at the right. A button when there is something
       to open or to play, a plain span when there is only the state to read. */

    .sim-status {
        display: flex;
        align-items: center;
        gap: var(--space-6);
        width: 100%;
        box-sizing: border-box;
        min-height: 28px;
        padding: var(--space-4) var(--space-8);
        border-radius: var(--radius-6);
        border: var(--space-1) solid var(--colour-line-strong);
        background: transparent;
        color: var(--colour-muted);
        font: inherit;
        font-size: var(--font-size-12);
        text-align: left;
    }

    button.sim-status {
        cursor: pointer;
    }

    button.sim-status:hover {
        background: var(--colour-toolbar-hover);
    }

    .sim-status-text {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .sim-status-time {
        flex: none;
        font-variant-numeric: tabular-nums;
    }

    .sim-status.owed {
        border-color: var(--lifecycle-armed, var(--colour-warning));
        color: var(--colour-ink);
    }

    .sim-status.halted {
        border-color: var(--colour-breakpoint);
        color: var(--colour-ink);
    }

    /* Running is the one state that has to be legible at a glance from across the dock: the
       fired colour on the border and a live dot. Paused keeps the quiet default look. */

    .sim-status.running {
        border-color: var(--lifecycle-fired, var(--colour-passed));
        color: var(--colour-ink);
    }

    /* The galaxy standing still for a battle, and a battle that has ended. */

    .sim-status.battle {
        border-color: var(--colour-focus);
        color: var(--colour-ink);
    }

    .sim-status.resolved.won {
        border-color: var(--lifecycle-fired, var(--colour-passed));
    }

    .sim-status.resolved.lost,
    .sim-status.lost {
        border-color: var(--colour-critical);
        color: var(--colour-ink);
    }

    /* What the server last refused: the reason play stopped, under the readout until the next
       state. */

    .sim-notice {
        color: var(--colour-warning);
        font-size: var(--font-size-11);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    /* The portal's picks: the flags a battle could write, chosen before it is decided unplayed. */

    .sim-picks {
        margin: var(--space-1) 0;
    }

    .sim-pick-row {
        cursor: pointer;
    }

    .sim-pick-row input[type="checkbox"] {
        margin: 0 var(--space-1) 0 0;
    }

    .sim-status-dot {
        flex: none;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--lifecycle-fired, var(--colour-passed));
        animation: sim-live 1.2s ease-in-out infinite;
    }

    @keyframes sim-live {
        0%,
        100% {
            opacity: 1;
        }
        50% {
            opacity: 0.25;
        }
    }
    @media (prefers-reduced-motion: reduce) {
        .sim-status-dot {
            animation: none;
        }
    }

    .sim-row.add {
        color: var(--colour-muted);
    }

`;

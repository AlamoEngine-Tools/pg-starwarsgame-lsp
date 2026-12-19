// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Two areas of the story graph page's stylesheet: its frame with the canvas, and the plates in the
// canvas's corners. The Shell holds them in this order around the dock's and the foot's, since two
// rules of one weight are decided by which comes later.

import {
    dockBodyCss,
    dockChromeCss,
    dockHeaderCss,
    dockOverviewCss,
    rightDockCss,
    rotarySwitchCss,
    stageChromeCss,
    stageFlyoutCss,
} from "../../shared/dockChrome";

/** The page's frame and its canvas: the shared chrome, the toolbar, the canvas column and what floats over it. */
export const shellCanvasCss = `
    ${dockChromeCss}
    ${rotarySwitchCss}
    ${stageChromeCss}
    ${stageFlyoutCss}

    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    font-family: var(--font-family-ui);
    font-size: var(--font-size-body);
    color: var(--colour-editor-ink);
    background: var(--colour-editor-ground);
    /* This is a canvas app, not a document: nearly every pointer gesture is a drag (pan, node
       move, socket wiring), and a drag that starts on a label or ends over the dock would
       otherwise leave a text selection behind. A live selection then hijacks subsequent drags -
       the browser extends the selection instead of letting the gesture through, so panning
       appears to stop working. Selection is re-enabled only where typing or copying is the
       point. */
    user-select: none;
    -webkit-user-select: none;

    .toolbar {
        padding: var(--space-4) var(--space-8);
        display: flex;
        gap: var(--space-6);
        align-items: center;
        background: var(--colour-sidebar);
        border-bottom: var(--space-1) solid var(--colour-line);
        flex-shrink: 0;
    }

    select,
    input[type="text"] {
        background: var(--colour-input);
        color: var(--colour-input-ink);
        border: var(--space-1) solid var(--colour-input-line);
        padding: var(--space-2) var(--space-6);
        font-size: var(--font-size-body);
        font-family: var(--font-family-ui);
        outline: none;
        min-width: 0;
    }

    input[type="text"] {
        flex: 1;
    }

    input[type="text"]:focus,
    select:focus {
        border-color: var(--colour-focus);
    }

    button {
        background: var(--colour-action-2);
        color: var(--colour-action-2-ink);
        border: none;
        padding: var(--space-2) var(--space-8);
        cursor: pointer;
        font-size: var(--font-size-body);
        font-family: var(--font-family-ui);
        white-space: nowrap;
        flex-shrink: 0;
    }

    button:hover {
        background: var(--colour-action-2-hover);
    }

    button.primary {
        background: var(--colour-action);
        color: var(--colour-action-ink);
    }

    button.danger {
        color: var(--colour-critical);
    }

    .body {
        flex: 1;
        display: flex;
        overflow: hidden;
        min-height: 0;
    }

    /* The canvas column: the graph, with the bottom panels under it. They sit INSIDE this column so
       they border the dock rather than running underneath it - the dock is full height, the same
       arrangement the localisation editors use (.grid-column there).
       min-height: 0 is load-bearing - without it the canvas refuses to shrink below its content and
       pushes the panels off the bottom. */

    .canvas-column {
        flex: 1;
        display: flex;
        flex-direction: column;
        min-width: 0;
        min-height: 0;
    }

    .canvas-area {
        flex: 1;
        position: relative;
        overflow: hidden;
        min-height: 0;
    }

    .canvas {
        position: absolute;
        inset: 0;
        z-index: 1;
    }

    /* Swimlanes: a screen-space canvas behind the nodes and behind the LOD canvas (see SwimlaneCanvas). */

    .swimlane-canvas {
        position: absolute;
        inset: 0;
        z-index: 0;
        pointer-events: none;
    }

    /* LOD overview: a screen-space canvas behind the nodes (z-index below .canvas), redrawn on
       pan/zoom. See the LodOverview component. */

    .lod-canvas {
        position: absolute;
        inset: 0;
        z-index: 0;
        pointer-events: none;
    }

    .status {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: var(--space-16);
        color: var(--colour-muted);
        background: var(--colour-editor-ground);
    }

    /* ── Right dock ─────────────────────────────────────────────────────── */

    ${rightDockCss}
    ${dockHeaderCss}
    ${dockBodyCss}
    ${dockOverviewCss}
    /* The minimap takes the whole foot, centred, and the canvas tools float over it in two pills
       (the maintainer's pick of the mocked placements, 2026-12-08): what is drawn behind the nodes
       on its right edge, centred, and zoom, fit and arrange on its lower-right corner. */
    .overview-mid {
        position: relative;
        display: flex;
    }

    /* A pill of icon tools over what they act on: the shared tool plate (dockChrome), placed. */
    .canvas-pill {
        position: absolute;
        z-index: 2;
        display: flex;
        align-items: center;
        gap: var(--space-2);
    }

    .canvas-pill.lanes {
        flex-direction: column;
        right: var(--space-4);
        top: 50%;
        transform: translateY(-50%);
    }

    .canvas-pill.zoom {
        right: var(--space-4);
        bottom: var(--space-6);
    }

    .canvas-pill .pill-divider {
        align-self: stretch;
        width: var(--space-1);
        margin: var(--space-2) var(--space-2);
        background: var(--colour-line-strong);
    }

    .canvas-pill .zoom-readout {
        min-width: 5ch;
        text-align: center;
        font-size: var(--font-size-smaller);
        font-variant-numeric: tabular-nums;
    }

    /* Icons inherit their button's colour (never coloured individually) and scale per context. An
       SVG glyph sits on the middle of the line beside it, as the codicon font does. The dial sizes
       its own glyphs in rotarySwitchCss. */

    .codicon {
        font-size: var(--icon-size-16);
        vertical-align: middle;
    }

    button svg,
    .section-toggle svg,
    .ro-badge svg {
        vertical-align: middle;
    }

    .resize-handle-w {
        position: absolute;
        top: 0;
        left: -3px;
        width: 6px;
        height: 100%;
        cursor: ew-resize;
        z-index: 2;
    }

    .resize-handle-w:hover,
    .resize-handle-w:active {
        background: var(--colour-sash);
    }

    /* ── Palette (dock content, Edit mode) ─────────────────────────────── */

    .palette-scroll {
        min-width: 0;
        /* A column at least as tall as the dock's content, so the search plate, its last child,
           stands at the dock's foot however little the palette holds. Narrowed to one tile the
           palette is far shorter than the dock, and a plate that followed the last tile up moved
           under the hand typing in it. */
        display: flex;
        flex-direction: column;
        min-height: 100%;
    }

    .palette-new {
        padding-bottom: var(--space-12);
        border-bottom: var(--space-1) solid var(--colour-line);
    }

`;

/** The plates in the canvas's corners: the colour key, the event filter and the note above the foot. */
export const shellKeyCss = `
    /* The colour key's corner plate - bottom right, where the legend strip used to end. */

    /* The canvas's lower right corner, shared by the event filter's plate and the colour key: one
       row along the bottom edge, the key in the corner and the plate to its left, growing leftwards
       and upwards when it opens. As wide as the canvas so the open plate can take a share of it;
       the empty part of the row lets the canvas under it be dragged. */

    .canvas-foot {
        position: absolute;
        left: 8px;
        right: 8px;
        bottom: 8px;
        z-index: 2;
        display: flex;
        justify-content: flex-end;
        align-items: flex-end;
        gap: var(--space-12);
        pointer-events: none;
    }

    .canvas-foot > * {
        pointer-events: auto;
    }

    /* The note stands above the foot's plates, whatever height they take, and centred on the canvas. */
    .canvas-foot > .canvas-note {
        position: absolute;
        bottom: calc(100% + var(--space-8));
        left: 50%;
        transform: translateX(-50%);
        box-sizing: border-box;
        max-width: 100%;
        margin: 0;
        padding: var(--space-4) var(--space-12);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--colour-ink);
        background: var(--colour-panel);
        border: var(--space-1) solid var(--colour-line-strong);
        border-radius: var(--radius-6);
    }

    .canvas-foot > .key-corner {
        position: static;
        flex-shrink: 0;
    }

    /* The colour key (storyGraph/ColourKeyFlyout). One row per swatch, the swatch in a fixed-width
       cell so every label starts at the same x whether it follows a box, a stroke or a shape. */

    .colour-key .key-list {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-6);
    }

    .colour-key .key-list li {
        display: grid;
        grid-template-columns: 22px 1fr;
        align-items: center;
        column-gap: var(--space-8);
    }

    .colour-key .key-label {
        min-width: 0;
        overflow-wrap: anywhere;
    }

    /* Under its label, not beside it: a branch name can be long. */

    .colour-key .key-shared {
        grid-column: 2;
        color: var(--colour-muted);
        font-size: var(--font-size-11);
    }

    .colour-key .swatch {
        display: inline-block;
        width: 10px;
        height: 10px;
        border-radius: var(--radius-3);
        border: 2px solid;
        justify-self: center;
    }

    /* The overview draws a node as a filled rect with a stroke, so a branch swatch is one too. */

    .colour-key .branch-swatch {
        width: 14px;
        height: 10px;
        border-width: 1.5px;
    }

    /* A real stroke rather than a bordered box: the dash pattern is part of what an edge kind
       means, and a square cannot show it. */

    .colour-key .edge-swatch {
        justify-self: center;
    }

    .colour-key .shape-circle,
    .colour-key .shape-diamond {
        justify-self: center;
    }

    /* The AND/OR socket shapes, drawn rather than typed. They stand for the shapes the graph
       renders, so they are figures and not text - and the house rule keeps user-facing strings
       ASCII, which a box-drawing character is not. */

    .shape-circle,
    .shape-diamond {
        display: inline-block;
        width: 9px;
        height: 9px;
        border: 1.5px solid currentColor;
        vertical-align: -1px;
    }

    .shape-circle {
        border-radius: 50%;
    }

    .shape-diamond {
        transform: rotate(45deg);
    }
`;

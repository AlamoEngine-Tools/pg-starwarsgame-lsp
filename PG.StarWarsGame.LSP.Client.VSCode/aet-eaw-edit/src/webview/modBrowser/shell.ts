// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The Mod Browser's stylesheet: the rail, the list and entry pages, the tabs and the cards.

import styled from "styled-components";
import {
    dockChromeCss,
    dockHeaderCss,
    pillSelectCss,
    problemsPanelCss,
    searchPlateCss,
} from "../shared/dockChrome";
import { hoverGround, onSelected, onWash } from "../shared/grounds";
import { textureCanvasCss } from "../texture/textureCanvasCss";
import { soundCanvasCss } from "../sound/soundCanvasCss";

// VS Code's own colours, so the panel follows the theme, on the chrome the other panels share. The
// rail and the page are a fixed grid; the table and the rail scroll in place.
export const Shell = styled.div`
    ${dockChromeCss}
    ${dockHeaderCss}
    ${pillSelectCss}
    ${searchPlateCss}
    ${problemsPanelCss}
    ${textureCanvasCss}
    ${soundCanvasCss}

    display: grid;
    grid-template-columns: var(--rail-width, 260px) minmax(0, 1fr);
    height: 100vh;
    color: var(--colour-ink);
    background: var(--colour-editor-ground);
    font: var(--font-size-body) / 1.4 var(--font-family-ui);

    button {
        font: inherit;
        color: inherit;
    }
    .empty {
        padding: var(--space-12) var(--space-16);
        color: var(--colour-muted);
    }

    /* The rail: VS Code's tree, given more air (#497). 24px rows, 16px per level, 16px chevrons, a
       picture of what each node is, and an indent guide per level, shown while the pointer is over
       the tree or it has the focus, as the editor shows its own by default. A list of an outline is
       a band of its own. Dragged wider by its right edge. Only the rows in view are drawn: the
       heights and the room above a row here are the ones railSpan counts with. */
    .rail-frame {
        position: relative;
        display: grid;
        min-height: 0;
        border-right: var(--space-1) solid var(--colour-line);
        background: var(--colour-sidebar);
    }
    .resize-handle-e {
        position: absolute;
        top: 0;
        right: -3px;
        width: 6px;
        height: 100%;
        cursor: ew-resize;
        z-index: 2;
    }
    .resize-handle-e:hover,
    .resize-handle-e:active {
        background: var(--colour-sash);
    }
    .rail {
        overflow: auto;
        padding: 0 0 var(--space-4);
        outline: none;
        /* What is pinned is above the rows under it, and below nothing outside the rail. */
        isolation: isolate;
    }
    /* The room above the first row scrolls with it: padding would hold a pinned row off the edge. */
    .rail::before {
        content: "";
        display: block;
        height: var(--space-4);
    }
    .node {
        position: relative;
        display: grid;
        grid-template-columns:
            var(--icon-size-16) var(--icon-size-16) minmax(0, 1fr)
            auto;
        align-items: center;
        gap: var(--space-4);
        box-sizing: border-box;
        height: 24px;
        padding: 0 var(--space-8) 0
            calc(var(--space-8) + var(--depth, 0) * var(--space-16));
        cursor: pointer;
        user-select: none;
        background: var(--fill, transparent);
    }
    .node:hover {
        --fill: var(--colour-hover);
        ${onWash}
    }
    .node.selected {
        --fill: var(--colour-selected);
        ${onSelected}
    }
    .node:focus {
        outline: var(--space-1) solid var(--colour-focus-outline);
        outline-offset: calc(-1 * var(--space-1));
    }
    .node.inert {
        color: var(--colour-faint);
        cursor: default;
    }
    .node.more {
        color: var(--colour-link);
    }
    /* An entry right under an outline's list draws no icon: its name follows its chevron. */
    .node.no-icon {
        grid-template-columns: var(--icon-size-16) minmax(0, 1fr) auto;
    }
    /* A list of an outline: a band a shade off the rail, a size up, with rail between bands. */
    .node.top {
        height: 32px;
        font-size: var(--font-size-larger);
        font-weight: 600;
        color: var(--colour-ink);
    }
    .node.top:not(.selected) {
        --fill: color-mix(in srgb, var(--colour-ink) 6%, var(--colour-sidebar));
    }
    .node.top:not(.selected):hover {
        --fill: var(--colour-hover);
        ${onWash}
    }
    /* A list of an outline below another, with rail between the bands, and the Relations fold. */
    .node.set-off {
        margin-top: var(--space-8);
    }
    /* The path of the topmost row stays in view, each level below the one above it, as in VS Code's
       tree: an open row is pinned for as long as its branch is in sight. A level's own colour may let
       what is under it through, so the rail's is laid beneath. */
    .node.pins {
        position: sticky;
        top: var(--pinned-top);
        z-index: calc(50 - var(--depth));
        background:
            linear-gradient(var(--fill, transparent), var(--fill, transparent)),
            var(--colour-sidebar);
    }
    /* The gap above the fold is part of the levels it sits in: their guides run through it. */
    .node.fold .guide {
        top: calc(-1 * var(--space-8));
    }
    /* A group of a list's rows: a campaign set. It reads as a heading of what is under it. */
    .node.group .label {
        font-weight: 600;
    }
    /* A name with what stands beside it: a campaign as it is played, then its own name. */
    .node .named {
        display: flex;
        gap: var(--space-8);
        min-width: 0;
        overflow: hidden;
    }
    .node .named .label {
        flex: 0 1 auto;
    }
    .node .aside {
        flex: 1 1 0;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--colour-muted);
    }
    .node.selected .aside {
        color: inherit;
    }
    /* A reference is marked beside its count: its rows are each an entry of their own. */
    .node .reference-mark {
        display: inline-flex;
        vertical-align: middle;
        margin-right: var(--space-4);
        color: var(--colour-muted);
    }
    /* One line per level, through the middle of that level's chevron. */
    .node .guide {
        position: absolute;
        top: 0;
        bottom: 0;
        left: calc(
            var(--space-8) + var(--level) * var(--space-16) +
                var(--icon-size-16) / 2
        );
        width: var(--space-1);
        background: var(--colour-indent-guide);
        opacity: 0;
    }
    .rail:hover .node .guide,
    .rail:focus-within .node .guide {
        opacity: 1;
    }
    .node .twisty,
    .node .node-icon {
        display: grid;
        place-items: center;
    }
    .node .twisty.at-limit {
        color: var(--colour-faint);
        cursor: default;
    }
    .node .node-icon {
        color: var(--colour-muted);
    }
    .node .label {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .node .count {
        color: var(--colour-muted);
        font-size: var(--font-size-11);
        font-variant-numeric: tabular-nums;
    }

    /* The page: its tabs, the breadcrumb, what the active tab shows, and the open list's search. */
    .page {
        display: grid;
        grid-template-rows: auto auto minmax(0, 1fr) auto;
        min-width: 0;
        min-height: 0;
    }
    /* A localisation page: the grid fills the page's content row and scrolls inside itself. */
    .loc-page {
        position: relative;
        min-width: 0;
        min-height: 0;
        overflow: hidden;
    }
    .crumbs {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-6);
        padding: var(--space-6) var(--space-16);
        border-bottom: var(--space-1) solid var(--colour-line);
    }
    .crumb-step {
        display: inline-flex;
        align-items: center;
        gap: var(--space-6);
    }
    .crumbs .crumb {
        border: 0;
        background: none;
        padding: 0;
        cursor: pointer;
        color: var(--colour-link);
    }
    .crumbs .sep {
        display: inline-flex;
        color: var(--colour-muted);
    }
    .crumbs .end {
        margin-left: auto;
        color: var(--colour-muted);
    }
    .data-table .tag {
        margin-left: var(--space-6);
    }

    /* The search plate on the table's corner: above the foot it is drawn in, and clear of the
       table's scroll bars, which run along the same two edges. Room past the last row, so that row
       can be scrolled out from under the plate. */
    .data-table-foot {
        position: relative;
    }
    .data-table-foot > .search-plate.floating {
        right: var(--space-16);
        bottom: calc(100% + var(--space-16));
    }
    .data-table-frame:has(> .data-table-foot > .search-plate)
        > .data-table-scroll {
        padding-bottom: calc(var(--space-24) * 2);
    }

    /* An entry's preview: the shared layout grid and the action tiles beside it - or above it, as
       one row, when the panel is too narrow. Cell sizes come in as inline styles from PREVIEW_CELL. */
    /* The grid and the actions take the height they need and no more; the tab scrolls when they
       need more than it has. */
    .preview {
        display: grid;
        grid-template-rows: auto auto;
        align-content: start;
        gap: var(--space-16);
        padding: var(--space-16);
        overflow: auto;
        min-height: 0;
    }
    .preview:not(.beside) .preview-actions {
        order: -1;
    }
    .preview.beside {
        grid-template-columns: minmax(0, 1fr) auto;
        grid-template-rows: auto;
        align-items: start;
    }
    /* The relations tile (#347): each relation under its own name and count, its entries below. */
    .relation-group + .relation-group {
        border-top: var(--space-1) solid var(--colour-line);
    }
    .relation-group-head {
        display: flex;
        align-items: center;
        gap: var(--space-6);
        padding: var(--space-4) var(--space-12) var(--space-2);
        color: var(--colour-muted);
        font-size: var(--font-size-11);
    }
    .relation-group-head .section-count {
        margin-left: auto;
    }
    /* The page header's notice of the tiles a page gained since its layout was saved. */
    .crumbs .crumb-tools {
        display: inline-flex;
        align-items: center;
        gap: var(--space-12);
        color: var(--colour-ink);
    }
    .crumbs .new-tiles {
        display: inline-flex;
        align-items: center;
        gap: var(--space-4);
        color: var(--colour-warning);
    }
    .crumbs .arranging-note {
        color: var(--colour-link);
    }
    /* The arrange mode's side panel (#347), where the action tiles stand otherwise. */
    .preview.arranging {
        grid-template-columns: minmax(0, 1fr) 220px;
    }
    .arrange-panel {
        display: flex;
        flex-direction: column;
        gap: var(--space-8);
        padding: var(--space-12);
        border: var(--space-1) solid var(--colour-line-strong);
        border-radius: var(--radius-6);
        background: var(--colour-panel);
    }
    .arrange-head {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
    }
    .arrange-note {
        color: var(--colour-muted);
        font-size: var(--font-size-11);
    }
    .arrange-columns {
        display: flex;
        align-items: center;
        gap: var(--space-6);
    }
    .arrange-count {
        min-width: var(--space-24);
        text-align: center;
    }
    .arrange-add {
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .arrange-add li {
        display: flex;
        align-items: center;
    }
    .arrange-add-row {
        display: flex;
        flex: 1;
        align-items: center;
        gap: var(--space-8);
        padding: var(--space-4) var(--space-6);
        border: 0;
        border-radius: var(--radius-3);
        background: none;
        color: inherit;
        font: inherit;
        text-align: left;
        cursor: pointer;
    }
    .arrange-add-row:hover:not(:disabled) {
        ${hoverGround}
    }
    .arrange-add-row:disabled {
        color: var(--colour-faint);
        cursor: default;
    }
    .arrange-add-row .arrange-note,
    .arrange-add-row .arrange-badge {
        margin-left: auto;
    }
    .arrange-badge {
        padding: 0 var(--space-6);
        border-radius: var(--radius-6);
        background: var(--colour-action);
        color: var(--colour-action-ink);
        font-size: var(--font-size-11);
    }
    .arrange-foot {
        display: flex;
        flex-direction: column;
        gap: var(--space-6);
        margin-top: auto;
    }
    .size-check {
        display: inline-flex;
        width: var(--space-16);
    }
    /* The action tiles keep the shared grid's centring in their column, set apart from the
       content tiles beside them. */

    /* The entry's header is the one tile set apart, as the reference's identity tile is: the same
       panel frame as its neighbours, washed with the theme's accent and edged along the top in it,
       as the editor marks its active tab. A tint rather than a fill, so the tags and the links in
       it keep their own colours and their contrast in every theme. */
    .entry-head {
        border-color: color-mix(
            in srgb,
            var(--colour-action) 45%,
            var(--colour-line-strong)
        );
        border-top: var(--space-2) solid var(--colour-action);
        background: color-mix(
            in srgb,
            var(--colour-action) 8%,
            var(--colour-panel)
        );
        ${onWash}
    }
    .entry-head .panel-body {
        display: grid;
        align-content: start;
        gap: var(--space-8);
        padding: var(--space-12);
    }
    .entry-title {
        margin: 0;
        font-size: var(--font-size-16);
        font-weight: 600;
        overflow-wrap: anywhere;
    }
    .card {
        display: inline-grid;
        gap: var(--space-8);
    }

    /* A schema element's documentation: its properties, then its description and its notes, which
       wrap. An enum value is said, not opened, so it reads as text rather than as a link. */
    .documentation {
        display: grid;
        gap: var(--space-8);
        align-content: start;
    }
    .documentation .doc-text {
        margin: 0;
        white-space: pre-line;
    }
    .documentation .doc-notes {
        display: grid;
        gap: var(--space-4);
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .entry-row.plain {
        /* A list item, not a button: sized as a button is, so its padding does not overflow. */
        box-sizing: border-box;
        cursor: default;
    }
    .entry-row.plain:hover {
        background: none;
    }
    .entry-row.plain .entry-name {
        color: var(--colour-ink);
    }
    /* An enum value's value beside its name, where the engine uses another. */
    .entry-row.plain .entry-value {
        margin-left: var(--space-8);
        color: var(--colour-muted);
        font-family: var(--font-family-code);
    }

    @media (max-width: 700px) {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: 40vh minmax(0, 1fr);
        .rail-frame {
            border-right: 0;
            border-bottom: var(--space-1) solid var(--colour-line);
        }
        .resize-handle-e {
            display: none;
        }
    }
`;

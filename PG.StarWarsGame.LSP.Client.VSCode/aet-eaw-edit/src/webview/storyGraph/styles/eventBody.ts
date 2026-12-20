// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The body of an event node: its bands, its strips of rewards and its rows of fields.

import { onTint } from "../../shared/grounds";
import { EVENT_BAND_H, EVENT_ROW_H, EVENT_STRIP_H } from "../editor/node";
import styled from "styled-components";
import { LIFECYCLE_TOKENS } from "../palette";

/**
 * Blueprint-style node body: every trigger/reward field lives here now, editable in place - no
 * more side panel. Every interactive element is wrapped in `Drag.NoDrag` (rete-react-plugin's own
 * mechanism, used internally by its context-menu search input): rete's `NodeView` attaches a plain
 * pointerdown listener to the whole node element with no target check, so without this an input
 * click/drag-to-select-text would be swallowed as a "move the node" gesture instead.
 */
export const EventBody = styled.div<{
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
    padding: 0 0 var(--space-6);
    font-size: var(--font-size-11);
    /* Simulation overlay: fire count, top-right, outside the border so it never covers the name. */

    .fire-badge {
        position: absolute;
        top: -9px;
        right: -6px;
        min-width: 18px;
        height: 18px;
        padding: 0 5px;
        border-radius: 9px;
        box-sizing: border-box;
        background: var(--lifecycle-fired, var(--colour-badge));
        color: var(--colour-badge-ink);
        font-size: var(--font-size-10, 10px);
        font-weight: bold;
        line-height: 18px;
        text-align: center;
        pointer-events: none;
    }

    /* Simulation overlay: an armed clock or flag gate as a meter along the bottom edge, filling
       as the gate closes. A flag gate with no measurable progress draws the label only. */

    .gate-meter {
        position: absolute;
        left: 0;
        right: 0;
        bottom: -1px;
        height: 4px;
        background: color-mix(
            in srgb,
            var(--lifecycle-armed, var(--colour-warning)) 30%,
            transparent
        );
        border-radius: 0 0 var(--radius-6) var(--radius-6);
        overflow: hidden;
        pointer-events: none;
    }

    .gate-meter > span {
        display: block;
        height: 100%;
        background: var(--lifecycle-armed, var(--colour-warning));
    }

    .gate-label {
        position: absolute;
        right: var(--space-4);
        bottom: var(--space-4);
        font-size: var(--font-size-10, 10px);
        color: var(--colour-muted);
        pointer-events: none;
    }

    /* Simulation overlay: a breakpoint as the editor's own red dot, in the gutter position - the
       top-left corner, outside the border like the fire badge opposite. */

    .bp-mark {
        position: absolute;
        top: -7px;
        left: -7px;
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: var(--colour-breakpoint);
        border: 2px solid var(--colour-panel);
        box-sizing: border-box;
        pointer-events: none;
    }

    font-family: var(--font-family-ui);
    cursor: default;

    ${(p) => (p.selected ? "outline: 2px solid var(--colour-focus); outline-offset: 2px;" : "")}
    /* Generated from LIFECYCLE_TOKENS, which the colour key swatches and the overview rects also read.
           These four rules, those swatches and a hex mirror for the canvas used to be three separate
           copies of one mapping, kept in step by hand. */
    ${Object.entries(LIFECYCLE_TOKENS)
        .map(
            ([lifecycle, token]) =>
                `&.lc-${lifecycle} { border-color: var(${token}); }`,
        )
        .join("\n    ")}
    &.unreachable {
        opacity: 0.5;
    }

    /* Nobody has verified this type against the game. The dashed border predates the note model
       and readers already know it, so it stayed. */

    &.untested {
        border-style: dashed;
    }

    /* The engine accepts this type and then ignores it, or does the wrong thing with it. Louder
       than untested, because the node is not merely unverified - it does not work. */

    &.note-bugged {
        border-color: var(--colour-error);
        border-style: dashed;
    }

    /* Still works, something replaced it. Struck through the way the editor marks a deprecated
       symbol anywhere else, rather than inventing a second vocabulary for the same idea. */

    &.note-deprecated .title {
        text-decoration: line-through;
    }

    /* The headband: the trigger's family colour (set inline), its type over the event's name, and
       the node's buttons. It spans the card edge to edge; the rows below keep their inset. */

    .band {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        height: ${EVENT_BAND_H}px;
        box-sizing: border-box;
        flex-shrink: 0;
        padding: 0 var(--space-6) 0 var(--space-8);
        /* The card's own radius less its 2px border, so the band follows the inside of the
           corner instead of poking through it. */
        border-radius: calc(var(--radius-6) - 2px) calc(var(--radius-6) - 2px) 0
            0;
        /* The band is its trigger's colour washed into the panel: see bandBg. */
        ${onTint}
    }

    .band-text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
    }

    .band-type,
    .band-name {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-width: 0;
    }

    .band-type .type-empty {
        padding: 0;
        border: none;
    }

    /* Same Drag.NoDrag wrapper-span problem as .row > span: the wrappers are plain inline spans,
       so a long title never shrinks and pushes the icon buttons out of the node. In the name line
       the first span wraps the rename box (flexes and shrinks); everywhere else a span wraps an
       icon button (keeps its natural size). */

    .band > span,
    .band-name > span {
        flex-shrink: 0;
        display: flex;
        min-width: 0;
    }

    .band-name > span:first-of-type {
        flex: 1;
    }

    .band .title,
    .band input.title-edit {
        flex: 1;
        min-width: 0;
        font-weight: bold;
        font-size: var(--font-size-12);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    /* The title is the node's drag handle - grab it to move the node (rename is a button of its own). */

    .band .title {
        cursor: move;
    }

    .band input.title-edit {
        background: var(--colour-input);
        color: var(--colour-input-ink);
        border: var(--space-1) solid var(--colour-focus);
        font-size: var(--font-size-11);
        font-family: inherit;
        padding: 0 var(--space-2);
    }

    .band button {
        flex-shrink: 0;
        background: transparent;
        border: none;
        color: var(--colour-muted);
        cursor: pointer;
        padding: 0 var(--space-2);
        font-size: var(--font-size-11);
        line-height: 1.6;
    }

    .band button:hover {
        color: var(--colour-editor-ink);
    }

    .band button.danger:hover {
        color: var(--colour-critical);
    }

    /* A type as its node names it, in the band and in the strip: the glyph in the family colour
       (set inline), then the name. */

    .type-name {
        display: inline-flex;
        align-items: center;
        gap: var(--space-4);
        min-width: 0;
    }

    .type-glyph {
        display: inline-flex;
        flex-shrink: 0;
    }

    .type-name-text {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    /* The reward's strip: the Reward section's head, washed in the reward's colour with an edge
       of it (set inline). Empty, it is the dashed place a reward tile is dropped. */

    .reward-strip {
        position: relative;
        display: flex;
        align-items: center;
        gap: var(--space-4);
        height: ${EVENT_STRIP_H}px;
        box-sizing: border-box;
        flex-shrink: 0;
        padding: 0 var(--space-8);
        border-top: var(--space-1) solid var(--colour-line);
        /* The strip is its reward's colour washed into the panel: see fadedBg. */
        ${onTint}
    }

    .reward-strip > span:first-of-type {
        flex: 1;
        min-width: 0;
        display: flex;
    }

    .strip-toggle {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: var(--space-4);
        cursor: pointer;
    }

    .strip-toggle .type-name-text {
        font-weight: 600;
    }

    .strip-summary {
        flex: 1;
        min-width: 0;
        color: var(--colour-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .reward-strip.empty {
        border-top: none;
        padding: var(--space-2) var(--space-6);
    }

    .strip-drop {
        flex: 1;
        min-width: 0;
        height: 100%;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        gap: var(--space-4);
        padding: 0 var(--space-6);
        border: var(--space-1) dashed var(--colour-line);
        border-radius: var(--radius-3);
        color: var(--colour-muted);
        font-style: italic;
        overflow: hidden;
        white-space: nowrap;
    }

    .row {
        display: flex;
        align-items: center;
        gap: var(--space-4);
        height: ${EVENT_ROW_H}px;
        box-sizing: border-box;
        padding: 0 var(--space-8);
        flex-shrink: 0;
    }

    .row label {
        width: 72px;
        flex-shrink: 0;
        color: var(--colour-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .row.section-head {
        border-top: var(--space-1) solid var(--colour-line);
    }

    .section-toggle {
        flex: 1;
        min-width: 0;
        align-self: center;
        cursor: pointer;
        font-weight: bold;
        font-size: var(--font-size-10);
        letter-spacing: 0.5px;
        text-transform: uppercase;
        color: var(--colour-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .section-toggle:hover {
        color: var(--colour-editor-ink);
    }

    /* Drag.NoDrag's own wrapper is an unstyleable <span> - flex it via the child combinator so the
       control it wraps still fills the row like every other field. */

    .row > span {
        flex: 1;
        min-width: 0;
        display: flex;
    }

    .row select,
    .row input[type="text"] {
        flex: 1;
        min-width: 0;
        font-size: var(--font-size-11);
        font-family: inherit;
        background: var(--colour-input);
        color: var(--colour-input-ink);
        border: var(--space-1) solid var(--colour-input-line);
        padding: 0 var(--space-2);
    }

    .row input[type="checkbox"] {
        margin: 0;
    }

    .row input.missing,
    .row select.missing {
        border-color: var(--colour-critical);
    }

    .row input:disabled,
    .row select:disabled {
        opacity: 0.7;
    }

    /* NoDrag wrappers around a row's buttons must not flex like the input wrappers. */

    .row > span:has(> button) {
        flex: 0 0 auto;
    }

    .row > .type-empty,
    .row > span > .type-empty {
        flex: 1;
        min-width: 0;
    }

    .row button.chip-remove:hover {
        color: var(--colour-critical);
    }

    .band .diag-badge {
        flex-shrink: 0;
        cursor: help;
    }

    /* Names the referenced project that owns this thread, next to the controls it disables. It
       reads as state rather than as a warning - nothing is wrong, the edit just belongs elsewhere -
       so it takes the muted foreground, not an error colour. */

    .band .ro-badge {
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        flex-shrink: 0;
        min-width: 0;
        max-width: 40%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: var(--font-size-10);
        color: var(--colour-muted);
        cursor: help;
    }

    /* Boolean rows lead with the checkbox; the label text takes the rest of the row. */

    .row > span:has(> input[type="checkbox"]) {
        flex: 0 0 auto;
    }

    .row .bool-label {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .row button.goto {
        flex-shrink: 0;
        background: transparent;
        border: none;
        color: var(--colour-muted);
        cursor: pointer;
        padding: 0 var(--space-2);
        font-size: var(--font-size-11);
    }

    .row button.goto:hover {
        color: var(--colour-focus);
    }

    /* same socket-offset rule as NodeBox - see the comment there for why calc(), not transform. The
       band's dots sit at its middle, so an edge meets the card at the event's name; the reward's
       dot at the middle of its strip, on the same right edge as the band's out. */

    .input-socket {
        position: absolute;
        left: -7px;
        top: ${EVENT_BAND_H / 2 - 7}px;
    }

    .output-socket {
        position: absolute;
        right: -7px;
        top: ${EVENT_BAND_H / 2 - 7}px;
    }

    .reward-socket {
        position: absolute;
        right: -7px;
        top: calc(50% - 7px);
    }

    /* A reward that could make an edge and has none yet: the dot as a ring. */

    .reward-socket.hollow [data-testid="socket"] {
        box-sizing: border-box;
        background: var(--colour-panel);
        border: 2px solid var(--colour-data-neutral);
        opacity: 1;
    }
`;

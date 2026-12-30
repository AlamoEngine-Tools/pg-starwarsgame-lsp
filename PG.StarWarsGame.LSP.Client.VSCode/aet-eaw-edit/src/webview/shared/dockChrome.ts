// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The chrome every dock in this extension is built from: titled sections, tiles, the search block,
// buttons and dialogs.
//
// One definition, interpolated into each editor's stylesheet, because these editors are meant to
// read as one application and they had already drifted apart twice: the credits step library and
// the file actions were two tile shapes in one dock, and `.tile-grid` meant one thing in the
// localisation editors and another in the story graph. Sharing the class names without sharing the
// rules is what allowed that - the names matched while the pixels did not.
//
// Colours stay out of here on purpose. Each editor tints its own tiles (the graph colours them by
// type family), and only the geometry has to agree for the two to look like the same product.
//
// The token layer is interpolated at the top of this block rather than imported by each panel
// separately: all five consumers already interpolate this stylesheet, so carrying the scale here
// gets it to every one of them without touching a single call site. The tile properties that used
// to be declared here in full now live in tokens.ts with the reasoning that fitted them.

import {
    hoverGround,
    inactiveSelectedGround,
    onSelected,
    onTint,
    onWash,
    selectedGround,
} from "./grounds";
import { tokensCss } from "./tokens";

export const dockChromeCss = `
${tokensCss}

    /* ── Fields ────────────────────────────────────────────────────────── */
    /* Every field's placeholder in the theme's own placeholder colour. Left to the browser it is a
       grey chosen for a light page, 2.13:1 on a dark theme's input. */
    ::placeholder { color: var(--colour-placeholder); }

    /* ── Sections ──────────────────────────────────────────────────────── */
    .dock-section { display: flex; flex-direction: column; gap: var(--space-6); margin-bottom: var(--space-12); }
    .dock-section:last-child { margin-bottom: 0; }
    /* No opacity. It multiplies with everything inside, and the heading colour already carries
       alpha of its own in some shipped themes - a count at 0.75 inside a heading at 0.65 measured
       2.53:1 against the dock, which is what the reader saw as "nigh invisible with a default
       visual studio dark skin". Uppercase, 11px and 600 is what makes this read as a heading; the
       colour finishes it. The opacity only made it unreadable.

       One heading for every dock section, foldable or not. There were two of these - this one
       muted, and .panel-section's in the link colour - for the same thing. */
    .dock-section-title {
        font-size: var(--font-size-11);
        font-weight: 600;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: var(--colour-heading);
        display: flex;
        align-items: center;
        gap: var(--space-4);
    }

    /* A foldable section's heading IS the button - the whole width of it, not just the chevron: a
       13px target beside a word that plainly names the thing is a target people miss. Transparent
       and borderless, because it is a heading that happens to be pressable rather than a button
       with a title in it. */
    button.dock-section-title {
        width: 100%;
        padding: 0;
        border: none;
        background: transparent;
        text-align: left;
        cursor: pointer;
    }
    button.dock-section-title:hover { color: var(--colour-heading-hover); }
    .dock-section-name { flex: 1; min-width: 0; }

    .dock-section-body {
        display: flex;
        flex-direction: column;
        gap: var(--space-12);
        /* Indented under its heading, so a fold reads as a group closing rather than as controls
           disappearing from a flat list. */
        padding-left: var(--space-2);
    }

    /* A VALUE, not a label - it is the one thing in the heading someone reads a number off, so it
       takes the ordinary foreground rather than the heading's muted one. */
    .dock-section-title .section-count {
        margin-left: auto;
        font-weight: normal;
        color: var(--colour-ink);
    }

    /* The right-hand end of a heading: chips, the count, and the section's own button, packed
       against the edge in a fixed order.

       ONE auto margin, and it lives here. Two of them - the count's and a chip's - split the free
       space between them, so a chip appearing shoved the count 88 pixels to the left and the thing
       the reader was looking at moved out from under their eye. Wrapped, the group grows leftwards
       and everything already in it stays exactly where it was. */
    .dock-section-title .title-end {
        margin-left: auto;
        display: inline-flex;
        align-items: center;
        gap: var(--space-4);
    }
    .dock-section-title .title-end .section-count { margin-left: 0; }

    /* ── Tiles ─────────────────────────────────────────────────────────── */
    /* Fixed size, not fluid. A grid that resizes its tiles as the dock is dragged means every tile
       moves and re-wraps continuously, which is noise; a fixed tile that stays put and gains a
       third column at one known width is calmer to use and to scan. The width is half the dock's
       default content width, so two fit without a gap at the size the dock opens at. */
    .tile-grid {
        display: grid;
        /* auto-FILL, not auto-fit: every group keeps the same column count whether or not it has a
           tile for each, so a three-tile group and a two-tile group below it line up. (auto-fit
           collapses the empty track, which re-centres each group independently and leaves the
           sections visibly out of step.) The whole track block is then centred, so leftover width
           sits evenly either side instead of all against the left edge. The column count, and the
           gaps in it, are worked out from the dock's own width. */
        grid-template-columns: repeat(auto-fill, var(--dock-tile-w));
        grid-auto-rows: var(--dock-tile-h);
        justify-content: center;
        gap: var(--dock-tile-gap);
    }

    .dock-tile {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: var(--space-4);
        padding: var(--space-8) var(--space-6);
        border-radius: var(--radius-6);
        border: var(--space-1) solid var(--colour-line-strong);
        background: var(--colour-panel);
        color: var(--colour-ink);
        font-family: var(--font-family-ui);
        font-size: var(--font-size-body);
        cursor: pointer;
        text-align: center;
        min-width: 0;
        overflow: hidden;
    }
    .dock-tile:hover:not(:disabled) {
        background: var(--colour-toolbar-hover);
        border-color: var(--colour-focus);
    }
    .dock-tile:focus-visible { outline: var(--space-1) solid var(--colour-focus); }
    /* An action that does not apply here stays, greyed, with its reason under the label. */
    .dock-tile:disabled { cursor: default; color: var(--colour-faint); background: transparent; border-color: var(--colour-line); }
    .dock-tile:disabled .tile-badge { font-family: inherit; border: 0; padding: 0; }
    .dock-tile[draggable="true"] { cursor: grab; }
    .dock-tile[draggable="true"]:active { cursor: grabbing; }
    .dock-tile .tile-glyph { font-size: var(--icon-size-18); line-height: 1; }
    /* An SVG glyph takes no font size, so the tile states its box: every tile's glyph is one size. */
    .dock-tile .tile-glyph svg { width: var(--icon-size-18); height: var(--icon-size-18); display: block; }
    /* A tile carrying a badge has three stacked things in it, so its label gets one line; without
       one it can have two. Either way the tile is the same height and nothing is cut off. */
    .dock-tile.with-badge .tile-label { -webkit-line-clamp: 1; }
    .dock-tile .tile-label {
        max-width: 100%;
        /* Wrap rather than truncate, but the tile has a fixed height now, so a very long type name
           is clamped to two lines and reads in full from the tooltip every tile already carries. */
        white-space: normal;
        overflow-wrap: anywhere;
        word-break: break-word;
        line-height: 1.2;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
    }
    /* The raw token a tile stands for, in the monospace the file itself would show it in. */
    .dock-tile .tile-badge {
        font-family: var(--font-family-code);
        font-size: var(--font-size-smallest);
        padding: 0 var(--space-4);
        border: var(--space-1) solid var(--colour-line);
        border-radius: var(--radius-3);
        color: var(--colour-muted);
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    /* A control and its label are a pair and sit close; the gap BETWEEN fields is what the
       section body sets, and it is larger. Three pixels here had the label almost touching the
       control above it, so a run of settings read as one block of text with sliders in it. */
    .field { display: flex; flex-direction: column; gap: var(--space-4); }
    .field select, .field input[type=text] { width: 100%; }
    /* Room to actually grab. A range input defaults to a track a few pixels tall inside a box the
       browser sizes to the thumb, which in a settings panel reads as a hairline. */
    .field input[type=range] { width: 100%; height: 18px; margin: 0; }
    .field .btn { width: 100%; padding: var(--space-4) var(--space-12); }
    /* A row, so a label can carry a checkbox on its left and a readout on its right. Laid out the
       way a section title is: the count goes to the far edge. Without that they simply butted up
       against the label - "Wind speed1.0", "Light around45 deg" - which read as a missing space. */
    .field-label { display: flex; align-items: center; gap: var(--space-4); font-size: var(--font-size-smaller); color: var(--colour-muted); }

    /* The mark on a label that has more to say. Sized and coloured like the text around it until
       it has a warning to carry, so a panel with nothing wrong on it stays quiet. */
    .info-badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 15px;
        height: 15px;
        padding: 0;
        flex-shrink: 0;
        border: none;
        border-radius: var(--radius-round);
        background: transparent;
        color: inherit;
        cursor: pointer;
    }
    .info-badge:hover, .info-badge:focus-visible {
        background: var(--colour-toolbar-hover);
    }
    .info-badge svg { flex-shrink: 0; }
    .info-badge.sev-warning { color: var(--colour-warning); }
    .info-badge.sev-error { color: var(--colour-error); }

    /* The BUBBLE's own styles are not here. This block is interpolated into a styled.div, so
       everything in it is scoped to that element - and the bubble is portalled to the document
       body, outside it. It carries its own global styles instead; see InfoBadge.tsx. */

    /* A slider that has one position worth returning to, marked at the middle of its track.
       Drawn OVER the input rather than under it, because a range input paints its own track and
       would bury the mark; the thumb covers it when it is parked there, which is the one moment
       nobody needs to see it. */
    .detent-track { position: relative; display: block; }
    .detent-track > input[type=range] { width: 100%; }
    .detent-track::after {
        content: '';
        position: absolute;
        left: 50%;
        top: 50%;
        width: 2px;
        height: 9px;
        transform: translate(-50%, -50%);
        border-radius: var(--radius-pill);
        background: var(--colour-muted);
        opacity: 0.55;
        pointer-events: none;
    }

    /* The .panel-section family lived here: a second chrome for a dock section, differing from
       .dock-section on gap, on body spacing and on which colour role the heading took. Both meant
       the same thing, so they are one now - see .dock-section above and DockSection.tsx. */
    .field-label .section-count { margin-left: auto; color: var(--colour-ink); }
    /* The sentence under a control that says what it does. It is support, not content, so it is
       quieter and tighter than the setting it explains. */
    .field-note {
        font-size: var(--font-size-smaller);
        line-height: 1.35;
        color: var(--colour-muted);
    }
    /* The same sentence, when it is telling the reader something is off rather than explaining
       the control. Warning colour and no other change: it has to read as the same kind of text in
       the same place, or it becomes an alert the eye has to deal with on every glance. */
    .field-warn {
        font-size: var(--font-size-smaller);
        line-height: 1.35;
        color: var(--colour-warning);
    }
    /* A colour well, not a form control. The browser renders a colour input as a wide bordered
       button with a swatch inside it, which took a whole row for one colour.
       No backticks in this file: it is one big template literal.

       NEVER put one inside a .field-label. The label carries opacity 0.7, and opacity composites
       the WHOLE SUBTREE as a group - a swatch cannot opt back out with an opacity of its own, so it
       renders a colour that is not the one stored. Measured: a stored #ffffff drew as #bdbdbd. Put
       the label and the well side by side in a .view-row instead. */
    .field input[type=color], .field-label input[type=color] {
        margin-left: auto;
        width: 28px;
        height: 20px;
        padding: 0;
        flex-shrink: 0;
        border: var(--space-1) solid var(--colour-line-strong);
        border-radius: var(--radius-3);
        background: none;
        cursor: pointer;
    }
    .field input[type=range] { flex: 1; min-width: 0; }
    /* Controls side by side on one line - a colour well beside its name, a card's buttons. See ViewRow. */
    .view-row {
        display: flex;
        align-items: center;
        gap: var(--space-4);
        flex-wrap: wrap;
    }
    .check-field {
        display: flex;
        align-items: flex-start;
        gap: var(--space-6);
        cursor: pointer;
        line-height: 1.35;
    }
    .check-field input[type=checkbox] { margin-top: var(--space-2); flex-shrink: 0; }
    .check-detail { color: var(--colour-muted); }

    /* A one-of-N choice as joined buttons: the alternatives stay visible, and switching is one
       press rather than open-then-pick. Segments share their borders, so the group reads as one
       control rather than as a row of separate buttons. */
    .mode-selector { display: inline-flex; width: 100%; }
    /* Sized from the label, then the spare room shared: equal zero-basis segments cut "100x50" to
       "10..." beside "24" while the row still had space. */
    .mode-selector button {
        flex: 1 1 auto;
        min-width: 0;
        padding: var(--space-2) var(--space-6);
        border: var(--space-1) solid var(--colour-line);
        border-right-width: 0;
        background: var(--colour-action-2);
        color: var(--colour-ink);
        font-size: var(--font-size-smaller);
        line-height: 1.5;
        cursor: pointer;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    /* A segment that cannot be chosen. It had no disabled styling at all, so the model's own
       camera on a model that carries none looked exactly like the four presets beside it - offered,
       pressable, and doing nothing. Disable-don't-hide only works if disabled is visible. */
    .mode-selector button:disabled {
        opacity: 0.4;
        cursor: default;
    }
    .mode-selector button:disabled:hover {
        background: var(--colour-action-2);
    }

    .mode-selector button:first-child { border-radius: var(--radius-3) 0 0 var(--radius-3); }
    .mode-selector button:last-child { border-right-width: var(--space-1); border-radius: 0 var(--radius-3) var(--radius-3) 0; }
    .mode-selector button:hover {
        background: var(--colour-action-2-hover);
    }
    .mode-selector button.active {
        background: var(--colour-action);
        color: var(--colour-action-ink);
        border-color: var(--colour-action-edge);
    }
    /* The neighbour's shared edge, so the selected segment is not outlined by the one before it. */
    .mode-selector button.active + button { border-left-color: var(--colour-action-edge); }

    /* ── Buttons ───────────────────────────────────────────────────────── */
    .btn {
        /* A row, so a button can carry a codicon beside its label without the two colliding. */
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: var(--space-4);
        padding: var(--space-4) var(--space-12);
        border-radius: var(--radius-3);
        border: var(--space-1) solid var(--colour-action-line);
        background: var(--colour-action-2);
        box-shadow: 0 1px 0 rgba(0, 0, 0, 0.25);
        color: var(--colour-action-2-ink);
        font-family: var(--font-family-ui);
        font-size: var(--font-size-body);
        cursor: pointer;
    }
    .btn.primary {
        background: var(--colour-action);
        color: var(--colour-action-ink);
    }
    .btn:hover:not(:disabled) { filter: brightness(1.1); }
    .btn:disabled { opacity: 0.5; cursor: default; }
    /* For a button whose glyph IS the label - a transport control, say. The .icon-btn language is
       for toolbars, where a row of borderless glyphs reads as a toolbar; standing alone in a
       settings pane the same button reads as an ornament, because nothing says it can be pressed. */
    .btn.compact { padding: var(--space-4) var(--space-8); }

    /* ── The page toolbar ──────────────────────────────────────────────── */
    /* Across the top of the page, above the canvas and the dock alike. It never shrinks: the page
       under it gives way, or a narrow window would squeeze the one row every action is on. A row
       too narrow for both ends wraps the right end under the left one. */
    .page-toolbar {
        flex-shrink: 0;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-4) var(--space-12);
        padding: var(--space-6) var(--space-12);
        background: var(--colour-editor-ground);
        border-bottom: var(--space-1) solid var(--colour-line);
        font-family: var(--font-family-ui);
        font-size: var(--font-size-body);
    }
    .page-toolbar-start,
    .page-toolbar-end {
        display: flex;
        align-items: center;
        gap: var(--space-8);
        min-width: 0;
    }
    .page-toolbar-end { gap: var(--space-4); margin-left: auto; }

    .page-toolbar .icon-btn { font-size: var(--icon-size-16); }
    .page-toolbar .icon-btn .codicon { font-size: var(--icon-size-16); }

    /* ── Dialogs ───────────────────────────────────────────────────────── */
    .modal-backdrop {
        position: fixed;
        inset: 0;
        z-index: 40;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(0, 0, 0, 0.45);
    }
    /* A moved dialog is positioned by the hook, so the backdrop must stop centring it. */
    .modal {
        position: relative;
        /* border-box, so the width the resize hook writes back is the width it measured. This
           webview has no global box-sizing reset (the story graph does), so a content-box dialog
           grew by its own padding and border the instant it was first dragged. */
        box-sizing: border-box;
        min-width: 280px;
        max-width: min(440px, 90vw);
        max-height: 85vh;
        /* hidden, not auto: the box itself must never scroll, or the absolutely-positioned resize
           handles scroll away with it - and anything overhanging its edges gets clipped. The body
           scrolls instead, which also keeps the title bar and the buttons pinned. */
        overflow: hidden;
        display: flex;
        flex-direction: column;
        gap: var(--space-8);
        /* Coupled to .modal-title below, which pulls out over exactly this padding to meet the
           dialog's edges. The two are one measurement: change this and the title's negative margin
           has to follow, or the bar stops reaching the edge. */
        padding: var(--space-12) var(--space-16);
        border-radius: var(--radius-6);
        border: var(--space-1) solid var(--colour-line-strong);
        background: var(--colour-panel);
        box-shadow: 0 6px 24px rgba(0, 0, 0, 0.4);
    }
    /* The title bar is the drag handle, so it has to LOOK like one - a flat, full-bleed bar in the
       host's own title-bar colours, which is where a user already expects to grab a window. Pulled
       out over the dialog's padding to meet its edges. */
    .modal-title, .modal > h2.drag-handle {
        /* Derived from the dialog's padding rather than restated, so the bar cannot come adrift
           from the edge it is supposed to meet. */
        margin: calc(var(--space-12) * -1) calc(var(--space-16) * -1) 0;
        /* Horizontally the same inset as the dialog body, so the title sits over the content it
           names. It used to be 14px against the body's 16px, leaving the title 2px to the left of
           everything beneath it. */
        padding: var(--space-6) var(--space-16);
        /* The dialog's radius less its border, or the bar's corners sit proud of the dialog's. */
        border-radius: calc(var(--radius-6) - var(--space-1)) calc(var(--radius-6) - var(--space-1)) 0 0;
        border-bottom: var(--space-1) solid var(--colour-title-line);
        background: var(--colour-title);
        color: var(--colour-title-ink);
        font-weight: 600;
        font-size: 1em;
    }
    .drag-handle { cursor: move; user-select: none; touch-action: none; }

    /* The only thing a dialog is allowed to vary: how much room its content needs. Everything else -
       padding, radius, border, shadow, title bar, handles - is the same box, or they drift into two
       designs that merely resemble each other. */
    .modal.modal-wide { min-width: 380px; max-width: min(560px, 90vw); }

    /* Eight grips: four edges, four corners, all wholly inside the box so nothing is clipped.

       The class is namespaced on purpose. The dock's width sash already owns a bare '.resize-handle'
       (see locGridStyles), which is interpolated after this block at equal specificity - so a shared
       name let it win and flatten all eight of these into its own 6px full-height strip on the left
       edge. Every handle then sat on top of the others at the same place, and the dialog looked as
       though only its left border resized. */
    .modal-resize { position: absolute; touch-action: none; z-index: 2; }
    .modal-resize-n { top: 0; left: 10px; right: 10px; height: 6px; cursor: ns-resize; }
    .modal-resize-s { bottom: 0; left: 10px; right: 10px; height: 6px; cursor: ns-resize; }
    .modal-resize-w { left: 0; top: 10px; bottom: 10px; width: 6px; cursor: ew-resize; }
    .modal-resize-e { right: 0; top: 10px; bottom: 10px; width: 6px; cursor: ew-resize; }
    .modal-resize-nw { top: 0; left: 0; width: 12px; height: 12px; cursor: nwse-resize; }
    .modal-resize-ne { top: 0; right: 0; width: 12px; height: 12px; cursor: nesw-resize; }
    .modal-resize-sw { bottom: 0; left: 0; width: 12px; height: 12px; cursor: nesw-resize; }
    .modal-resize-se {
        bottom: 0;
        right: 0;
        width: 14px;
        height: 14px;
        cursor: nwse-resize;
        /* Two hairlines in the corner - the conventional grip, without shipping an image. */
        background:
            linear-gradient(135deg, transparent 50%,
                var(--colour-line-strong) 50% 60%, transparent 60%),
            linear-gradient(135deg, transparent 70%,
                var(--colour-line-strong) 70% 80%, transparent 80%);
    }

    /* The flexible part: the title bar and the buttons keep their height and the body takes what is
       left, scrolling when the content needs more. min-height:0 because a flex item will not shrink
       below its content without it, which would push the buttons out of a resized dialog. */
    .modal-body {
        display: flex;
        flex-direction: column;
        gap: var(--space-8);
        flex: 1 1 auto;
        min-height: 0;
        overflow-y: auto;
    }
    .modal-note { margin: 0; color: var(--colour-muted); font-size: var(--font-size-smaller); line-height: 1.35; }

    /* A form dialog: a field or two, never resized, so nothing needs clipping - and a field's
       dropdown must be free to hang below the body instead of scrolling inside it. */
    .modal.modal-form,
    .modal.modal-form .modal-body { overflow: visible; }
    .modal-form .modal-buttons { justify-content: flex-end; }
    /* Answers that act at once, on the left; the auto margin pushes Cancel and OK to the right. */
    .modal-actions { display: flex; gap: var(--space-4); margin-right: auto; }
    .modal-form .form-row { display: flex; gap: var(--space-4); align-items: center; }
    .modal-form .form-row .integer-field { flex: 0 0 auto; width: 120px; }

    /* A whole-number field: the text between a decrement and an increment button. */
    .integer-field {
        display: flex;
        align-items: center;
        gap: var(--space-2);
    }
    .integer-field input {
        flex: 1 1 auto;
        min-width: 0;
        text-align: right;
        font-variant-numeric: tabular-nums;
    }
    .integer-field input[aria-invalid="true"] {
        outline: var(--space-1) solid var(--colour-invalid-line);
    }

    .modal-title, .modal > h2.drag-handle, .modal-buttons, .dialog-actions,
    .modal-pinned { flex: 0 0 auto; }

    /* Content that stays put while the body scrolls - for whatever the rest of the dialog is about,
       and for the messages explaining why its confirm button is disabled.

       The rule belongs here rather than on the first scrolling section: it marks where the fixed
       part ends, so scrolled content passes under a visible edge instead of appearing to slide out
       from beneath the text above it. */
    .modal-pinned {
        display: flex;
        flex-direction: column;
        gap: var(--space-8);
        padding-bottom: var(--space-8);
        border-bottom: var(--space-1) solid var(--colour-line);
    }
    .modal-buttons { display: flex; align-items: center; gap: var(--space-8); }

    /* A one-line hint that shares the button row, so it stays readable however the body is scrolled
       or the dialog resized - a hint about what confirming will do is worth nothing once it has
       scrolled out of sight. The auto margin is what pushes the buttons to the right.

       Only for one-liners. A note that explains a control belongs beside that control, in the body. */
    .modal-footnote {
        display: flex;
        align-items: center;
        gap: var(--space-6);
        margin: 0 auto 0 0;
        color: var(--colour-muted);
        font-size: var(--font-size-smaller);
        line-height: 1.35;
    }
    .modal-footnote svg { width: var(--icon-size-14); height: var(--icon-size-14); flex: 0 0 auto; }

    /* Aligned to the first line rather than centred: the message can wrap, and a centred icon then
       drifts into the middle of the text block. */
    .field-error {
        display: flex;
        align-items: flex-start;
        gap: var(--space-6);
    }
    .field-error .codicon { font-size: var(--icon-size-14); flex: 0 0 auto; margin-top: var(--space-2); }

    .choice-list { display: flex; flex-direction: column; gap: var(--space-4); }
    .choice {
        display: grid;
        grid-template-columns: auto auto 1fr;
        align-items: center;
        gap: var(--space-8);
        padding: var(--space-6) var(--space-8);
        border-radius: var(--radius-3);
        border: var(--space-1) solid transparent;
        cursor: pointer;
    }
    .choice:hover { ${hoverGround} }
    .choice.selected {
        border-color: var(--colour-focus);
        ${selectedGround}
    }
    /* A source that cannot be picked: listed, so the choice is seen to exist, and its title says why. */
    .choice.disabled { opacity: 0.5; cursor: default; }
    .choice.disabled:hover { background: none; }
    .choice-label { font-weight: 600; }
    .choice-detail { color: var(--colour-muted); font-size: var(--font-size-smaller); }

    /* A row's right-click menu (RowMenuFrame): the localisation grids' and the Mod Browser's. An
       item names the key that does the same at its far end; a disabled one says why in its title. */
    .row-menu {
        position: fixed;
        z-index: 20;
        min-width: 200px;
        display: flex;
        flex-direction: column;
        padding: var(--space-4) 0;
        background: var(--colour-menu);
        color: var(--colour-menu-ink);
        border: var(--space-1) solid
            var(--colour-menu-line);
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
    }
    .row-menu button {
        display: flex;
        gap: var(--space-16);
        /* The whole row of the menu, in a group of its own too: it is what the highlight fills. */
        box-sizing: border-box;
        width: 100%;
        background: transparent;
        color: inherit;
        text-align: left;
        padding: var(--space-4) var(--space-12);
        border: none;
    }
    .row-menu button:hover:not(:disabled),
    .row-menu button:focus-visible {
        background: var(--colour-menu-selected);
        color: var(--colour-menu-selected-ink);
        outline: none;
    }
    .row-menu button.danger:hover:not(:disabled) {
        background: var(--colour-invalid);
    }
    .row-menu button:disabled {
        color: var(--colour-faint);
    }
    .row-menu .keys {
        margin-left: auto;
        color: var(--colour-muted);
    }
    .row-menu .sep {
        height: 1px;
        margin: var(--space-4) 0;
        background: var(--colour-menu-separator);
    }

    /* ── Key/value lines ───────────────────────────────────────────────── */
    /* What a thing IS, as label/value pairs: the inspector's rows, a Mod Browser entry's origin.

       A definition list rather than a table: the rows are label/value pairs of wildly different
       lengths - a shader name runs past the column a triangle count needs - and a table would set
       one column width for both. The label column is fixed and the value takes the rest, so the
       labels line up while a long value wraps under itself instead of widening the panel. dt and dd
       must be DIRECT children: a wrapper around a pair would become the grid item. */
    .kv-rows {
        display: grid;
        grid-template-columns: minmax(0, 8.5em) minmax(0, 1fr);
        gap: var(--space-2) var(--space-8);
        margin: 0;
    }

    .kv-rows dt {
        color: var(--colour-muted);
        /* A label is a fixed vocabulary; truncating one loses nothing the reader cannot guess. */
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    /* Values are the author's own data, so they wrap rather than truncate - a texture name that
       ends in "...", or a vector missing its last component, is exactly the detail being looked up. */
    .kv-rows dd {
        margin: 0;
        min-width: 0;
        overflow-wrap: anywhere;
    }

    /* Numbers and vectors line up digit for digit; names read as text. */
    .kv-rows dd.number, .kv-rows dd.vector, .kv-rows dd.colour {
        font-variant-numeric: tabular-nums;
    }

    .kv-rows dd.texture { font-family: var(--font-family-code); }

    /* Four rows of four, laid out as the author authored them. Preformatted rather than line-break
       elements, so a narrow dock cannot re-wrap the rows into something that is no longer a matrix. */
    .kv-rows dd.matrix {
        white-space: pre;
        overflow-x: auto;
        font-family: var(--font-family-code);
        font-size: var(--font-size-smaller);
        line-height: 1.35;
    }

    /* ── Tags and chips ────────────────────────────────────────────────── */
    /* One pill for what classifies a thing (a static span) and for a filter that can be switched
       (a button, aria-pressed). An outlined tag is a quieter fact beside the others, as an origin
       beside a type. A chip with nothing to filter stays, disabled, with its reason as its title. */
    .tag-row {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-4);
    }
    .tag {
        display: inline-flex;
        align-items: center;
        padding: var(--space-1) var(--space-6);
        border: var(--space-1) solid transparent;
        border-radius: var(--radius-pill);
        background: var(--colour-badge);
        color: var(--colour-badge-ink);
        font: inherit;
        font-size: var(--font-size-11);
        line-height: 1.3;
        white-space: nowrap;
    }
    .tag.outline {
        background: transparent;
        border-color: var(--colour-line-strong);
        color: var(--colour-muted);
    }
    button.tag { cursor: pointer; }
    button.tag[aria-pressed="true"] {
        background: var(--colour-action);
        color: var(--colour-action-ink);
        border-color: var(--colour-action-edge);
    }
    button.tag:disabled {
        background: transparent;
        border-color: var(--colour-line-strong);
        color: var(--colour-faint);
        cursor: default;
    }

    /* ── Links ─────────────────────────────────────────────────────────── */
    /* A button that reads as a link: it goes somewhere - a file, a base object, a breadcrumb. */
    .link {
        padding: 0;
        border: 0;
        background: none;
        color: var(--colour-link);
        font: inherit;
        text-align: left;
        cursor: pointer;
    }
    .link:hover { color: var(--colour-link-hover); text-decoration: underline; }

    /* ── Content panels ────────────────────────────────────────────────── */
    /* A titled box of content - a list, a code block, a card - as opposed to a .dock-tile, which is
       an ACTION. Its heading is the dock section heading, so .title-end keeps the ONE auto margin
       for whatever sits at its end (a count, a switch). The body scrolls rather than cutting off;
       a list or a table in it sits flush with the panel's edges. */
    .panel {
        display: flex;
        flex-direction: column;
        min-width: 0;
        min-height: 0;
        border: var(--space-1) solid var(--colour-line-strong);
        border-radius: var(--radius-6);
        background: var(--colour-panel);
        overflow: hidden;
    }
    .panel > .dock-section-title { padding: var(--space-8) var(--space-12) var(--space-6); }
    .panel-body {
        flex: 1;
        min-height: 0;
        overflow: auto;
        padding: 0 var(--space-12) var(--space-8);
    }
    .panel-body.flush { padding: 0; }
    .panel-foot {
        padding: var(--space-4) var(--space-12) var(--space-6);
        border-top: var(--space-1) solid var(--colour-line-strong);
        color: var(--colour-muted);
        font-size: var(--font-size-11);
    }

    /* ── Layout grid ───────────────────────────────────────────────────── */
    /* A page's content tiles, each a .panel, on the columns and rows its layout gives them (#347):
       the cell sizes come in as inline styles, each tile names its own cells, and the grid ends
       where its last row does. Narrower than its columns at their least cell it is ONE column of
       the tiles in reading order (.stacked), every spacer dropped. The .tile-grid beside it is the
       ACTION tiles and stays apart. */
    .layout-grid {
        display: grid;
        min-width: 0;
        min-height: 0;
    }
    .layout-grid.stacked { grid-template-columns: minmax(0, 1fr); }
    /* A stacked tile is given its height: its borders count inside it, as its cells do on the grid. */
    .layout-grid.stacked > * { box-sizing: border-box; }

    /* A tile with nothing to show keeps its place and says why: empty where it applies and has
       nothing, out of scope where it does not apply, removed where its kind went. The face is
       quiet, centred in the panel's body; an out-of-scope panel sits a step back from its
       neighbours, the reason beside its mark. */
    .tile-face {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: var(--space-4);
        height: 100%;
        text-align: center;
        color: var(--colour-muted);
    }
    .tile-face .tile-reason { display: inline-flex; align-items: center; gap: var(--space-4); }
    .tile-face .passed { color: var(--colour-passed); }
    .panel.out-of-scope { background: transparent; }
    .panel.removed { border-style: dashed; background: transparent; }

    /* The grid while it is arranged (#347): a dashed guide in every cell under the tiles, the cells
       a drag would take over them, and a tile's content dimmed - its body only, so its heading
       keeps its contrast. A spacer is a dashed box of empty space. */
    .layout-grid.arranging { position: relative; }
    .arrange-guide {
        border: var(--space-1) dashed var(--colour-line);
        border-radius: var(--radius-6);
    }
    .layout-grid.arranging > .panel { z-index: 1; }
    .layout-grid.arranging .panel-body { opacity: 0.55; }
    .layout-grid.arranging .panel.spacer { border-style: dashed; background: transparent; }
    .arrange-ghost {
        z-index: 2;
        border: var(--space-2) dashed var(--colour-focus);
        border-radius: var(--radius-6);
        pointer-events: none;
    }
    .arrange-ghost.refused { border-color: var(--colour-invalid); }
    .arrange-grip {
        display: inline-flex;
        padding: 0;
        margin-right: var(--space-4);
        border: 0;
        background: none;
        color: var(--colour-muted);
        cursor: grab;
        touch-action: none;
    }
    .arrange-grip:focus-visible { outline: var(--space-1) solid var(--colour-focus); }
    .arrange-corner {
        position: absolute;
        right: var(--space-2);
        bottom: var(--space-2);
        display: inline-flex;
        color: var(--colour-muted);
        cursor: nwse-resize;
        touch-action: none;
    }

    /* ── Entry lists ───────────────────────────────────────────────────── */
    /* Entries a thing relates to: a name that opens it, and a quieter line saying what it is or
       where. The editor's own list colours; one with nothing to open is greyed and does nothing. */
    .entry-list { margin: 0; padding: 0; list-style: none; }
    .entry-row {
        display: grid;
        width: 100%;
        padding: var(--space-2) var(--space-12);
        border: 0;
        background: none;
        color: inherit;
        font: inherit;
        text-align: left;
        cursor: pointer;
    }
    .entry-row:hover:not(:disabled) { ${hoverGround} }
    .entry-row:focus-visible { outline: var(--space-1) solid var(--colour-focus); outline-offset: -1px; }
    .entry-row:disabled { cursor: default; }
    .entry-name, .entry-detail { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .entry-name { color: var(--colour-link); }
    .entry-row:disabled .entry-name { color: var(--colour-faint); }
    .entry-detail { color: var(--colour-muted); font-size: var(--font-size-11); }

    /* ── Model trees ───────────────────────────────────────────────────── */
    /* A model's bones, meshes and effects, one row each - the model preview's tree and the Mod
       Browser's alike (TreeRow). The list scrolls down only: rows are nowrap so a name never breaks
       in half, and the name gives up its tail instead; the whole of it is on the row's tooltip. */
    .tree-list { list-style: none; margin: 0; padding: var(--space-2) 0; }
    .tree-row {
        display: flex;
        align-items: center;
        gap: var(--space-4);
        padding: var(--space-2) var(--space-6);
        white-space: nowrap;
        /* A row is a thing to select, not text to paint over: a drag or a shift-click over the
           rows selects rows, never the characters between the press and the pointer. */
        user-select: none;
        /* Load-bearing: without it a flex item refuses to shrink below its content, so the row
           stays as wide as its longest name and the list scrolls sideways anyway. */
        min-width: 0;
    }
    .tree-row:hover:not(.selected) { ${hoverGround} }
    .tree-row .tree-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    /* A real box, not one the glyph gives it: sized by its icon alone the one control that folds a
       subtree is a hairline to aim at, and nothing at all if the icon has not loaded. */
    .tree-row .twisty {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 14px;
        height: 16px;
        flex-shrink: 0;
        cursor: pointer;
    }
    .tree-row .twisty.leaf { visibility: hidden; }
    /* A row's kind as a small picture, sized as a BOX so an icon that fails to load still leaves
       the columns lined up; a colour per kind, so a filtered tree does not read as one kind with
       grey text among it. */
    .tree-row .row-kind {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        width: 15px;
        height: 15px;
    }
    .tree-row .row-kind.kind-bone { color: var(--colour-data-blue); }
    .tree-row .row-kind.kind-mesh { color: var(--colour-data-green); }
    .tree-row .row-kind.kind-particle { color: var(--colour-data-orange); }

    /* ── Editor tabs ───────────────────────────────────────────────────── */
    /* Tabs inside a panel, read as the editor's own: the active one on the editor background with
       the focus colour along its top, an unpinned preview tab in italics. */
    .editor-tabs {
        display: flex;
        overflow-x: auto;
        background: var(--colour-tabs);
        border-bottom: var(--space-1) solid var(--colour-tabs-line);
    }
    .editor-tab {
        display: inline-flex;
        align-items: center;
        flex: none;
        max-width: 260px;
        border: 0;
        border-right: var(--space-1) solid var(--colour-tab-line);
        background: var(--colour-tab);
        color: var(--colour-tab-ink);
    }
    .editor-tab.on {
        background: var(--colour-tab-active);
        color: var(--colour-tab-active-ink);
        box-shadow: inset 0 var(--space-1) 0 var(--colour-tab-active-edge);
    }
    .editor-tab-name {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        padding: var(--space-6) var(--space-4) var(--space-6) var(--space-12);
        border: 0;
        background: none;
        color: inherit;
        font: inherit;
        cursor: pointer;
    }
    .editor-tab.only-name .editor-tab-name { padding-right: var(--space-12); }
    .editor-tab.unpinned .editor-tab-name { font-style: italic; }

    /* ── Data tables ───────────────────────────────────────────────────── */
    /* Every table of rows, read as the editor's own Keyboard Shortcuts table: a sticky header, the
       list's hover and selection colours, a focus outline on the row the keys move, the row's
       actions at its end. An inert row is greyed, and says why; a row with a finding carries the
       loc grids' severity bar. A line between the columns and a slightly lighter every other row
       keep a wide table readable; the line is on a cell's LEFT so the last column and the actions
       cell add none at the table's edge. */
    /* A grid of the scroller over the foot. The ticks beside the scrollbar share the scroller's
       cell, at its end, so they stand over the scrollbar's track and never over the foot. */
    .data-table-frame {
        display: grid;
        grid-template-rows: minmax(0, 1fr) auto;
        grid-template-columns: minmax(0, 1fr);
        min-height: 0;
        flex: 1;
    }
    .data-table-scroll { grid-row: 1; grid-column: 1; overflow: auto; min-height: 0; }
    .data-table-ruler {
        grid-row: 1;
        grid-column: 1;
        justify-self: end;
        position: relative;
        width: 10px;
        pointer-events: none;
    }
    .data-table-ruler .tick { position: absolute; left: var(--space-2); right: var(--space-2); height: 3px; }
    .data-table-ruler .tick.sev-error { background: var(--colour-critical); }
    .data-table-ruler .tick.sev-warning { background: var(--colour-data-yellow); }
    .data-table-ruler .tick.sev-info { background: var(--colour-data-blue); }
    /* No text selection, as for a tree's rows: a drag over the cells selected the characters of
       every cell from the press to the pointer. A field inside a cell keeps its own. */
    .data-table { width: 100%; border-collapse: separate; border-spacing: 0; user-select: none; }
    .data-table th {
        position: sticky;
        top: 0;
        z-index: 1;
        padding: var(--space-4) var(--space-12);
        border-bottom: var(--space-1) solid var(--colour-line);
        background: var(--colour-editor-ground);
        color: var(--colour-muted);
        font-size: var(--font-size-11);
        font-weight: 600;
        text-align: left;
        white-space: nowrap;
    }
    .data-table th.sortable { cursor: pointer; }
    .data-table th + th, .data-table td + td { border-left: var(--space-1) solid var(--colour-line); }
    .data-table td.row-actions-cell { border-left: 0; }
    .data-table th.sortable:hover { color: var(--colour-ink); }
    .data-table th svg { vertical-align: middle; margin-left: var(--space-4); }
    /* A header's filter button sits after its label, lit while the filter holds rows back. Its
       right edge is the grip a column is sized by; a header dragged onto another marks where it
       lands. */
    .data-table th .th-filter {
        margin-left: var(--space-4);
        padding: 0 var(--space-2);
        border: 0;
        border-radius: var(--radius-3);
        background: none;
        color: var(--colour-muted);
        cursor: pointer;
    }
    .data-table th .th-filter svg { margin-left: 0; }
    .data-table th .th-filter:hover:not(:disabled) { color: var(--colour-ink); ${hoverGround} }
    .data-table th .th-filter.active { color: var(--colour-link); }
    .data-table th .th-filter:disabled { cursor: default; opacity: 0.5; }
    .data-table th .th-grip {
        position: absolute;
        top: 0;
        right: -3px;
        width: 6px;
        height: 100%;
        cursor: col-resize;
        z-index: 2;
    }
    .data-table th .th-grip:hover { background: var(--colour-sash); }
    .data-table th.drop-target { box-shadow: inset var(--space-2) 0 0 var(--colour-focus); }
    /* At the widths the reader dragged to, a cell that does not fit ends in an ellipsis. */
    .data-table.fixed { table-layout: fixed; min-width: 100%; }
    .data-table.fixed th, .data-table.fixed td { overflow: hidden; text-overflow: ellipsis; }
    .column-filter {
        position: fixed;
        z-index: 20;
        display: grid;
        gap: var(--space-8);
        min-width: 200px;
        max-width: 360px;
        padding: var(--space-8);
        border: var(--space-1) solid var(--colour-line-strong);
        border-radius: var(--radius-6);
        background: var(--colour-panel);
        box-shadow: 0 var(--space-4) var(--space-12) var(--colour-shadow, rgba(0, 0, 0, 0.36));
    }
    .data-table td {
        padding: var(--space-2) var(--space-12);
        white-space: nowrap;
    }
    .data-table td.dim { color: var(--colour-muted); }
    /* A column whose definition says its cells' characters are wanted: the one way out of the
       table's own rule, that a drag selects no text. */
    .data-table td.chars { user-select: text; cursor: text; }
    /* What a table that draws only the rows in view leaves out: a spacer above and below them, the
       height of the rows it stands for and nothing of a row's look. */
    .data-table tbody tr.spacer td { padding: 0; border: 0; background: none; }
    /* The cell at the header's end, for what acts on the table's own columns, and the empty cell
       under it in every row. */
    .data-table th.head-end, .data-table td.head-end { padding: 0; text-align: center; }
    /* Where something dragged over the table would land. Pinned to the viewport, not to the table,
       so it stays on the boundary while the rows scroll under it. */
    .data-table-drop-line {
        position: fixed;
        left: 0;
        right: 0;
        height: var(--space-2);
        background: var(--colour-focus);
        pointer-events: none;
        z-index: 15;
    }
    .data-table tbody tr:nth-child(even) td { background: color-mix(in srgb, currentColor 4%, transparent); }
    .data-table tbody tr:hover td { ${hoverGround} }
    .data-table tbody tr.selected td {
        ${selectedGround}
    }
    .data-table tbody tr:focus-visible { outline: var(--space-1) solid var(--colour-focus); outline-offset: -1px; }
    .data-table tbody tr.inert td { color: var(--colour-faint); }
    .data-table tbody tr.row-sev-error td:first-child { box-shadow: inset var(--severity-stripe) 0 0 var(--colour-critical); }
    .data-table tbody tr.row-sev-warning td:first-child { box-shadow: inset var(--severity-stripe) 0 0 var(--colour-data-yellow); }
    .data-table tbody tr.row-sev-info td:first-child { box-shadow: inset var(--severity-stripe) 0 0 var(--colour-data-blue); }
    /* The row's actions sit at its end without widening the table, over whatever is there, as the
       editor's own lists draw them: on the row under the pointer, the focused row and the selected
       one. Always drawn, they would cover the last column of every row; the same actions are on
       the row's context menu. Their ground is opaque in the row's own colour, so the cell under
       them does not show through - and a list colour can be translucent, so it is layered over
       the editor's ground rather than used alone. */
    .data-table td.row-actions-cell { position: sticky; right: 0; width: 0; padding: 0; }
    .data-table .row-actions {
        position: absolute;
        right: var(--space-8);
        top: 50%;
        transform: translateY(-50%);
        display: inline-flex;
        visibility: hidden;
        background: var(--colour-editor-ground);
        border-radius: var(--radius-6);
    }
    .data-table tbody tr:hover .row-actions,
    .data-table tbody tr:focus-within .row-actions,
    .data-table tbody tr.selected .row-actions { visibility: visible; }
    .data-table tbody tr:nth-child(even) .row-actions {
        background: linear-gradient(color-mix(in srgb, currentColor 4%, transparent), color-mix(in srgb, currentColor 4%, transparent)), var(--colour-editor-ground);
    }
    .data-table tbody tr:hover .row-actions {
        background: linear-gradient(var(--colour-hover), var(--colour-hover)), var(--colour-editor-ground);
        ${onWash}
    }
    .data-table tbody tr.selected .row-actions {
        background: linear-gradient(var(--colour-selected), var(--colour-selected)), var(--colour-editor-ground);
        ${onSelected}
    }
    .data-table-empty { padding: var(--space-12) var(--space-16); color: var(--colour-muted); }
    .data-table-foot {
        grid-row: 2;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: var(--space-8);
        padding: var(--space-4) var(--space-12);
        border-top: var(--space-1) solid var(--colour-line);
        color: var(--colour-muted);
    }
    .data-table-foot .foot-tools { display: inline-flex; align-items: center; gap: var(--space-8); }
`;

/**
 * The dock body and foot. `scrollbar-gutter` keeps the usable width the same whether the dock is
 * scrolling or not, so the tile grid does not re-flow the moment content grows past the fold.
 */
export const dockBodyCss = `
    /* scrollbar-gutter keeps the usable width the same whether the dock is scrolling or not, so the
       tile grid does not re-flow the moment content grows past the fold.

       both-edges as well, because the scrollbar sits INSIDE the padding box: with the gutter on one
       side only, 8px of padding put every section 8px from the left edge and 8 + 15 = 23px from the
       right, so the whole dock read as sitting a scrollbar's width left of centre. It does. */
    .dock-content { scrollbar-gutter: stable both-edges; }
`;

/**
 * The right-hand tool dock itself.
 *
 * Tools live on the right in this extension - that is the layout the story graph and the
 * localisation editors already established - so the frame is shared rather than restated. Only the
 * geometry is here; a dock's header is its own, because what belongs in one differs per editor.
 */
export const rightDockCss = `
    .right-dock {
        position: relative;
        flex-shrink: 0;
        display: flex;
        flex-direction: column;
        min-height: 0;
        border-left: var(--space-1) solid var(--colour-line);
        background: var(--colour-sidebar);
    }
    /* The gutter is set in dockBodyCss, which is interpolated after this one and would win anyway.
       One owner: this rule declaring it too was how it came to be set twice with different values,
       and the losing declaration was the one carrying the fix. */
    .dock-content { flex: 1; min-height: 0; overflow-y: auto; padding: var(--space-8); }
    .dock-hint { font-size: var(--font-size-12); color: var(--colour-muted); padding: var(--space-8) var(--space-4); }
    /* Sits just outside the dock's left edge, so the grab area is not stolen from its content. */
    .resize-handle-w {
        position: absolute;
        top: 0;
        left: -3px;
        width: 6px;
        height: 100%;
        cursor: ew-resize;
        z-index: 2;
    }
    .resize-handle-w:hover { background: var(--colour-sash); }
`;

/**
 * The dock's top level: the row that carries mode switches and the severity tag, and the buttons in
 * it.
 *
 * Shared for the reason the rest of this file is. The story graph and the localisation grids had
 * grown near-identical copies of all of this - the same class names, the same soft icon buttons, the
 * same severity pill - differing only in ways nobody chose: one had `cursor: pointer` and the other
 * did not, one knew about `sev-info` and the other did not. The severity tag in particular has to
 * mean ONE thing across the extension, and it cannot if each editor tints it from its own rules.
 *
 * `min-height` takes two values and both live here: 34px for a header of a button or two, and 78px
 * for one that holds the rotary mode dial (`RightDock`'s `headerHoldsDial`), which is the dial's own
 * measurement. Held from the first frame rather than grown when the dial arrives, or the top of the
 * dock visibly draws itself in two steps.
 */
export const dockHeaderCss = `
    /* Whatever is centred stays dead-centre; the edge controls float over the sides so they can
       never shift it. */
    .dock-header {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: var(--space-6);
        padding: var(--space-6) var(--space-8);
        border-bottom: var(--space-1) solid var(--colour-line);
        min-height: 34px;
    }
    .dock-header.with-dial { min-height: 78px; }
    /* A header with nothing to report takes no band of the dock. */
    .dock-header:empty { display: none; }

    /* The fold of a header that holds the dial: in its top-right corner, and still there once the
       header is folded, where it is all that is left of it. Three classes, so the header's own
       icon sizing further down does not make a corner mark as large as a control. */
    .dock-header .icon-btn.header-fold {
        position: absolute;
        top: var(--space-2);
        right: var(--space-2);
        min-width: 0;
        padding: var(--space-2);
    }
    .dock-header.with-dial.folded { min-height: 20px; padding: 0; }
    .dock-header .header-left { position: absolute; left: 8px; }
    .dock-header .header-right { position: absolute; right: 8px; }

    /* Soft, icon-forward buttons: almost no chrome until hovered, the glyph does the talking. The
       glyph is the reading colour at full strength: dimmed, the ratio it reached depended on what
       lay under it, and fell short on a light theme's stage plate (#488). */
    .icon-btn {
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        min-width: 26px;
        justify-content: center;
        padding: var(--space-4) var(--space-6);
        background: transparent;
        border: none;
        border-radius: var(--radius-6);
        color: var(--colour-ink);
        font-size: var(--icon-size-14);
        line-height: 1;
        cursor: pointer;
    }
    .icon-btn:hover {
        background: var(--colour-toolbar-hover);
    }
    /* An ACTION rather than a state.

       The icon-btn language is a toolbar's: borderless until hovered, and .active fills it in. That is
       right for something that LATCHES, and wrong for something that fires and returns - standing
       in a band beside controls that latch, a bare glyph reads as a switch that happens to be off.
       A resting border is what says press me. */
    .icon-btn.as-action {
        background: var(--colour-action-2);
        border: var(--space-1) solid var(--colour-line-strong);
    }
    .icon-btn.as-action:hover:not(:disabled) {
        background: var(--colour-action-2-hover);
        border-color: var(--colour-focus);
    }
    .icon-btn:disabled { opacity: 0.35; cursor: default; }
    .icon-btn.active {
        background: var(--colour-action);
        color: var(--colour-action-ink);
        box-shadow: inset 0 0 0 var(--space-1) var(--colour-action-edge);
    }
    .icon-btn.sev-unvalidated { color: var(--colour-ink); }
    .icon-btn.sev-ok { color: var(--colour-data-green); }
    .icon-btn.sev-info { color: var(--colour-data-blue); }
    .icon-btn.sev-warning { color: var(--colour-data-yellow); }
    .icon-btn.sev-error { color: var(--colour-critical); }
    /* Header controls read out at roughly VS Code activity-bar icon scale. */
    .dock-header .icon-btn { font-size: var(--icon-size-18); padding: var(--space-6) var(--space-8); }
    .dock-header .icon-btn .codicon { font-size: var(--icon-size-18); }

    /* The severity tag is an always-present soft pill, tinted with a hue of its own state colour.
       Must stay after .icon-btn: same specificity, so order is what lets it win. */
    .validate-btn { border-radius: var(--radius-pill); font-weight: 600; }
    .validate-btn.sev-unvalidated {
        background: color-mix(in srgb, var(--colour-ink) 15%, transparent);
    }
    .validate-btn.sev-ok {
        background: color-mix(in srgb, var(--colour-data-green) 14%, transparent);
    }
    .validate-btn.sev-info {
        background: color-mix(in srgb, var(--colour-data-blue) 14%, transparent);
    }
    .validate-btn.sev-warning {
        background: color-mix(in srgb, var(--colour-data-yellow) 16%, transparent);
    }
    .validate-btn.sev-error {
        background: color-mix(in srgb, var(--colour-critical) 16%, transparent);
    }
    /* A check that failed is no verdict: the unchecked tag, with a dot in the red of the failed
       mark that says to ask again. */
    .validate-btn.sev-failed {
        position: relative;
        color: var(--colour-ink);
        background: color-mix(in srgb, var(--colour-ink) 15%, transparent);
    }
    .validate-btn .failed-dot {
        position: absolute;
        top: -3px;
        right: -3px;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--colour-error);
        box-shadow: 0 0 0 1px var(--colour-panel);
    }
    /* The tint says the severity and the glyph says it again by its shape. The count and the glyph
       are the reading colour: the severity's colour on a tint of itself reached 2.82:1 (#488). */
    .validate-btn.sev-ok,
    .validate-btn.sev-info,
    .validate-btn.sev-warning,
    .validate-btn.sev-error {
        color: var(--colour-ink);
    }
    .validate-btn:hover { filter: brightness(1.2); }
    .validate-btn:disabled:hover { filter: none; }
`;

/**
 * The dismissable bar across the FOOT OF THE EDITOR that validation results appear in - the frame
 * `ProblemsPanel` renders, and the rows inside it.
 *
 * Where these go is settled and is not a per-editor choice: the severity tag lives in the dock
 * header, and pressing it opens a panel across the bottom of the editor, never a list inside the
 * dock. `LocProblemsBar` records why, from having tried it the other way - the dock is narrow, so
 * every message is truncated, and a list that appears and disappears there shoves the controls
 * around it. Both existing editors had grown their own copy of these rules.
 *
 * Each editor still names and skins its own container (`.problems`, `.loc-problems`) - that is what
 * the component's `className` prop is for - because how the bar sits in its editor's layout differs.
 */
export const problemsPanelCss = `
    /* The panel is dragged by its top edge. Sits just outside it, so the grab area is not stolen
       from the first row of content. */
    .resize-handle-n {
        position: absolute;
        top: -3px;
        left: 0;
        height: 6px;
        width: 100%;
        cursor: ns-resize;
        z-index: 2;
    }
    .resize-handle-n:hover, .resize-handle-n:active {
        background: var(--colour-sash);
    }

    .panel-bar {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: var(--space-2) var(--space-4);
    }
    /* Upper case, as the editor's own panel titles: PROBLEMS, beside its count. */
    .panel-title {
        font-weight: bold;
        font-size: var(--font-size-11);
        color: var(--colour-muted);
        text-transform: uppercase;
    }
    .panel-close {
        background: transparent;
        border: none;
        color: var(--colour-muted);
        cursor: pointer;
        padding: 0 var(--space-4);
        flex-shrink: 0;
    }
    .panel-close:hover { background: transparent; color: var(--colour-editor-ink); }

    /* The count beside the title, as the Problems view's tab carries it. */
    .panel-count {
        margin-left: var(--space-6);
        min-width: 18px;
        height: 18px;
        box-sizing: border-box;
        padding: 0 var(--space-4);
        border-radius: var(--radius-pill);
        background: var(--colour-badge);
        color: var(--colour-badge-ink);
        font-size: var(--font-size-11);
        font-weight: normal;
        line-height: 18px;
        text-align: center;
    }

    /* The panel's own tools - a list of problems' filter field and Collapse All - take the bar's
       one auto margin, so they stand at its end with Close after them, not drifting to the middle. */
    .panel-bar .panel-close { margin-left: auto; }
    .panel-bar .panel-tools {
        margin-left: auto;
        display: flex;
        align-items: center;
        gap: var(--space-4);
        min-width: 0;
    }
    .panel-bar .panel-tools ~ .panel-close { margin-left: 0; }

    /* The filter field, as the Problems view's: the text, how many it keeps, and the level filter. */
    .problem-filter {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        width: 240px;
        min-width: 0;
        height: 22px;
        box-sizing: border-box;
        padding: 0 var(--space-2) 0 var(--space-6);
        border: var(--space-1) solid var(--colour-input-line);
        border-radius: var(--radius-3);
        background: var(--colour-input);
        color: var(--colour-input-ink);
    }
    .problem-filter:focus-within { border-color: var(--colour-focus-outline); }
    .problem-filter input {
        flex: 1;
        min-width: 0;
        padding: 0;
        border: none;
        background: none;
        color: inherit;
        font: inherit;
        font-size: var(--font-size-12);
        outline: none;
    }
    .problem-filter .problem-filter-count {
        flex-shrink: 0;
        color: var(--colour-muted);
        font-size: var(--font-size-11);
    }
    /* Holding a level back, and therefore hiding something: the state a reader has to notice
       without looking for it - it is why the list is shorter than expected. */
    .problem-filter .icon-btn.holding { color: var(--colour-data-blue); }

    /* The scrolling part: the title bar keeps its height and the rows take what is left. */
    /* The frame is a column whose row list is the one scroller; the handle and the bar stay put. */
    .panel-frame { display: flex; flex-direction: column; }
    .problem-list { flex: 1; min-height: 0; overflow-y: auto; padding-bottom: var(--space-2); outline: none; }

    /* A check that could not run, first in the list: a strip in the red of the failed mark, with a
       way to run it again. It is no row - there is no problem to list. */
    .check-failed {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        gap: var(--space-8);
        padding: var(--space-4) var(--space-8);
        border-bottom: 1px solid color-mix(in srgb, var(--colour-error) 45%, transparent);
        background: color-mix(in srgb, var(--colour-error) 14%, transparent);
        font-size: var(--font-size-body);
    }
    .check-failed-mark { color: var(--colour-error); }
    .check-failed-reason { flex: 1; min-width: 0; overflow-wrap: anywhere; }

    /* A row as the Problems view draws one, one line: the mark, the message, then source(code) and
       the place, dim; the whole message is the tooltip. A file row groups the problems in it. */
    .problem-file,
    .problem-row {
        display: flex;
        align-items: center;
        gap: var(--space-6);
        height: 22px;
        box-sizing: border-box;
        padding: 0 var(--space-8) 0 var(--space-4);
        font-size: var(--font-size-body);
        line-height: 22px;
        white-space: nowrap;
    }
    .problem-row.in-file { padding-left: calc(var(--space-24) + var(--space-4)); }
    /* Only where the row actually goes somewhere - a row that names nothing navigable must not
       advertise a click, which is the same rule the ship-name list follows. */
    .problem-file,
    .problem-row.clickable { cursor: pointer; }
    .problem-file:hover,
    .problem-row:hover { ${hoverGround} }
    .problem-row.selected {
        ${selectedGround}
        outline: var(--space-1) solid var(--colour-focus-outline);
        outline-offset: calc(-1 * var(--space-1));
    }
    .problem-row .codicon.sev-error { color: var(--colour-critical); }
    .problem-row .codicon.sev-warning { color: var(--colour-data-yellow); }
    .problem-row .codicon.sev-info { color: var(--colour-data-blue); }
    /* The message gives way first: what follows it - source(code) and the place - stays whole. */
    .problem-row .problem-msg {
        flex: 0 1 auto;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .problem-row .problem-detail,
    .problem-row .problem-place { flex: 0 0 auto; color: var(--colour-muted); }
    /* A row's own actions show where the Problems view shows them: on the row pointed at and the
       row selected. */
    .problem-row .problem-actions { margin-left: auto; display: none; align-items: center; }
    .problem-row:hover .problem-actions,
    .problem-row.selected .problem-actions { display: flex; }
    .problem-file .problem-file-name { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    .problem-file .problem-file-dir {
        flex: 0 1 auto;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        color: var(--colour-muted);
        font-size: var(--font-size-12);
    }
    .problem-file .panel-count { margin-left: auto; }

    /* A finding marked where it is, as the code editor squiggles text: a wave under the cell value,
       the node name, the field value or the hardpoint name, in the finding's level's colour. The
       padding gives the wave room inside a box that clips its text for an ellipsis; the negative
       margin gives that room back to the layout. */
    .squiggle-error { --squiggle: var(--colour-critical); }
    .squiggle-warning { --squiggle: var(--colour-data-yellow); }
    .squiggle-info { --squiggle: var(--colour-data-blue); }
    .squiggle-error,
    .squiggle-warning,
    .squiggle-info {
        text-decoration: underline wavy var(--squiggle);
        text-decoration-thickness: 1px;
        text-underline-offset: 2px;
        text-decoration-skip-ink: none;
    }
    span.squiggle-error,
    span.squiggle-warning,
    span.squiggle-info {
        padding-bottom: var(--space-4);
        margin-bottom: calc(-1 * var(--space-4));
    }

    /* The problems band along the bottom of an editor, as the model preview and the encyclopedia
       dock it. */
    .problems-band {
        position: relative;
        flex-shrink: 0;
        display: flex;
        flex-direction: column;
        min-height: 0;
        border-top: var(--space-1) solid var(--colour-line);
        background: var(--colour-sidebar);
        font-size: var(--font-size-12);
    }

`;

/** The dock foot, where the search and overview controls live. Shared for its breathing room. */
export const dockOverviewCss = `
    .dock-overview {
        flex-shrink: 0;
        border-top: var(--space-1) solid var(--colour-line);
        padding: var(--space-8) var(--space-8);
        display: flex;
        flex-direction: column;
        gap: var(--space-8);

        /* Capped and scrollable, or a foot that outgrows the panel simply runs off the bottom -
           taking with it whatever control would have closed it again. That is not a squeeze on the
           content above: flex-shrink 0 still keeps the foot at its natural size until it would
           need more than half the dock. */
        max-height: 55%;
        overflow-y: auto;
    }
    .dock-overview > input[type=text] { width: 100%; }

    /* A zoom in a foot - see ZoomSlider. The track takes the row; the readout keeps a width of its
       own, so the track does not change length as the number under it grows a digit. */
    .zoom-slider {
        display: flex;
        align-items: center;
        gap: var(--space-8);
    }
    .zoom-slider input[type=range] {
        flex: 1;
        min-width: 0;
        height: 18px;
        margin: 0;
    }
    .zoom-slider .zoom-readout {
        flex: 0 0 auto;
        min-width: 5ch;
        text-align: right;
        font-size: var(--font-size-smaller);
        font-variant-numeric: tabular-nums;
    }
`;

/**
 * The transport: a row of player buttons and a clock, in a dock foot.
 *
 * The preview's animation player had it first; the story graph's tick transport is the same
 * control - a CD player's row, a readout at the far end, a scrub or a pace under it - so the two
 * share one shape. A control that advances time looks the same whichever editor it is in.
 */
export const playerCss = `
    .player { display: flex; flex-direction: column; gap: var(--space-6); }
    .player-row { display: flex; align-items: center; gap: var(--space-1); flex-wrap: wrap; }
    /* Six controls and a clock have to share one dock-wide row. The toolbar default leaves them
       ~30px too wide at the dock's opening size, which wrapped the clock onto a line of its own. */
    .player-row .icon-btn { min-width: 20px; padding: var(--space-4) var(--space-4); }
    .player-row .player-time {
        margin-left: auto;
        padding-right: var(--space-4);
        font-variant-numeric: tabular-nums;
        font-size: var(--font-size-smaller);
        color: var(--colour-muted);
    }
    /* The travel direction is explicit on every slider in a player. A range input takes it from
       the inherited writing direction, so anything upstream that flips that - a host laying the
       webview out right-to-left, a stray rule - silently runs the playhead backwards. These read a
       timeline and a magnitude; both only make sense left to right. */
    .player-scrub, .player input[type=range] { direction: ltr; }
    .player-scrub { width: 100%; }
    .player-section { margin-bottom: var(--space-8); }
`;

/**
 * A card for something that plays (PlayCard): the model preview's animation actions and the sound
 * player's sounds. Full width; the play button in a column of its own, so it is centred across every
 * row of the card rather than sitting beside the name; the current one marked in the action colour.
 */
export const playCardCss = `
    .play-card {
        display: flex;
        align-items: center;
        gap: var(--space-8);
        padding: var(--space-8) var(--space-8);
        border: var(--space-1) solid var(--colour-line-strong);
        border-radius: var(--radius-6);
        background: var(--colour-panel);
    }
    .play-card:hover {
        ${hoverGround}
    }
    .play-card.active {
        border-color: var(--colour-action-edge);
        background: color-mix(in srgb, var(--colour-action) 22%, transparent);
        ${onTint}
    }
    .play-card-button {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        padding: 0;
        border: none;
        border-radius: var(--radius-3);
        background: none;
        color: inherit;
        cursor: pointer;
    }
    .play-card-button:hover {
        background: var(--colour-toolbar-hover);
    }
    .play-card-button svg {
        flex-shrink: 0;
    }
    /* min-width 0, or a long name refuses to wrap and pushes the card wider than the dock. */
    .play-card-body {
        display: flex;
        flex: 1 1 auto;
        flex-direction: column;
        gap: var(--space-2);
        min-width: 0;
    }
    /* A body that selects is a button that keeps the body's look: the whole rest of the card is its
       target, so the card is current without playing. */
    button.play-card-body {
        align-self: stretch;
        justify-content: center;
        padding: 0;
        border: none;
        background: none;
        color: inherit;
        font: inherit;
        text-align: left;
        cursor: pointer;
    }
    .play-card-name {
        text-align: left;
        overflow-wrap: anywhere;
    }
    .play-card-detail {
        color: var(--colour-muted);
        font-family: var(--font-family-code);
        font-size: var(--font-size-smallest);
        overflow-wrap: anywhere;
    }
    /* One fact of a detail line: the line breaks between facts, never inside one. */
    .play-card-detail .fact {
        white-space: nowrap;
    }
`;

/**
 * The rotary mode switch.
 *
 * Shared because the switch itself is shared: the story graph had it first and the model preview
 * takes the same one, so "how this product switches modes" stays one implementation and one look.
 * The icon sizing lives with it - it is part of the dial rather than of whatever hosts it.
 */
export const rotarySwitchCss = `
    /* Glyphs sized WELL inside their circles. At 22px across, a 13px icon covers three fifths of
       the face and the button stops reading as a round switch position - it reads as a smudge.
       These ratios (18/40 in the readout, 11/24 on a position) leave a visible ring of ground. */
    .rotary-center svg { width: var(--icon-size-18); height: var(--icon-size-18); display: block; }
    .rotary-pos svg { width: var(--icon-size-11); height: var(--icon-size-11); display: block; }

    /* Rotary mode switch - large clickable readout (cycles modes) with the three modes on an arc above. */
    .rotary { position: relative; width: 108px; height: 80px; flex-shrink: 0; }
    .rotary-center {
        position: absolute;
        left: 50%; top: 70%;
        transform: translate(-50%, -50%);
        width: 40px; height: 40px;
        padding: 0;
        display: flex; align-items: center; justify-content: center;
        border-radius: var(--radius-round);
        background: var(--colour-action);
        color: var(--colour-action-ink);
        border: var(--space-2) solid var(--colour-focus);
        cursor: pointer;
        z-index: 1;
    }
    .rotary-center:hover { background: var(--colour-action-hover); }
    .rotary-pos {
        position: absolute;
        left: 50%; top: 70%;
        width: 24px; height: 24px;
        padding: 0;
        display: flex; align-items: center; justify-content: center;
        border: none;
        border-radius: var(--radius-round);
        line-height: 1;
        background: var(--colour-action-2);
        color: var(--colour-action-2-ink);
        cursor: pointer;
    }
    /* At rest a position is drawn at full strength, as every icon button is; under the pointer it
       gains the second action's hover ground. A lit position keeps its own look. */
    .rotary-pos:hover:not(:disabled):not(.active) { background: var(--colour-action-2-hover); }
    /* A position that cannot be entered. With no rule of its own it kept the enabled look, so Edit
       on a read-only story graph looked pressable and only its tooltip said otherwise. */
    .rotary-pos:disabled {
        opacity: 0.25;
        cursor: default;
    }
    /* Under the pointer it keeps its resting ground, whatever the panel does to its other
       buttons there. */
    .rotary-pos:disabled:hover { background: var(--colour-action-2); }
    /* The active position is LIT, like the indicator lamp over a console switch - that is the feel
       this control is after, and a merely tinted glyph does not read as a lamp.

       The two shadows are what keep it from merging with the readout below it: a ring of the page's
       own ground first, so there is a visible gap however close the two sit, then the glow. An
       earlier attempt at a flat fill put two identical discs a few pixels apart and read as a
       rendering fault; an outline landed a blue ring against the readout's blue border. */
    .rotary-pos.active {
        background: var(--colour-action);
        color: var(--colour-action-ink);
        box-shadow:
            0 0 0 2px var(--colour-editor-ground),
            0 0 7px 1px var(--colour-focus);
    }

    /* A mode-wide action: beside the centre and on its level, where the arc above holds the modes.
       Bordered, because it fires and returns where a position latches. Each slot is a fixed place,
       so an action is where it was in the last mode. */
    .rotary-action {
        position: absolute;
        left: 50%; top: 70%;
        width: 22px; height: 22px;
        padding: 0;
        display: flex; align-items: center; justify-content: center;
        border: var(--space-1) solid var(--colour-line-strong);
        border-radius: var(--radius-round);
        background: var(--colour-action-2);
        color: var(--colour-action-2-ink);
        line-height: 1;
        cursor: pointer;
    }
    .rotary-action svg { width: var(--icon-size-11); height: var(--icon-size-11); display: block; }
    .rotary-action:hover:not(:disabled) {
        background: var(--colour-action-2-hover);
        border-color: var(--colour-focus);
    }
    .rotary-action:disabled { opacity: 0.35; cursor: default; }
    .rotary-action.at-start { transform: translate(-50%, -50%) translate(-44px, 12px); }
    .rotary-action.at-end { transform: translate(-50%, -50%) translate(44px, 12px); }
    .rotary-action.at-end-2 { transform: translate(-50%, -50%) translate(70px, 12px); }
`;

/**
 * The plate a control sits on when it is docked to a stage corner rather than to the dock.
 *
 * Shared because the story graph's colour key button (#128) sits on the same plate the preview's
 * corners use. The host places it; this is only what it looks like.
 */
const stagePlateCss = `
    /* One shared plate so every corner reads as the same kind of thing. Solid, in the panel's own
       colour: the 3D scene is dark whatever the theme, and seen through the plate it greyed a
       light theme's controls below what an icon needs (#488). */
    .stage-chrome {
        position: absolute;
        z-index: 2;
        display: flex;
        align-items: center;
        gap: var(--space-4);
        padding: var(--space-2);
        border-radius: var(--radius-6);
        background: var(--colour-panel);
        border: var(--space-1) solid var(--colour-line-strong);
        /* Never wider than the stage; a long faction roster wraps rather than running off it. */
        max-width: calc(100% - 16px);
        flex-wrap: wrap;
    }

    /* Icon-only buttons are square rather than pill-shaped; the padding that makes room for a word
       beside the glyph just makes them lopsided without one. */
    .stage-chrome.icon-only .icon-btn {
        width: 22px;
        padding: 0;
        border-radius: var(--radius-3);
    }

`;

/**
 * The pill a list is picked from - see PillSelect. A block of its own since the search plate took
 * the pill for its dropdown filters: a page with a search plate and no stage needs these rules
 * without the stage's.
 */
export const pillSelectCss = `
    /* One pick out of a list, on a plate - see PillSelect. The glyph of what is picked, the value,
       and the mark of a list behind a divider: the divider and the mark are what tell it from a
       toggle, which is a pill too, and its resting border from a toggle that is off.

       The list is the platform's own select, laid over the whole pill and invisible, so a press
       anywhere on the pill opens it. Its colours are set although it is never seen: the list it
       opens takes them. */
    .pill-select {
        position: relative;
        display: inline-flex;
        align-items: center;
        gap: var(--space-4);
        box-sizing: border-box;
        height: 22px;
        padding-left: var(--space-6);
        border: var(--space-1) solid var(--colour-line-strong);
        border-radius: var(--radius-6);
        color: var(--colour-ink);
        font-size: var(--font-size-smaller);
        white-space: nowrap;
    }

    .pill-select > svg {
        flex-shrink: 0;
    }

    /* Figures of one width, so the pill does not change size as the value changes. */
    .pill-select .pill-value {
        min-width: 1ch;
        text-align: center;
        font-variant-numeric: tabular-nums;
    }

    .pill-select .pill-mark {
        display: flex;
        align-items: center;
        align-self: stretch;
        padding: 0 var(--space-2);
        border-left: var(--space-1) solid var(--colour-line-strong);
    }

    /* Two classes, to outrank a host's own rule for a select on a plate. */
    .pill-select select.pill-list {
        position: absolute;
        inset: 0;
        width: 100%;
        max-width: none;
        height: 100%;
        margin: 0;
        padding: 0;
        border: 0;
        opacity: 0;
        appearance: none;
        cursor: pointer;
        color: var(--colour-dropdown-ink);
        background: var(--colour-dropdown);
        font-size: var(--font-size-12);
    }

    .pill-select:hover {
        background: var(--colour-toolbar-hover);
    }

    /* Takes a filter pill back to its resting value - see PillClear. Above the list's press area,
       which lies over the whole pill, and behind a divider of its own, as the mark is. */
    .pill-select .icon-btn.pill-clear {
        position: relative;
        align-self: stretch;
        min-width: 0;
        padding: 0 var(--space-2);
        border-left: var(--space-1) solid var(--colour-line-strong);
        border-radius: 0 var(--radius-6) var(--radius-6) 0;
    }

    .pill-select:focus-within {
        outline: var(--space-1) solid var(--colour-focus);
        outline-offset: 1px;
    }

    .pill-select.disabled {
        opacity: 0.35;
    }

    .pill-select.disabled:hover {
        background: transparent;
    }

    .pill-select.disabled select.pill-list {
        cursor: default;
    }

    /* Several picks at once - see PillMultiSelect. The press area is a button over the whole pill,
       and the list it opens is drawn above the pill: the plate it stands on is anchored by its
       bottom edge. */
    .pill-select button.pill-list {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        margin: 0;
        padding: 0;
        border: 0;
        background: none;
        cursor: pointer;
    }

    .pill-select.disabled button.pill-list {
        cursor: default;
    }

    .pill-select .pill-flyout {
        position: absolute;
        z-index: 25;
        right: 0;
        bottom: calc(100% + var(--space-4));
        display: flex;
        flex-direction: column;
        max-height: min(320px, 50vh);
        padding: var(--space-4) 0;
        border: var(--space-1) solid var(--colour-line-strong);
        border-radius: var(--radius-6);
        background: var(--colour-panel);
        color: var(--colour-ink);
        white-space: nowrap;
    }

    /* What is picked stands at the list's end, nearest the field, and the rest scrolls above it. The bar
       takes its room from the list's width, so the width is measured with it. */
    .pill-select .pill-rest {
        flex: 1 1 auto;
        min-height: 0;
        overflow: hidden auto;
        scrollbar-gutter: stable;
    }

    .pill-select .pill-picked {
        flex: none;
        max-height: min(160px, 25vh);
        overflow: hidden auto;
    }

    .pill-select .pill-rest + .pill-picked {
        margin-top: var(--space-4);
        padding-top: var(--space-4);
        border-top: var(--space-1) solid var(--colour-line);
    }

    /* A row runs from edge to edge, which is what its highlight fills. */
    .pill-select .pill-flyout .check-field {
        padding: var(--space-2) var(--space-12);
    }

    .pill-select .pill-flyout .check-field:hover:not(:has(input:disabled)),
    .pill-select .pill-flyout .check-field:has(input:focus-visible) {
        ${hoverGround}
    }

    .pill-select .pill-flyout .check-field:has(input:disabled) {
        opacity: 0.5;
        cursor: default;
    }

    /* The pin row (#381): the list's last row, below a divider, an action rather than a value. It
       runs from edge to edge as a value's row does, and is pressed while the pick is the pin. */
    .pill-select .pill-flyout .pill-pin-row {
        display: flex;
        flex: none;
        align-items: center;
        gap: var(--space-6);
        margin-top: var(--space-4);
        padding: var(--space-4) var(--space-12) var(--space-2);
        border: 0;
        border-top: var(--space-1) solid var(--colour-line);
        background: transparent;
        color: inherit;
        text-align: left;
        cursor: pointer;
    }

    .pill-select .pill-flyout .pill-pin-row:hover:not(:disabled),
    .pill-select .pill-flyout .pill-pin-row:focus-visible {
        ${hoverGround}
    }

    .pill-select .pill-flyout .pill-pin-row[aria-pressed="true"] {
        color: var(--colour-link);
    }

    .pill-select .pill-flyout .pill-pin-row:disabled {
        opacity: 0.5;
        cursor: default;
    }

    /* A pill whose pick is kept for the project carries the pin beside its value. */
    .pill-select .pill-pinned {
        display: flex;
        align-items: center;
        flex: none;
    }
`;

/**
 * The stage's plates and the pill select that sits on them, which is how every page with a stage
 * takes the two.
 */
export const stageChromeCss = stagePlateCss + pillSelectCss;

/**
 * The stage's edges: a row of three slots along the top and along the bottom, the plates sitting
 * in them. See StageSlots. Shared with the component, which is shared.
 */
export const stageRowCss = `
    /* Each EDGE is one row rather than two independently placed corners.
        
               Absolutely positioning a left cluster and a right cluster works until the stage is narrow -
               and this panel is routinely docked beside code. A Star Destroyer offers twelve factions, so
               its palette is fourteen swatches wide and would have run straight under the renderer switch.
               As a row they meet in the middle and each plate wraps inside itself instead.
        
               pointer-events is load-bearing: the row spans the whole stage, so left as it is it would
               swallow every camera drag that started anywhere near the top or bottom of the viewport. The
               row is transparent to the mouse and only the plates on it are not. */
    .stage-row {
        position: absolute;
        left: 8px;
        right: 8px;
        z-index: 2;
        display: flex;
        gap: var(--space-8);
        pointer-events: none;
    }

    .stage-row > * {
        pointer-events: auto;
    }

    .stage-row .stage-chrome {
        position: static;
    }

    .stage-top {
        top: 8px;
        align-items: flex-start;
    }

    .stage-bottom {
        bottom: 8px;
        align-items: flex-end;
    }

    /* BOTH edges are three-slot rows now, and the middle slot is what the row is about: the colour
           above, the ability command bar below.
    
           The bottom edge used to position two plates absolutely - a centred palette and a corner
           switch - because as a flex row or a grid each squeezed the other, and below about 600px there
           is genuinely not enough space for a centred strip AND a corner plate. That reasoning still
           holds and is why the narrow case below still STACKS rather than compressing anything. What
           changed is the count: the edge carries four groups now, and four absolutely-positioned plates
           cannot be made to meet in the middle at all.
    
           The container query measures the STAGE rather than the window, which is the thing that
           actually varies - this panel is usually docked beside code. */
    @container (max-width: 700px) {
        .stage-row {
            flex-direction: column;
            align-items: center;
            gap: var(--space-6);
        }

        /* Stacked, a slot is one centred line rather than a third of a row. */
        .stage-slot,
        .stage-slot-end,
        .stage-slot-mid {
            flex: 0 0 auto;
            width: auto;
            max-width: 100%;
            justify-content: center;
        }

        /* Read outwards from the model in both directions: the actions nearest the edge, the
           standing choices furthest from it. Reversing the bottom keeps the attack tool closest to
           the bottom of the stage, where it was before the stack. */
        .stage-bottom {
            flex-direction: column-reverse;
        }
    }

    /* The two side slots are EQUAL, which is the whole of what centres the middle one.
    
           They were not: the leading spacer was flex 1 1 0 while the end slot took its natural
           width, so the spacer grew to fill everything left over and shoved the palette rightwards into
           the renderer switch instead of balancing it. A centred element needs the same amount of
           nothing on both sides. */

    .stage-slot {
        flex: 1 1 0;
        min-width: 0;
        display: flex;
        align-items: flex-start;
        gap: var(--space-8);
        flex-wrap: wrap;
    }

    .stage-slot-end {
        justify-content: flex-end;
    }

    /* The middle slot centres its contents; the two side slots being EQUAL is what centres the
       slot itself. */

    .stage-slot-mid {
        justify-content: center;
    }

    .stage-bottom .stage-slot {
        align-items: flex-end;
    }

    /* Nothing in a side slot shrinks. Letting the renderer switch compress turned "Default | Game"
       into "Dif..|Ga..." - a control you can neither read nor aim at - while the palette in the
       middle wraps to another row perfectly well and stays centred doing it. */

    .stage-slot .stage-chrome {
        flex: 0 0 auto;
    }
`;

/**
 * The shared `Combobox`: a text field over a suggestion list. The list is absolutely placed under
 * the field, so a host must not clip it (it renders inside node bodies, forms and flyouts).
 */
export const comboboxCss = `
    .suggest {
        position: relative;
        flex: 1;
        min-width: 0;
        display: flex;
    }

    /* In the theme's input colours, which a webview's own stylesheet need not set: left to the
       browser, the field came out white in a dark theme - the encyclopedia's Screen field and the
       camera flyout's preset to bind. */
    .suggest input {
        width: 100%;
        min-width: 0;
        box-sizing: border-box;
        padding: var(--space-2) var(--space-6);
        background: var(--colour-input);
        color: var(--colour-input-ink);
        border: var(--space-1) solid var(--colour-input-line);
        border-radius: var(--radius-3);
        font-family: var(--font-family-ui);
        font-size: var(--font-size-body);
        outline: none;
    }
    .suggest input:focus { border-color: var(--colour-focus); }

    /* The leading glyph sits inside the field; the text starts after it. */
    .suggest-icon {
        position: absolute;
        left: var(--space-6);
        top: 50%;
        transform: translateY(-50%);
        display: flex;
        color: var(--colour-muted);
        pointer-events: none;
    }
    /* The attribute selector outranks a host's own input[type=text] padding. */
    .suggest.with-icon input[type="text"] { padding-left: calc(var(--space-6) + var(--icon-size-14) + var(--space-4)); }

    .suggest-list {
        position: absolute;
        top: 100%;
        left: 0;
        right: 0;
        max-height: 160px;
        overflow-y: auto;
        z-index: 30;
        background: var(--colour-panel);
        border: var(--space-1) solid var(--colour-focus);
        font-size: var(--font-size-11);
    }

    /* A field at the foot of the dock drops its list upward (Combobox measures the room). */
    .suggest-list.up {
        top: auto;
        bottom: 100%;
    }

    .suggest-item {
        padding: var(--space-2) var(--space-6);
        cursor: pointer;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .suggest-item:hover,
    .suggest-item.highlighted {
        ${hoverGround}
    }

    /* The value the field already holds: offered with the rest, marked so it can be found. */
    .suggest-item.current {
        font-weight: 600;
        ${inactiveSelectedGround}
    }

    .suggest-item.current:hover,
    .suggest-item.current.highlighted {
        ${hoverGround}
    }
`;

/**
 * The panel a stage pill opens beside itself.
 *
 * Shared for the same reason as the plate: the story graph's colour key is this flyout, not a
 * lookalike. The preview's "less cramped" rules for fields inside a flyout stay in its own sheet -
 * they are about the preview's settings, not about what a flyout is.
 */
export const stageFlyoutCss = `
    /* One box, wherever its pill is. Where it sits is not here: it is measured against the pill
       that opened it and set on the box itself (placeStageFlyout), because a pill is not in a
       corner a stylesheet could name. */
    .stage-flyout {
        position: absolute;
        z-index: 3;
        /* Wide enough that a two-line checkbox label is the exception rather than the rule. At 270
           nearly every note and half the labels wrapped, which is what made the panel read as
           cramped even before the sections went in. */
        width: 304px;
        /* Never past the stage; the body scrolls inside instead. The placement sets the real cap,
           which is the room between the pill and the far edge. */
        max-height: calc(100% - 16px);
        display: flex;
        flex-direction: column;
        border: var(--space-1) solid var(--colour-line-strong);
        border-radius: var(--radius-6);
        background: var(--colour-panel);
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
    }
    /* A flyout the reader can size. The placement's cap still holds it against the stage, so a
       remembered height from a taller window cannot push it off the top. */
    .stage-flyout.sizeable { position: absolute; }
    .stage-flyout.sizeable .stage-flyout-body { flex: 1 1 auto; min-height: 0; }

    /* The tail: what joins a flyout to the pill that opened it, the way a speech bubble is joined
       to its speaker. A square turned on its corner with its middle on the box's edge, so the half
       that shows is a point and its two outer sides carry the box's own border. It stands in the
       gap the placement leaves (FLYOUT_GAP) and stops a pixel short of the pill's plate.

       Its place along the edge is set on it, measured from the box's OUTER edge; a positioned
       child is measured from inside the border, hence the margin that takes the border back. */
    .stage-flyout-tail {
        position: absolute;
        box-sizing: border-box;
        width: 10px;
        height: 10px;
        margin-left: calc(-1 * var(--space-1));
        border: var(--space-1) solid var(--colour-line-strong);
        background: var(--colour-panel);
        transform: translateX(-50%) rotate(45deg);
        /* Never a target: it reaches over the gap towards the pill it points at. */
        pointer-events: none;
    }
    /* A flyout BELOW its pill points up from its top edge, one above its pill down from its foot.
       Only the two sides that face outwards are drawn; the other two would cut across the box. */
    .stage-flyout-tail.at-top { top: -6px; border-right: none; border-bottom: none; }
    .stage-flyout-tail.at-bottom { bottom: -6px; border-left: none; border-top: none; }

    .stage-flyout-head {
        display: flex;
        align-items: center;
        gap: var(--space-4);
        padding: var(--space-6) var(--space-6) var(--space-6) var(--space-12);
        border-bottom: var(--space-1) solid var(--colour-line);
        font-size: var(--font-size-11);
        font-weight: 600;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: var(--colour-muted);
    }
    /* Whatever comes first after the title takes the space. A count claims it where there is one,
       and the close button then follows it rather than fighting it for a second auto margin -
       two of those split the gap and left the count stranded in the middle. */
    .stage-flyout-head .section-count { margin-left: auto; }
    .stage-flyout-head .icon-btn:first-of-type { margin-left: auto; }
    .stage-flyout-head .section-count ~ .icon-btn { margin-left: var(--space-4); }
    /* The gap here is BETWEEN sections and is deliberately larger than the one inside them
       (see .dock-section-body): that difference is what makes a heading read as the start of a
       group rather than as one more row in a list. */
    .stage-flyout-body {
        display: flex;
        flex-direction: column;
        gap: var(--space-16);
        padding: var(--space-12) var(--space-12) var(--space-16);
        overflow-y: auto;
    }
`;

/**
 * The item inspector: what the selected row IS, and its bulk geometry tables.
 *
 * Shared because the inspector is its own editor tab and the preview still hosts the same rows -
 * the same definition lists, the same tables, the same swatch. Copying it would make "what a mesh's
 * facts look like" two stylesheets, which is the drift this file exists to prevent. A host that
 * needs more room than a dock allows overrides the caps in its own sheet rather than forking these.
 */
export const inspectorCss = `
    /* What the selected row actually IS, read out of the file.

       A definition list rather than a table: the rows are label/value pairs of wildly different
       lengths - a shader name runs past the column a triangle count needs - and a table would set
       one column width for both. The label column is fixed and the value takes the rest, so the
       labels line up while a long value wraps under itself instead of widening the panel. */
    .inspect-group + .inspect-group { margin-top: var(--space-8); }

    .inspect-title {
        font-size: var(--font-size-smaller);
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--colour-muted);
        margin-bottom: var(--space-4);
    }

    /* The bulk tables, as a tabbed box: a strip of tabs sitting ON the panel they open, which is
       what a reader already knows how to use. It was a mode selector over a paged table, an
       arrangement built for a 320px flyout where a hundred rows at a time was all that would fit.

       Wraps, because three tabs ending in "Bone mapping" reach the edge of a narrow host. */
    .geometry-tabs {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2);
        margin: var(--space-4) 0 0;
    }

    .geometry-tab {
        display: inline-flex;
        align-items: center;
        gap: var(--space-4);
        padding: var(--space-4) var(--space-12);
        border: var(--space-1) solid transparent;
        border-bottom: none;
        border-radius: var(--radius-3) var(--radius-3) 0 0;
        background: none;
        color: var(--colour-muted);
        font: inherit;
        cursor: pointer;
    }
    .geometry-tab:hover:not(:disabled) { ${hoverGround} }
    .geometry-tab:disabled { opacity: 0.4; cursor: default; }

    /* The open tab joins the panel below it: same border, and no line between the two. */
    .geometry-tab.open {
        border-color: var(--colour-line-strong);
        background: var(--colour-panel);
        color: var(--colour-ink);
        margin-bottom: calc(-1 * var(--space-1));
        padding-bottom: var(--space-4);
    }

    .geometry-tab .section-count {
        margin-left: 0;
        font-variant-numeric: tabular-nums;
    }

    /* The geometry box takes the height left under the sections, and every link down to the
       scroller passes it on: a flex column that grows and is allowed to shrink. One link without
       min-height is where the fill stops - it grows to its content instead and the page scrolls.
       The floor keeps the box usable on a short window; the page scrolls to reach it then. */
    .inspect-geometry {
        display: flex;
        flex-direction: column;
        flex: 1 1 0;
        min-height: 320px;
        margin-top: var(--space-16);
        padding-top: var(--space-12);
        border-top: var(--space-1) solid var(--colour-line);
    }

    .inspect-geometry > :not(.geometry-panel) { flex-shrink: 0; }

    .geometry-panel {
        display: flex;
        flex-direction: column;
        flex: 1 1 0;
        min-height: 0;
        border: var(--space-1) solid var(--colour-line-strong);
        border-radius: 0 var(--radius-3) var(--radius-3) var(--radius-3);
        overflow: hidden;
    }

    /* A vertex row is ten columns wide and the list is however long the sub-mesh is, so the table
       scrolls in BOTH directions inside itself and its host keeps its shape. Its height is the
       panel's - a fixed cap here left a tall tab mostly empty and a short one overflowing. */
    .geometry-scroll {
        flex: 1 1 0;
        min-height: 0;
        overflow: auto;
    }

    .geometry-table {
        width: 100%;
        border-collapse: collapse;
        font-family: var(--font-family-code);
        font-size: var(--font-size-smaller);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        user-select: none;
    }

    .geometry-table th, .geometry-table td { padding: var(--space-2) var(--space-8); text-align: right; }

    /* Names read left; every other column is a number. */
    .geometry-table td:last-child, .geometry-table th:last-child { text-align: left; }

    .geometry-table thead th {
        position: sticky;
        top: 0;
        background: var(--colour-panel);
        font-weight: 600;
        text-align: right;
    }

    .geometry-table tbody tr:nth-child(even) {
        background: color-mix(in srgb, currentColor 4%, transparent);
    }

    /* How much of the table is in hand. The rows arrive in pages either way - the server caps a
       request at 500 - and a reader several thousand rows down wants to know whether the end they
       are looking at is the table's end or merely today's. */
    .geometry-foot {
        flex-shrink: 0;
        padding: var(--space-2) var(--space-8);
        border-top: var(--space-1) solid var(--colour-line-strong);
        color: var(--colour-muted);
        font-size: var(--font-size-smaller);
        font-variant-numeric: tabular-nums;
    }

    .inspect-swatch {
        display: inline-block;
        width: 0.8em;
        height: 0.8em;
        margin-right: var(--space-4);
        vertical-align: -1px;
        border-radius: var(--radius-3);
        /* Over a border rather than inside it: a border would eat into the colour being judged. */
        outline: var(--space-1) solid var(--colour-line-strong);
        outline-offset: -1px;
    }
`;

/**
 * The flyout a row's info pill opens beside the dock - a hardpoint card's measurements, an
 * ability's facts, a story type's documentation.
 *
 * Shared since the story graph's palette took it from the model preview: the same box, placed the
 * same way (anchorFlyout), with the same tail. The markup is DetailsFlyout.
 */
export const detailsFlyoutCss = `
    /* Pinned against the WINDOW, because the row it belongs to lives inside a scroller that would
       clip it. anchorFlyout supplies the corner; everything here is the box itself. */

    .details-flyout {
        position: fixed;
        z-index: 6;
        width: 320px;
        max-height: 62vh;
        display: flex;
        flex-direction: column;
        border: var(--space-1) solid var(--colour-line-strong);
        border-radius: var(--radius-6);
        background: var(--colour-panel);
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
    }

    .details-head {
        display: flex;
        align-items: baseline;
        gap: var(--space-6);
        padding: var(--space-4) var(--space-4) var(--space-4) var(--space-8);
        border-bottom: var(--space-1) solid var(--colour-line);
        font-size: var(--font-size-11);
    }

    .details-title {
        font-weight: 600;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    /* Takes what is left and gives it back: the title is what identifies the row, so it is the
       half that survives a narrow box. */

    .details-subtitle {
        flex: 1;
        min-width: 0;
        color: var(--colour-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .details-head .icon-btn {
        margin-left: auto;
        align-self: center;
    }

    .details-body {
        display: flex;
        flex-direction: column;
        gap: var(--space-8);
        padding: var(--space-8) var(--space-8) var(--space-8);
        overflow-y: auto;
    }

    /* The tail: what joins the flyout to the pill that opened it, the way a speech bubble is
       joined to its speaker. A square turned on its corner with its middle on the edge that faces
       the dock, so the half that shows is a point and its two outer sides carry the box's own
       border. It stands in the gap the placement leaves and stops a pixel short of the dock.

       Its place down the edge is set on it, measured from the box's OUTER edge; a positioned child
       is measured from inside the border, hence the margin that takes the border back. */

    .details-tail {
        position: absolute;
        right: -6px;
        box-sizing: border-box;
        width: 10px;
        height: 10px;
        margin-top: calc(-1 * var(--space-1));
        border: var(--space-1) solid var(--colour-line-strong);
        border-bottom: none;
        border-left: none;
        background: var(--colour-panel);
        transform: translateY(-50%) rotate(45deg);
        /* Never a target: it reaches over the gap towards the pill it points at. */
        pointer-events: none;
    }
`;

/**
 * The search of a list in a dock: a plate with a magnifier and the list's own toggles, whose field
 * opens to the left of icons that never move.
 *
 * Shared since the story graph's palette took the model tree's search. The markup is SearchPlate.
 */
export const searchPlateCss = `
    /* Drawn ON the list, hard against its bottom-right corner.

       Closed, it is a few icons hugging the right. Open, it also claims the left edge of the pane -
       which is the whole reason for floating it: sharing a row with the icons, the field measured
       58px of the 214 a docked panel has, and a name does not fit in 58px. Nothing moves when it
       opens, because the icons are anchored to the right edge either way. */

    .search-plate {
        z-index: 2;
        display: flex;
        align-items: center;
        justify-content: flex-end;
        /* Wraps, and the plate is anchored by its BOTTOM, so a line that does not fit is added
           above the icons rather than below them. The icons therefore never move whatever the dock
           is doing: wide, this is one row with the field to their left, which is the shape it was
           designed as; narrow, the field takes a line of its own on top. Measured at a docked 214px
           the field got 34px sharing the row - not enough to read a name in - and the same layout
           at twice the width gives it 135px, which is. */
        flex-wrap: wrap;
        gap: var(--space-4);
    }

    /* The plate itself, which a pill of tools over a canvas takes too (.tool-plate): rows or a
       picture run underneath it, and a transparent strip over them is unreadable in both
       directions. */

    .search-plate,
    .tool-plate {
        padding: var(--space-2);
        border-radius: var(--radius-6);
        background: color-mix(in srgb, var(--colour-sidebar) 88%, transparent);
        border: var(--space-1) solid var(--colour-line-strong);
    }

    /* On the corner of a list that scrolls inside a pane of its own, which the pane positions. */

    .search-plate.floating {
        position: absolute;
        right: 6px;
        bottom: 6px;
    }

    /* Where its host puts it, among other controls on a corner. */

    .search-plate.placed {
        position: relative;
    }

    /* On a page rather than in a dock: controls 24px tall with air around them. Open, the plate has
       the width its left edge was dragged to, from the corner it stands on, and never more than the
       page has. It grows its padding OUTWARDS, so the icons stay where they were while closed. */

    .search-plate.on-page {
        --plate-control: 24px;
        box-sizing: border-box;
        padding: var(--space-4);
    }

    .search-plate.floating.on-page {
        right: var(--space-12);
        bottom: var(--space-12);
    }

    .search-plate.on-page.open {
        width: min(var(--plate-width), calc(100% - var(--space-16)));
        margin: 0 calc(-1 * var(--space-4)) calc(-1 * var(--space-4)) 0;
        padding: var(--space-8);
        gap: var(--space-8);
    }

    .search-plate.on-page .search-plate-icons {
        gap: var(--space-8);
    }

    /* On the plate's left edge, as a dock's is. */

    .search-plate .search-plate-resize {
        position: absolute;
        top: 0;
        left: -3px;
        z-index: 1;
        width: 6px;
        height: 100%;
        cursor: ew-resize;
    }

    .search-plate .search-plate-resize:hover,
    .search-plate .search-plate-resize:active {
        background: var(--colour-sash);
    }

    /* At the foot of a scroller it is the last child of: it stays on the scroller's bottom edge
       while the list moves under it, and the room it takes at the end of the content is the pad
       that lets the last row be scrolled clear of it. Closed it is as wide as its icons, against
       the right; open it takes the row. */

    .search-plate.sticky {
        position: sticky;
        bottom: 6px;
        width: fit-content;
        margin-left: auto;
        /* In a column that is taller than what it holds, the plate takes the foot: the free space
           goes above it. In an ordinary block these two do nothing. */
        margin-top: auto;
        align-self: flex-end;
    }

    .search-plate.sticky.open:not(.beside) {
        width: auto;
        margin-left: 0;
        align-self: stretch;
    }

    /* The field's box: the input, with the three ways of reading a pattern over its trailing edge.
       In the plate's own row it takes the room to the left of the icons. The basis is what decides
       where it wraps: below this it is not worth having on the row, and the whole line goes above
       the icons instead. */

    .search-plate .search-plate-box {
        position: relative;
        display: flex;
        align-items: center;
        flex: 1 1 180px;
        min-width: 0;
    }

    /* Beside the plate, for a plate in a dock: SearchPlate places it against the window, as tall
       as the plate and with its right edge under the plate's left one. The two then draw as one
       plate that grew leftwards, over the stage, where a name has room. Fixed, because the plate
       stands in a panel that scrolls and a child of one is clipped by it. Above the stage's own
       flyouts: the reader opened this last, and is typing in it. */

    .search-plate .search-plate-box.beside {
        position: fixed;
        z-index: 25;
        box-sizing: border-box;
        padding: var(--space-2);
        border: var(--space-1) solid var(--colour-line-strong);
        border-radius: var(--radius-6) 0 0 var(--radius-6);
        background: color-mix(in srgb, var(--colour-sidebar) 94%, transparent);
    }

    .search-plate.beside {
        border-top-left-radius: 0;
        border-bottom-left-radius: 0;
    }

    /* The line above the field: the search's dropdown filters as pills, and why a pattern does not
       compile. A whole line of its own, so the field and the icons wrap under it and - the plate
       being anchored by its bottom - the line is added above icons that do not move. */

    .search-plate .search-plate-above {
        flex: 1 0 100%;
        display: flex;
        flex-direction: column;
        gap: var(--space-8);
        min-width: 0;
    }

    /* A band of its own over the field: three slots of one width, filled from the left, a pill each.
       A pill is as wide as its slot whatever is picked, so nothing moves with a pick; a fourth takes
       a line above. The band runs to the plate's edges, and its room takes the focus ring, which
       stands 2px outside a pill. */

    .search-plate .search-plate-pills {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: var(--space-8);
        margin: calc(-1 * var(--space-8)) calc(-1 * var(--space-8)) 0;
        padding: var(--space-8);
        border-bottom: var(--space-1) solid var(--colour-line);
    }

    .search-plate .search-plate-pills .pill-select {
        display: flex;
        gap: var(--space-6);
        min-width: 0;
        height: 24px;
        padding-left: var(--space-8);
    }

    /* What does not fit its slot is cut; the tooltip and the list have it whole. */

    .search-plate .pill-select .pill-value {
        flex: 1 1 0;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        text-align: left;
    }

    .search-plate .search-plate-pills .pill-mark,
    .search-plate .search-plate-pills .icon-btn.pill-clear {
        padding: 0 var(--space-4);
    }

    /* The list opens from its pill's left edge, clear of the plate's; the last slot's from its right,
       where the page ends. */

    .search-plate .search-plate-pills .pill-flyout {
        right: auto;
        left: -1px;
        bottom: calc(100% + var(--space-12));
        min-width: 100%;
    }

    .search-plate .search-plate-pills > :nth-child(3n) .pill-flyout {
        right: -1px;
        left: auto;
    }

    /* A pill away from its resting value narrows the list. It carries the accent a quick filter
       does, so an open plate shows at a glance which of its filters are set. */

    .search-plate .pill-select.set {
        border-color: var(--colour-action-edge);
        background: var(--colour-action);
        color: var(--colour-action-ink);
    }

    .search-plate .pill-select.set .pill-mark {
        border-left-color: var(--colour-action-ink);
        opacity: 1;
    }

    .search-plate .pill-select.set > svg {
        opacity: 1;
    }

    .search-plate .pill-select.set .icon-btn.pill-clear {
        border-left-color: var(--colour-action-ink);
        color: var(--colour-action-ink);
        opacity: 1;
    }

    .search-plate .search-plate-error {
        padding: 0 var(--space-2);
        font-size: var(--font-size-smaller);
        color: var(--colour-error);
        overflow-wrap: anywhere;
    }

    /* A count on a quick filter: how many rows switching it on would bring back. */

    .search-plate .search-plate-count {
        font-size: var(--font-size-smallest);
        font-variant-numeric: tabular-nums;
    }

    /* The editor's own input tokens, declared rather than inherited. Every other input in the
       extension picks these up from the rule VS Code injects into a webview, but this one sits on
       a plate of its own over a list, where an input that merely happens to look right is one host
       stylesheet change away from looking wrong. Rounded to match the plate it stands in. */

    .search-plate .search-plate-field {
        width: 100%;
        min-width: 0;
        box-sizing: border-box;
        /* The ICONS' height, exactly. Left to its own, the field came out 27px against their 22,
           so opening it grew the row from 30 to 35 - and because the plate is anchored by its
           bottom and its items are centred, the whole icon strip rose 2px under the pointer that
           had just pressed it. Padding goes with it: an input centres its own text once it has a
           height, so the vertical padding was only ever there to make one. */
        height: var(--plate-control, 22px);
        padding: 0 var(--search-modes-inset) 0 var(--space-8);
        color: var(--colour-input-ink);
        background: var(--colour-input);
        border: var(--space-1) solid var(--colour-input-line);
        border-radius: var(--radius-3);
        font-family: inherit;
        font-size: inherit;
    }

    /* Inset, so the ring is drawn ON the field rather than growing it - an outline that adds a
       pixel each side would nudge the icons every time the box took focus. */

    .search-plate .search-plate-field:focus {
        outline: var(--space-1) solid var(--colour-focus);
        outline-offset: -1px;
    }

    /* A pattern that does not compile empties the list. The field says so before the reader goes
       looking for the rows. */

    .search-plate .search-plate-field[aria-invalid="true"] {
        border-color: var(--colour-error);
    }

    /* The three modes, over the field's trailing edge. One of three, but NOT drawn as the joined,
       filled segments a settings pane gets: three of those wall to wall inside a 22px field read
       as squeezed, a block the pattern had to fit beside. Here each is a glyph with air around it,
       the way an editor's find widget draws them - no border, no fill, and only the chosen one
       carries the accent. */

    .search-plate .search-plate-modes {
        position: absolute;
        right: 4px;
        display: flex;
    }

    .search-plate .search-plate-box.beside .search-plate-modes {
        right: 7px;
    }

    .search-plate .search-plate-modes .mode-selector {
        width: auto;
        gap: var(--space-4);
    }

    .search-plate .search-plate-modes .mode-selector button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: 0 0 auto;
        width: 20px;
        min-width: 20px;
        height: 16px;
        padding: 0;
        border: none;
        border-radius: var(--radius-3);
        background: transparent;
        color: var(--colour-input-ink);
    }

    /* A mode is drawn as the characters it means, in the code font those characters are typed in.
       The asterisk and the dot sit high and low in their cells, so the line is as tall as the
       button and the mark is centred by the flex box rather than by a line height. At the field's
       own ink and full strength: two thin characters dimmed the way an idle icon is came out too
       faint to read, and the accent on the chosen one is enough to tell them apart. */

    .search-plate .search-plate-modes .mode-mark {
        font-family: var(--font-family-code);
        font-size: var(--font-size-12);
        line-height: 1;
        letter-spacing: 0;
    }

    .search-plate .search-plate-modes .mode-selector button:hover {
        background: var(--colour-action-2-hover);
    }

    .search-plate.on-page .search-plate-modes .mode-selector {
        gap: var(--space-6);
    }

    .search-plate.on-page .search-plate-modes .mode-selector button {
        height: 18px;
    }

    .search-plate .search-plate-modes .mode-selector button.active {
        background: var(--colour-action);
        color: var(--colour-action-ink);
    }

    /* The one button that never moves. Everything else in this row is what it opens onto, so it
       keeps its width whichever of the two is showing. */

    .search-plate .search-plate-toggle {
        flex: 0 0 auto;
    }

    .search-plate-icons {
        display: flex;
        align-items: center;
        gap: var(--space-4);
        flex: 0 0 auto;
    }

    .search-plate .icon-btn {
        font-size: var(--font-size-smaller);
        padding: var(--space-2) var(--space-8);
        border-radius: var(--radius-6);
    }

    .search-plate.on-page .search-plate-icons .icon-btn {
        box-sizing: border-box;
        height: var(--plate-control);
    }

    /* The filter icon once something is set: the reset. In the warning colour rather than the
       accent the quick filters carry, or it would read as one more toggle that happens to be on.
       At full strength: an icon button rests at 72%, and the warning colour dimmed that far came
       out a pale tan on a light theme's panel, well under the contrast an icon needs. */

    .search-plate .icon-btn.search-plate-reset.set {
        color: var(--colour-warning);
        opacity: 1;
    }
`;

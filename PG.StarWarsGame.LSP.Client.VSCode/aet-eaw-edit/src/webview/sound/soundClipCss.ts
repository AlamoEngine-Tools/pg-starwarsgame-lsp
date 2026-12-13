// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

/**
 * A clip on the sound player's stage: the map with its window, the ruler and the waveform with its name
 * and zoom pill. A lone clip takes the stage's height; several each keep one fixed height, framed, and the
 * stage scrolls through them. The one the transport plays is marked.
 */
export const soundClipCss = `
    .sound-clip {
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
    }
    .several .sound-clip {
        flex: none;
        padding: var(--space-8);
        border: var(--space-1) solid var(--colour-line);
        border-radius: var(--radius-6);
        /* Scrolled to, a clip stops below its list's pinned heading rather than under it. */
        scroll-margin-top: 28px;
    }
    .several .sound-clip.selected {
        border-color: var(--colour-action-edge);
    }
    .clip-map {
        position: relative;
        flex: none;
        height: 30px;
        border-radius: var(--radius-3);
        background: color-mix(in srgb, var(--colour-ink) 6%, transparent);
        touch-action: none;
        cursor: pointer;
    }
    .several .clip-map {
        height: 22px;
    }
    .clip-window {
        position: absolute;
        top: 0;
        bottom: 0;
        box-sizing: border-box;
        border: var(--space-2) solid var(--colour-line-strong);
        border-radius: var(--radius-3);
        background: color-mix(in srgb, var(--colour-action) 12%, transparent);
        cursor: grab;
    }
    .selected .clip-window {
        border-color: var(--colour-action-edge);
    }
    .clip-window:active {
        cursor: grabbing;
    }
    .clip-window-edge {
        position: absolute;
        top: 0;
        bottom: 0;
        width: 8px;
        cursor: ew-resize;
    }
    .clip-window-edge.left {
        left: -4px;
    }
    .clip-window-edge.right {
        right: -4px;
    }
    .clip-wave {
        position: relative;
        flex: 1;
        min-height: 0;
        border-radius: var(--radius-3);
    }
    /* One height for every waveform of a subject of several, whatever their number. */
    .several .clip-wave {
        flex: none;
        height: 96px;
    }
    .several .selected .clip-wave {
        background: color-mix(in srgb, var(--colour-action) 8%, transparent);
    }
    .clip-label {
        position: absolute;
        top: var(--space-4);
        left: var(--space-6);
        max-width: 50%;
        padding: 0 var(--space-4);
        border-radius: var(--radius-3);
        background: var(--colour-panel);
        font-size: var(--font-size-11);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        pointer-events: none;
    }
    .clip-zoom {
        position: absolute;
        top: var(--space-4);
        right: var(--space-6);
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: var(--space-1);
        border: var(--space-1) solid var(--colour-line-strong);
        border-radius: var(--radius-6);
        background: var(--colour-panel);
    }
    .clip-zoom-level {
        min-width: 36px;
        text-align: center;
        font-variant-numeric: tabular-nums;
    }
    .clip-zoom-divider {
        width: var(--space-1);
        height: 14px;
        background: var(--colour-line-strong);
    }
    /* A sample's line of text, under its waveform: one line, cut short with its whole text on hover. */
    .clip-text {
        flex: none;
        margin: 0;
        padding: 0 var(--space-6);
        color: var(--colour-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
`;

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The story graph's global rules: what rete renders into the graph's root, outside any component.

import { comboboxCss } from "../../shared/dockChrome";
import { createGlobalStyle } from "styled-components";

export const GraphStyle = createGlobalStyle`
    /* The graph's own rules, for what is inside its root. A page that mounts the graph has
       elements of its own, so nothing here names the page or a bare element: the reset and the
       text-entry rule sit under the graph's root, at the weight a bare selector has, so every
       rule that used to win over them still does. The page itself - its height, its ground, the
       token layer at its root - is the mounting page's to style. */
    :where([data-story-graph]),
    :where([data-story-graph]) * {
        box-sizing: border-box;
        margin: 0;
        padding: 0;
    }

    /* Text entry needs a caret and selection to be usable at all. */
    :where([data-story-graph]) input,
    :where([data-story-graph]) textarea {
        user-select: text;
        -webkit-user-select: text;
    }

    /* Diagnostic messages and sim log lines are worth copying out, and neither panel has a drag
       gesture of its own, so a selection there can't strand one. */
    .problem-msg {
        user-select: text;
        -webkit-user-select: text;
    }

    /* Jump-to-node flash: a bright pulsing ring so a diagnostic's culprit node is unmistakable in
       a large graph. The animated box-shadow transiently overrides a node's branch-glow shadow. */
    @keyframes story-flash {
        0%, 100% {
            box-shadow: 0 0 0 0 rgba(0, 0, 0, 0);
        }
        20%, 60% {
            box-shadow: 0 0 0 4px var(--colour-focus),
            0 0 18px 6px var(--colour-focus);
        }
    }

    .story-flash {
        animation: story-flash 0.8s ease-in-out 2;
        border-radius: var(--radius-6);
        z-index: 5;
    }

    /* Same reason as the selection outline: on an OR node the ring belongs to the diamond, not to
       the transparent box around it. */
    .story-flash.k-OrJunction, .story-flash.k-StagingOr {
        animation: none;
    }

    .story-flash.k-OrJunction .diamond, .story-flash.k-StagingOr .diamond {
        animation: story-flash 0.8s ease-in-out 2;
    }

    /* The shared Combobox - global because it renders inside Event node bodies, the toolbar's
       create forms and the simulator's dialogs. */
    ${comboboxCss}
        /* Diagnostic severity accents - node header badges and the problems list. */
    .diag-badge {
        font-size: var(--font-size-10);
        font-weight: bold;
        padding: 0 var(--space-2);
    }

    .diag-badge.diag-error {
        color: var(--colour-critical);
    }

    .diag-badge.diag-warning {
        color: var(--colour-data-yellow);
    }

    .diag-badge.diag-info {
        color: var(--colour-data-blue);
    }

    .type-empty {
        padding: var(--space-1) var(--space-6);
        border: var(--space-1) dashed var(--colour-line);
        border-radius: var(--radius-3);
        color: var(--colour-muted);
        font-style: italic;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    /* A wire from a reward dot is running: what the reward can reach is lit, the rest dimmed. */
    .reward-wiring [data-node-id]:not(.reach-in) {
        opacity: 0.35;
    }

    .reward-wiring [data-node-id].reach-in {
        outline: 2px solid var(--colour-focus);
        outline-offset: 2px;
    }
`;

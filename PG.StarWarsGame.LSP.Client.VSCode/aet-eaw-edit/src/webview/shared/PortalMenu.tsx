// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A menu portalled to the body: its look. How it goes away is `useMenuDismiss` with `MENU`.
//
// A menu that belongs to something on a canvas cannot be a child of it - the canvas scales and clips
// its children - so it is portalled to the body and placed against the window.

import { createGlobalStyle } from "styled-components";

import { tokensRootCss } from "./tokens";

export const PortalMenuStyles = createGlobalStyle`
    /* Portalled to the body, so it is inside no panel's Shell and inherits none of the tokens
       interpolated there - the same trap the info tooltip documents. */
    ${tokensRootCss}
    .portal-menu {
        position: fixed;
        z-index: 40;
        display: flex;
        flex-direction: column;
        padding: var(--space-4) 0;
        border-radius: var(--radius-6);
        border: var(--space-1) solid var(--colour-hover-widget-line);
        background: var(--colour-hover-widget);
        color: var(--colour-hover-widget-ink);
        box-shadow: 0 3px 10px rgba(0, 0, 0, 0.45);
        font-family: var(--font-family-ui);
        font-size: var(--font-size-12);
    }

    /* Icon then label: the icon is what the reader learns to aim at, the label is what teaches it.
       The whole row of the menu, which is what the highlight fills. */
    .portal-menu button {
        display: flex;
        align-items: center;
        gap: var(--space-8);
        box-sizing: border-box;
        width: 100%;
        padding: var(--space-4) var(--space-12);
        border: none;
        border-radius: 0;
        background: transparent;
        color: inherit;
        font: inherit;
        text-align: left;
        white-space: nowrap;
        cursor: pointer;
    }

    .portal-menu button:enabled:hover {
        background: var(--colour-toolbar-hover);
    }

    .portal-menu button:disabled {
        opacity: 0.5;
        cursor: default;
    }

    /* The column a checkable entry's tick stands in, kept while it is off so the labels line up. */
    .portal-menu .menu-check {
        display: inline-flex;
        width: 14px;
        flex-shrink: 0;
    }
`;

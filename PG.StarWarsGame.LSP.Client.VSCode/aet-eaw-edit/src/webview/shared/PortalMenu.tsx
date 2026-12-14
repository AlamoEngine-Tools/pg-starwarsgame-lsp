// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A menu portalled to the body: its look, and the ways it goes away.
//
// A menu that belongs to something on a canvas cannot be a child of it - the canvas scales and clips
// its children - so it is portalled to the body and placed against the window. Shared by every such
// menu, because dismissal is where they went apart: the reward list copied the path menu's rule that
// any wheel closes it, and so closed when its own rows were scrolled.

import { useEffect, useEffectEvent } from "react";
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
`;

/** Something that can say whether it holds a node: an element, or a stand-in for one in a test. */
export interface Holder {
    contains(node: Node | null): boolean;
}

/** Whether an event's target lies outside every one of the menu's own elements. */
export function isOutside(
    target: EventTarget | null,
    inside: readonly (Holder | null | undefined)[],
): boolean {
    return !inside.some((holder) => holder?.contains(target as Node | null));
}

/**
 * Closes an open menu on Escape, on a press outside it, on a wheel outside it and on a resize: a
 * menu that stays behind after the pointer has gone elsewhere is in the way, and one left standing
 * while the canvas under it scrolls is detached from what it belongs to. A press or a wheel inside
 * the menu is the menu's own - a list in it scrolls.
 *
 * `inside` names the menu's elements when an event arrives: the menu itself, and the button that
 * opened it where there is one, so that button's own press can close it. It reads refs, so it is
 * not something the listeners are set up again for.
 */
export function useMenuDismiss(
    open: boolean,
    inside: () => readonly (Holder | null | undefined)[],
    close: () => void,
): void {
    const held = useEffectEvent(() => inside());
    useEffect(() => {
        if (!open) {
            return;
        }

        const onKey = (event: KeyboardEvent): void => {
            if (event.key === "Escape") {
                close();
            }
        };
        const onOutside = (event: Event): void => {
            if (isOutside(event.target, held())) {
                close();
            }
        };

        window.addEventListener("keydown", onKey);
        window.addEventListener("mousedown", onOutside, true);
        window.addEventListener("wheel", onOutside, true);
        window.addEventListener("resize", close);
        return () => {
            window.removeEventListener("keydown", onKey);
            window.removeEventListener("mousedown", onOutside, true);
            window.removeEventListener("wheel", onOutside, true);
            window.removeEventListener("resize", close);
        };
    }, [open, close]);
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// How a flyout or a menu goes away, for every one of them.
//
// Each used to write its own listeners, and they went apart: the grid's Columns flyout listened for a
// scroll on an element that had stopped being the table's scroller, so it stood still while the rows
// moved away under it, and the reward list copied the path menu's rule that any wheel closes it, so
// closed when its own rows were scrolled. One hook, told which events close the flyout at hand;
// Escape always does.

import { useEffect, useEffectEvent } from "react";

/** Something that can say whether it holds a node: an element, or a stand-in for one in a test. */
export interface Holder {
    contains(node: Node | null): boolean;
}

/** Whether an event's target lies outside every one of the flyout's own elements. */
export function isOutside(
    target: EventTarget | null,
    inside: readonly (Holder | null | undefined)[],
): boolean {
    return !inside.some((holder) => holder?.contains(target as Node | null));
}

/**
 * Every element `selector` matches, as one holder: the buttons that open a flyout where a page draws
 * one per row, so that pressing any of them is the button's own press and not a press outside.
 * Anything that is not an element - a text node, the document - lies outside it.
 */
export function matching(selector: string): Holder {
    return {
        contains: (node) =>
            ((node as Partial<Element> | null)?.closest?.(selector) ?? null) !==
            null,
    };
}

/** How far a watched position may drift before the flyout counts as left behind, in pixels. */
const DRIFT = 2;

/** The events that close a flyout, besides Escape. */
export interface DismissOn {
    /** A press outside it. */
    press?: boolean;
    /** The wheel outside it. A list inside it scrolls, and that keeps it open. */
    wheel?: boolean;
    /**
     * A scroll outside it that moves what it hangs from: a position, read when the flyout opens and
     * again on every scroll, null once that thing is gone. Watched rather than closing on any scroll,
     * because not every scroll is the reader's: a cell losing the caret puts its text back and nudges
     * its scroller sideways by a few pixels, a frame after the press that opened the menu.
     */
    scroll?: () => number | null;
    /** The window resized. */
    resize?: boolean;
}

/**
 * A menu portalled to the body. A menu left standing after the pointer has gone elsewhere is in the
 * way, and one left while the canvas under it scrolls is detached from what it belongs to.
 */
export const MENU: DismissOn = { press: true, wheel: true, resize: true };

/**
 * Closes an open flyout on Escape and on the events `on` names.
 *
 * `inside` names the flyout's elements when an event arrives: the flyout itself, and the button that
 * opened it where there is one, so that button's own press can toggle it. It reads refs, so it is not
 * something the listeners are set up again for, and neither is `close`.
 */
export function useMenuDismiss(
    open: boolean,
    inside: () => readonly (Holder | null | undefined)[],
    close: () => void,
    on: DismissOn = MENU,
): void {
    const held = useEffectEvent(() => inside());
    const shut = useEffectEvent(() => close());
    const watched = useEffectEvent((): number | null => on.scroll?.() ?? null);
    const press = on.press === true;
    const wheel = on.wheel === true;
    const scroll = on.scroll !== undefined;
    const resize = on.resize === true;

    useEffect(() => {
        if (!open) {
            return;
        }

        const onKey = (event: KeyboardEvent): void => {
            if (event.key === "Escape") {
                shut();
            }
        };
        const onOutside = (event: Event): void => {
            if (isOutside(event.target, held())) {
                shut();
            }
        };
        const openedAt = scroll ? watched() : null;
        const onScroll = (event: Event): void => {
            if (!isOutside(event.target, held())) {
                return;
            }

            const now = watched();
            if (
                now === null ||
                openedAt === null ||
                Math.abs(now - openedAt) > DRIFT
            ) {
                shut();
            }
        };
        const onResize = (): void => shut();

        window.addEventListener("keydown", onKey);
        if (press) {
            window.addEventListener("pointerdown", onOutside, true);
        }
        if (wheel) {
            window.addEventListener("wheel", onOutside, true);
        }
        if (scroll) {
            window.addEventListener("scroll", onScroll, true);
        }
        if (resize) {
            window.addEventListener("resize", onResize);
        }
        return () => {
            window.removeEventListener("keydown", onKey);
            window.removeEventListener("pointerdown", onOutside, true);
            window.removeEventListener("wheel", onOutside, true);
            window.removeEventListener("scroll", onScroll, true);
            window.removeEventListener("resize", onResize);
        };
    }, [open, press, wheel, scroll, resize]);
}

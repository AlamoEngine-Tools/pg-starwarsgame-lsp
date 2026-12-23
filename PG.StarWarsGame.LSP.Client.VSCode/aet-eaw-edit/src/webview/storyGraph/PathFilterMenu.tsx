// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The event node's filter button, and the three directions behind it.
//
// One icon in the node header, as before - the header is where space is tightest and three buttons
// there would cost every node two more icons. Pressing it opens a small menu beside it: what leads
// here, the whole path, what follows from here.
//
// The menu is PORTALLED to the body and placed against the window, like the info tooltip, because a
// node lives inside rete's transformed content holder: a child of it would be scaled by the zoom and
// clipped by the canvas. `placeTooltip` decides above or below from the room available, so a node at
// the bottom edge opens upwards.

import * as l10n from "@vscode/l10n";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createGlobalStyle } from "styled-components";
import { selectedGround } from "../shared/grounds";

import { Icon } from "../shared/Icon";
import { PortalMenuStyles } from "../shared/PortalMenu";
import { useMenuDismiss } from "../shared/useMenuDismiss";
import { placeTooltip, type TooltipPlacement } from "../shared/tooltipPlace";

import { PATH_DIRECTIONS, type PathDirection } from "./pathDirection";

// What this menu adds to the portalled menu's look (see PortalMenu).
const MenuStyles = createGlobalStyle`
    /* The direction already applied, so reopening the menu says where you are - under the
       pointer too, where the menu's own highlight would otherwise take it. */
    .path-menu button[aria-checked="true"],
    .path-menu button[aria-checked="true"]:enabled:hover {
        ${selectedGround}
    }
`;

export interface PathFilterMenuProps {
    /** Applies one direction. The caller supplies the event. */
    onPick: (direction: PathDirection) => void;

    /** The direction currently filtering on this event, if it is the filtered one. */
    active?: PathDirection;

    /** Opens the menu on first render - for tests, which cannot click. */
    initiallyOpen?: boolean;
}

export function PathFilterMenu({
    onPick,
    active,
    initiallyOpen = false,
}: PathFilterMenuProps): React.JSX.Element {
    const [open, setOpen] = useState(initiallyOpen);
    const [placement, setPlacement] = useState<TooltipPlacement | null>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);

    const place = useCallback(() => {
        const button = buttonRef.current;
        const menu = menuRef.current;
        if (!button || !menu) {
            return;
        }

        const anchor = button.getBoundingClientRect();
        const size = menu.getBoundingClientRect();
        setPlacement(
            placeTooltip({
                anchor,
                size: { width: size.width, height: size.height },
                window: {
                    width: window.innerWidth,
                    height: window.innerHeight,
                },
            }),
        );
    }, []);

    useLayoutEffect(() => {
        if (open) {
            place();
        }
    }, [open, place]);

    // The button counts as the menu's own: its press closes the menu itself.
    const close = useCallback(() => setOpen(false), []);
    useMenuDismiss(open, () => [menuRef.current, buttonRef.current], close);

    return (
        <>
            <button
                ref={buttonRef}
                title={l10n.t("Filter by path")}
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={() => setOpen((value) => !value)}
            >
                <Icon name="filter" />
            </button>
            {open &&
                createPortal(
                    <>
                        <PortalMenuStyles />
                        <MenuStyles />
                        <PathDirectionMenu
                            ref={menuRef}
                            active={active}
                            placement={placement}
                            onPick={(direction) => {
                                setOpen(false);
                                onPick(direction);
                            }}
                        />
                    </>,
                    document.body,
                )}
        </>
    );
}

export interface PathDirectionMenuProps {
    onPick: (direction: PathDirection) => void;
    active?: PathDirection;

    /** Where the menu sits, or null while it is being measured. */
    placement?: TooltipPlacement | null;
    ref?: React.Ref<HTMLDivElement>;
}

/**
 * The menu itself, without the portal - which is what makes it testable: rendering a portal needs a
 * document, and the webview tests render to a string.
 */
export function PathDirectionMenu({
    onPick,
    active,
    placement = null,
    ref,
}: PathDirectionMenuProps): React.JSX.Element {
    return (
        <div
            ref={ref}
            className="portal-menu path-menu"
            role="menu"
            aria-label={l10n.t("Filter by path")}
            style={
                placement === null
                    ? // Measured before it is placed: render it out of sight rather than at the corner,
                      // where it would flash on every open.
                      { visibility: "hidden", left: 0, top: 0 }
                    : { left: placement.left, top: placement.top }
            }
        >
            {PATH_DIRECTIONS.map((choice) => (
                <button
                    key={choice.direction}
                    role="menuitemradio"
                    aria-checked={active === choice.direction}
                    onClick={() => onPick(choice.direction)}
                >
                    <Icon name={choice.icon} />
                    {choice.label}
                </button>
            ))}
        </div>
    );
}

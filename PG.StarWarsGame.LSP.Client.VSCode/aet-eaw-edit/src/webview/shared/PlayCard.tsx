// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A card for something that plays: the model preview's animation actions and the sound player's sounds
// (#499). Full width in the dock; its play button on the left, vertically centred across the card; its
// name on the first row, left aligned; below it whatever the host gives it - an action's takes, a sound's
// facts. The card whose subject is the current one is marked; its button is pressed while it runs.

import type { ReactNode } from "react";

import { Icon, type IconName } from "./Icon";

export interface PlayCardProps {
    /** The card's name, which also names its play button to a screen reader. */
    name: string;
    /** The play button's tooltip: what pressing it does. */
    title: string;
    /** The button's glyph: play, pause, or stop for a card that stops what plays. */
    icon: IconName;
    /** The card's subject is the current one. */
    active: boolean;
    /** The card's subject is running. */
    pressed: boolean;
    onPress: () => void;
    /** The rows below the name. */
    children?: ReactNode;
}

export function PlayCard({
    name,
    title,
    icon,
    active,
    pressed,
    onPress,
    children,
}: PlayCardProps): React.JSX.Element {
    return (
        <div className={active ? "play-card active" : "play-card"}>
            <button
                type="button"
                className="play-card-button"
                aria-pressed={pressed}
                aria-label={name}
                title={title}
                onClick={onPress}
            >
                <Icon name={icon} size={16} />
            </button>
            <span className="play-card-body">
                <span className="play-card-name">{name}</span>
                {children}
            </span>
        </div>
    );
}

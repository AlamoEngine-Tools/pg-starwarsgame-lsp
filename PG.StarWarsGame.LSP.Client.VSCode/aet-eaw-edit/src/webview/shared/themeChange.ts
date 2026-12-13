// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A colour theme switched while a panel is open. The style sheet follows by itself: every role is a
// var() over what the editor writes. A 2D canvas does not - it keeps the colours it was drawn in
// until something draws it again - so whatever paints one from the roles draws again from here.

import { useEffect, useState } from "react";

/** The two elements the editor writes a panel's theme on. */
export interface ThemedDocument {
    readonly documentElement: Node;
    readonly body: Node;
}

type ThemeObserver = new (callback: () => void) => {
    observe(target: Node, options?: MutationObserverInit): void;
    disconnect(): void;
};

/**
 * Calls `listener` after the editor changed the panel's colours, and returns what stops it.
 *
 * The editor writes the --vscode-* values on the root element's style and names the theme on the
 * body, all in one go, so one change of theme is one call. The root's style alone also changes when
 * a colour customization does, with the theme left as it is.
 */
export function onThemeChange(
    listener: () => void,
    themed: ThemedDocument = document,
    Observer: ThemeObserver = MutationObserver,
): () => void {
    const observer = new Observer(() => listener());

    observer.observe(themed.documentElement, {
        attributes: true,
        attributeFilter: ["style"],
    });
    observer.observe(themed.body, {
        attributes: true,
        attributeFilter: ["class", "data-vscode-theme-id"],
    });

    return () => observer.disconnect();
}

/** A number that changes with the panel's colours: a dependency for an effect that paints a canvas. */
export function useThemeEpoch(): number {
    const [epoch, setEpoch] = useState(0);

    useEffect(() => onThemeChange(() => setEpoch((n) => n + 1)), []);

    return epoch;
}

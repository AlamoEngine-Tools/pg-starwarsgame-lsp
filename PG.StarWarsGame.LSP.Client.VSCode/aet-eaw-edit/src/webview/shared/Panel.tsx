// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A titled box of content - a list, a code block, a card - as opposed to a .dock-tile, which is an
// ACTION. Its heading is the dock section heading, with the same ONE .title-end for a count and
// whatever sits at its end. Its look is .panel in dockChromeCss.

import { createContext, ReactNode, useContext } from "react";

import { PartBoundary } from "./PartBoundary";

/**
 * Controls given to a panel from around it (#347): the arrange mode puts a grip before a tile's name,
 * its size and hide controls after its count, and a resize corner over its body. Given rather than
 * passed, so every tile takes them however its panel is drawn; a panel inside it takes none.
 */
export interface PanelChromeParts {
    start?: ReactNode;
    end?: ReactNode;
    overlay?: ReactNode;
}

export const PanelChrome = createContext<PanelChromeParts | null>(null);

export function Panel({
    title,
    count,
    end,
    flush,
    foot,
    className,
    style,
    busy,
    children,
}: {
    title: string;
    /** Shown beside the title where the number tells the reader something. */
    count?: number | string;
    /** A switch or a button, packed against the far edge after the count. */
    end?: ReactNode;
    /** The body has no padding: a list or a table runs to the panel's edges. */
    flush?: boolean;
    /** A quiet line under the body - what is not shown, or where it comes from. */
    foot?: ReactNode;
    className?: string;
    /** For a panel a grid places. */
    style?: React.CSSProperties;
    /** Its content is still being asked for. */
    busy?: boolean;
    children: ReactNode;
}): React.JSX.Element {
    const chrome = useContext(PanelChrome);
    return (
        <section
            className={className === undefined ? "panel" : `panel ${className}`}
            style={chrome?.overlay ? { ...style, position: "relative" } : style}
            aria-label={title}
            aria-busy={busy === true ? true : undefined}
        >
            <div className="dock-section-title">
                {chrome?.start}
                <span className="dock-section-name">{title}</span>
                {(count !== undefined ||
                    end !== undefined ||
                    chrome?.end !== undefined) && (
                    <span className="title-end">
                        {count !== undefined && (
                            <span className="section-count">{count}</span>
                        )}
                        {end}
                        {chrome?.end}
                    </span>
                )}
            </div>
            <PanelChrome.Provider value={null}>
                <div className={flush ? "panel-body flush" : "panel-body"}>
                    {/* A tile that fails says so in its body; the page and the other tiles stay. */}
                    <PartBoundary part={title}>{children}</PartBoundary>
                </div>
            </PanelChrome.Provider>
            {foot !== undefined && <div className="panel-foot">{foot}</div>}
            {chrome?.overlay}
        </section>
    );
}

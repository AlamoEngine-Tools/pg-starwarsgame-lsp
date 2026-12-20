// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A part of a page that fails says so in its own place, and the page around it stays.
//
// Before, one throw anywhere took the whole page down: a tile that could not be drawn left a blank
// tab, and with it the tree, the tabs and the dock that lead away from the tile or to its cause. The
// same parts are drawn into many pages - a tile, a dock section, a story node, a list of problems -
// so the boundary sits in those shared frames, around what they hold, and around each page as the
// last of them. What failed and why goes to the extension's log as well.

import * as l10n from "@vscode/l10n";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { createGlobalStyle } from "styled-components";

import type { PartFailed } from "../../protocol/panels/common";
import { Button } from "./Button";
import { SeverityMark } from "./Icon";
import { tokensRootCss } from "./tokens";

/**
 * Its own sheet rather than a page's: the boundary stands in pages that load the shared chrome and
 * pages that do not, and around a page's root, outside the shell that carries the tokens - the trap
 * the portalled menus document.
 */
const PartFailedStyles = createGlobalStyle`
    ${tokensRootCss}
    .part-failed {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-6) var(--space-8);
        margin: var(--space-4);
        padding: var(--space-8);
        border: var(--space-1) solid var(--colour-critical);
        border-radius: var(--radius-3);
        color: var(--colour-editor-ink);
        font-size: var(--font-size-12);
    }
    .part-failed .sev-error { color: var(--colour-critical); }
    .part-failed .part-failed-title { font-weight: 600; }
    .part-failed .part-failed-error {
        flex: 1 1 100%;
        font-family: var(--font-family-code);
        color: var(--colour-muted);
        overflow-wrap: anywhere;
    }
`;

/**
 * What the extension's log is told about a part that failed: what it is, the error's message and
 * every stack there is. A thrown value that is not an error is read as one.
 */
export function partFailure(
    part: string,
    error: unknown,
    ...stacks: (string | null | undefined)[]
): PartFailed {
    const thrown = error instanceof Error ? error : new Error(String(error));
    return {
        type: "partFailed",
        part,
        message: thrown.message,
        stack: [thrown.stack, ...stacks].filter(Boolean).join("\n"),
    };
}

/** Sends a failure to the host, which writes it to the extension's log. */
export function reportPartFailure(failure: PartFailed): void {
    // Loaded here rather than at the top: the page's transport exists only in a webview, and a part
    // is drawn in the unit tests too.
    void import("./vscodeApi").then(({ transport }) => transport.post(failure));
}

export interface PartBoundaryProps {
    /** What the part is, for the log: a tile's or a section's title, `page` for a whole page. */
    part: string;
    children: ReactNode;
}

interface PartBoundaryState {
    error: Error | null;
}

export class PartBoundary extends Component<
    PartBoundaryProps,
    PartBoundaryState
> {
    state: PartBoundaryState = { error: null };

    static getDerivedStateFromError(error: unknown): PartBoundaryState {
        return {
            error: error instanceof Error ? error : new Error(String(error)),
        };
    }

    componentDidCatch(error: Error, info: ErrorInfo): void {
        reportPartFailure(
            partFailure(this.props.part, error, info.componentStack),
        );
    }

    render(): ReactNode {
        const { error } = this.state;
        if (error === null) {
            return this.props.children;
        }
        return (
            <div className="part-failed" role="alert">
                <PartFailedStyles />
                <SeverityMark severity="error" className="sev-error" />
                <span className="part-failed-title">
                    {l10n.t("This part failed")}
                </span>
                <span className="part-failed-error">{error.message}</span>
                <Button compact onClick={() => this.setState({ error: null })}>
                    {l10n.t("Reload")}
                </Button>
            </div>
        );
    }
}

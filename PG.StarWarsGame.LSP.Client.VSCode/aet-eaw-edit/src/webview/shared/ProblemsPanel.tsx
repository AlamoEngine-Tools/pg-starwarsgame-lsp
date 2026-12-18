// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The dismissable bar across the foot of an editor that validation results and the simulation
// trace appear in: draggable from its top edge, a title with its count, the panel's own tools, a
// close button, and the height it was dragged to remembered. A list of problems fills it through
// `ProblemsBand`, which brings the rows and the tools the Problems view has.

import * as l10n from "@vscode/l10n";
import { useEdgeResize } from "./useEdgeResize";
import { readPanelSize, writePanelSize } from "../../shared/panelLayout";

export function ProblemsPanel(props: {
    /** The editor's own class for this bar; each skins it in its own stylesheet. */
    className: string;
    /** Distinguishes this panel's remembered height from the other's. */
    memoKey: string;
    defaultHeight: number;
    /** The heading. */
    title: string;
    /** How many the panel holds, drawn as a badge beside the heading. */
    count?: number;
    onClose: () => void;
    /** The panel's tools, at the bar's end before its actions: a list of problems' filter field. */
    tools?: React.ReactNode;
    /** The panel's own actions, in its bar before the close button - the trace's copy, for one. */
    actions?: React.ReactNode;
    children: React.ReactNode;
}): React.JSX.Element {
    // Closing and reopening the bar is not a request to forget how tall it was, and neither is
    // closing the tab: the size now outlives the window, keyed so the two panels never shove each
    // other around.
    // Up to most of the window, not a fixed 420: a long trace or problem list is read here.
    const maxHeight = Math.max(
        420,
        Math.round(
            (typeof window === "undefined" ? 0 : window.innerHeight) * 0.7,
        ),
    );
    const { size: height, handleProps } = useEdgeResize(
        readPanelSize(props.memoKey, props.defaultHeight),
        60,
        maxHeight,
        "n",
        (value) => {
            writePanelSize(props.memoKey, value);
        },
    );

    // The frame is a flex column and only the ROW LIST scrolls. With the frame itself scrolling,
    // the resize handle (absolute, at the top) scrolled away with the content: measured on the
    // simulation trace, the handle sat 6000 px above the viewport once the newest rows were in
    // view, and the panel could not be dragged taller at all.
    return (
        <div className={props.className + " panel-frame"} style={{ height }}>
            <div
                className="resize-handle-n"
                title={l10n.t("Drag to resize")}
                {...handleProps}
            />
            <div className="panel-bar">
                <span className="panel-title">{props.title}</span>
                {props.count !== undefined && (
                    <span className="panel-count">{props.count}</span>
                )}
                {props.tools !== undefined && (
                    <span className="panel-tools">{props.tools}</span>
                )}
                {props.actions}

                <button
                    className="panel-close"
                    onClick={props.onClose}
                    title={l10n.t("Close")}
                >
                    <span className="codicon codicon-close" />
                </button>
            </div>
            {props.children}
        </div>
    );
}

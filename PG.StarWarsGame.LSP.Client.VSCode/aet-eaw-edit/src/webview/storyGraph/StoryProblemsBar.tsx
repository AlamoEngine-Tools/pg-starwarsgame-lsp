// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The story graph's validation problems, as the Problems view lists them.

import * as l10n from "@vscode/l10n";
import { ProblemsBand, type ViewFilterItem } from "../shared/ProblemsBand";
import {
    fileOf,
    lineAndColumn,
    type ListedProblem,
    SERVER_SOURCE,
} from "../shared/problemList";
import { problemLook } from "../shared/problemLook";
import { useEditorSession } from "./editor/sessionContext";
import { type EditorHandle } from "./editor/handle";
import { StoryDiagnosticDto } from "../../protocol";
import { IconButton } from "../shared/Button";

/**
 * The campaign's validation problems, as the Problems view lists them: under their file, each at
 * its line. A row on a graph node shows the node; Open in XML opens the line either way. The view
 * filter - only the problems of what the graph shows - is an entry of the level filter, where the
 * Problems view keeps Show Active File Only.
 */
export function StoryProblemsBar(props: {
    /** The problems the view filter lets through. */
    problems: StoryDiagnosticDto[];
    /** Every problem of the story, held back or not. */
    total: number;
    viewFilter: ViewFilterItem;
    onJump: (nodeId: string) => void;
    onClose: () => void;
    /** Why the last validation could not check the story, and how to run it again. */
    failure: { reason: string; onRetry: () => void } | null;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const listed: ListedProblem[] = props.problems.map((problem, i) => ({
        key: `${problem.uri}#${problem.line}:${problem.column}:${i}`,
        level: problemLook(problem.severity).tone,
        message: problem.message,
        source: SERVER_SOURCE,
        code: problem.code ?? null,
        place: lineAndColumn(problem.line, problem.column),
        file: fileOf(problem.uri),
        open: problem.nodeId ? () => props.onJump(problem.nodeId!) : null,
    }));
    const behind = new Map(
        listed.map((row, i) => [row.key, props.problems[i]]),
    );
    const openXml = (row: ListedProblem): void => {
        const problem = behind.get(row.key);
        if (problem) {
            session.bus.emit("xmlRequested", problem.uri, problem.line);
        }
    };

    return (
        <ProblemsBand
            className="problems"
            memoKey="storyGraph.problems"
            defaultHeight={150}
            problems={listed}
            total={props.total}
            viewFilter={props.viewFilter}
            onClose={props.onClose}
            failure={props.failure}
            actions={(row) => (
                <IconButton
                    icon="definition"
                    title={l10n.t("Open in XML")}
                    onClick={() => openXml(row)}
                />
            )}
            menu={(row) => [
                { label: l10n.t("Open in XML"), run: () => openXml(row) },
            ]}
        />
    );
}

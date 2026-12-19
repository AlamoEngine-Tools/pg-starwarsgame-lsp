// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Validation results, as a dismissable bar across the foot of the table, drawn as the Problems view
// draws them. The dock is the wrong home for these - it is narrow, so every message was truncated,
// and a list that appears and disappears there shifts the controls above it.

import { ProblemsBand } from "../shared/ProblemsBand";
import {
    fileOf,
    type ListedProblem,
    SERVER_SOURCE,
} from "../shared/problemList";
import { problemLook } from "../shared/problemLook";
import { LocProblem } from "./useLocPanel";

export function LocProblemsBar(props: {
    problems: LocProblem[];
    /**
     * The entry a problem names - a key or a row number, depending on the editor - or null for a
     * problem of the whole file, which has no place in it beyond its language.
     */
    labelOf: (problem: LocProblem) => string | null;
    /** Null when the problem names nothing that can be shown, such as a whole-batch failure. */
    jumpTo: (problem: LocProblem) => (() => void) | null;
    onClose: () => void;
    /** Why the last check could not run, and how to run it again; see ProblemsBand. */
    failure?: { reason: string; onRetry: () => void } | null;
}): React.JSX.Element {
    const listed: ListedProblem[] = props.problems.map((problem, i) => ({
        key: String(i),
        level: problemLook(problem.severity).tone,
        message: problem.message,
        // A finding of the table has no diagnostic behind it, and so no source to name.
        source: problem.code ? SERVER_SOURCE : null,
        code: problem.code ?? null,
        // The entry and the language, where a line and column would stand in a text file.
        place:
            [props.labelOf(problem), problem.language]
                .filter((part) => part)
                .join(", ") || null,
        file: problem.uri ? fileOf(problem.uri) : null,
        open: props.jumpTo(problem),
    }));

    return (
        <ProblemsBand
            className="loc-problems"
            memoKey="localisation.problems"
            defaultHeight={120}
            problems={listed}
            onClose={props.onClose}
            failure={props.failure}
        />
    );
}

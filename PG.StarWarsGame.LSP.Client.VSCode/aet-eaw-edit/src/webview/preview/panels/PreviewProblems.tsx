// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The Problems band under the stage, drawn as the Problems view draws its list: a finding of the
// files is the server's, with its id; a finding of the viewport is the preview's own, found while
// it draws, with no id. The place is the hardpoint a finding names.

import type { Dispatch, SetStateAction } from "react";
import * as l10n from "@vscode/l10n";
import { type PreviewProblem } from "../../../protocol/modelPreview";
import { ProblemsBand } from "../../shared/ProblemsBand";
import { type ListedProblem, SERVER_SOURCE } from "../../shared/problemList";
import { problemLook } from "../../shared/problemLook";

export interface PreviewProblemsProps {
    notices: PreviewProblem[];
    setProblemsOpen: Dispatch<SetStateAction<boolean>>;
}

export function PreviewProblems({
    notices,
    setProblemsOpen,
}: PreviewProblemsProps): React.JSX.Element {
    const listed: ListedProblem[] = notices.map((problem, i) => ({
        key: String(i),
        level: problemLook(problem.severity).tone,
        message: problem.message,
        source: problem.diagnosticId ? SERVER_SOURCE : l10n.t("render-time"),
        code: problem.diagnosticId ?? null,
        place: problem.hardpointId ?? null,
        file: null,
        open: null,
    }));

    return (
        <ProblemsBand
            className="preview-problems problems-band"
            memoKey="modelPreview.problems"
            defaultHeight={140}
            problems={listed}
            onClose={() => setProblemsOpen(false)}
        />
    );
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What the two text editors put above their table: the shared page toolbar, with what a
// localisation page stages and does to its file.
//
// The bar carries what the page does to its file: Save and Discard, the file's own actions after
// them, and the verdict last. Why a file cannot be changed is said by every control it holds back,
// and once in full on the line under the table.
//
// Shared because the two editors had both byte-for-byte identical, and because they read out state
// (how many edits are staged, how the last validation went) that must be phrased the same way in
// both or the same situation looks like two different ones.

import * as l10n from "@vscode/l10n";
import { ReactNode } from "react";

import { LocProblem, ValidationState } from "./useLocPanel";
import { useReadOnly } from "./readOnly";
import { validateTitle } from "./validateState";
import { PageToolbar } from "../shared/PageToolbar";
import { SeverityTag } from "../shared/SeverityTag";

export function LocPageToolbar(props: {
    /** The staged queue; its length is the count beside Save and disables the button when empty. */
    queue: readonly unknown[];
    problems: readonly LocProblem[];
    validation: ValidationState;
    onSave: () => void;
    onDiscard: () => void;
    onValidate: () => void;
    /** What the page does to its file as a whole, after Save: the file's actions. */
    actions: ReactNode;
}): React.JSX.Element {
    const readOnly = useReadOnly();
    return (
        <PageToolbar
            discard={{
                title: l10n.t("Discard - drop all staged changes"),
                disabled: props.queue.length === 0,
                disabledReason: l10n.t("Discard - nothing is staged"),
                onDiscard: props.onDiscard,
            }}
            save={{
                title: l10n.t("Save - write all staged changes to the file"),
                pending: props.queue.length,
                disabled: props.queue.length === 0 || readOnly !== null,
                disabledReason:
                    readOnly !== null
                        ? l10n.t("Save - {0}", readOnly)
                        : l10n.t("Save - nothing is staged"),
                onSave: props.onSave,
            }}
            actions={props.actions}
            verdict={
                <SeverityTag
                    severity={props.validation}
                    count={props.problems.length}
                    title={validateTitle(
                        props.validation,
                        props.problems.length,
                        props.queue.length,
                    )}
                    onClick={props.onValidate}
                />
            }
        />
    );
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The page of a panel that shows one subject at a time - the texture viewer and the sound player: its
// shell, its asking for the subject, and its toolbar's Reveal, Copy name and verdict. The two pages
// had each written all of it; a page adds its stage and its dock.

import * as l10n from "@vscode/l10n";
import { useEffect } from "react";

import { actionReasonLabel } from "../modBrowserModel";
import { IconButton } from "./Button";
import {
    dockBodyCss,
    dockChromeCss,
    dockHeaderCss,
    dockOverviewCss,
    rightDockCss,
} from "./dockChrome";
import { SeverityTag } from "./SeverityTag";
import { transport, useHostMessages } from "./vscodeApi";

/** The page's shell: the dock's chrome, a column that fills the tab, and the body under the toolbar. */
export const subjectPageCss = `
    ${dockChromeCss}
    ${rightDockCss}
    ${dockHeaderCss}
    ${dockBodyCss}
    ${dockOverviewCss}

    height: 100%;
    display: flex;
    flex-direction: column;
    min-height: 0;
    font-family: var(--font-family-ui);
    font-size: var(--font-size-12);

    .body {
        flex: 1;
        display: flex;
        min-height: 0;
    }
`;

/** Takes each subject the host sends, and says once that the page listens: what came before is held. */
export function useSubject<S extends { type: string }>(
    onSubject: (subject: S) => void,
): void {
    useHostMessages<{ type: string }>((message) => {
        if (message.type === "subject") {
            onSubject(message as S);
        }
    });
    useEffect(() => {
        transport.post({ type: "ready" });
    }, []);
}

/** Reveal in File Explorer and Copy name, for the subject shown. */
export function SubjectActions(props: {
    /** The subject shown, or null while it is read. */
    subject: { revealReason: string | null } | null;
}): React.JSX.Element {
    const reason = props.subject?.revealReason ?? "notFound";
    return (
        <>
            <IconButton
                icon="reveal"
                title={l10n.t("Reveal in File Explorer")}
                disabled={
                    props.subject === null || !!props.subject.revealReason
                }
                disabledReason={l10n.t(
                    "Reveal in File Explorer - {0}",
                    actionReasonLabel(reason),
                )}
                onClick={() => transport.post({ type: "reveal" })}
            />
            <IconButton
                icon="copy"
                title={l10n.t("Copy name")}
                disabled={props.subject === null}
                disabledReason={l10n.t("Loading...")}
                onClick={() => transport.post({ type: "copyName" })}
            />
        </>
    );
}

/** The verdict: whether the subject could be read, and why not. */
export function SubjectVerdict(props: {
    failed: boolean;
    reason: string | null | undefined;
}): React.JSX.Element {
    return (
        <SeverityTag
            severity={props.failed ? "error" : "ok"}
            count={props.failed ? 1 : 0}
            title={props.reason ?? ""}
            disabled
            disabledReason={
                props.failed ? (props.reason ?? "") : l10n.t("No problems")
            }
            onClick={() => undefined}
        />
    );
}

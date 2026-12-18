// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What the project-migration proposal says and what each answer means.
//
// Kept apart from the vscode wiring so it can be tested: the diff editor and the modal cannot be
// driven from the unit harness, but the text a user reads and the decision taken from their answer
// are exactly the parts worth pinning.

import * as l10n from "@vscode/l10n";
import { type MessageText, sentence } from "./shared/messageText";

/** The server's proposal - the migrated project file, and why it changed. */
export interface PgprojMigrationProposal {
    path: string;
    fileName: string;
    proposedText: string;
    notices: string[];
}

/** The two answers, as they appear on the buttons. Read per call, so they follow the catalogue. */
export function acceptLabel(): string {
    return l10n.t("Update project file");
}

export function declineLabel(): string {
    return l10n.t("Discard and stop");
}

/** Title of the diff tab: which file, and which direction the change runs. */
export function diffTitle(fileName: string): string {
    return l10n.t("{0} - on disk <-> updated format", fileName);
}

/**
 * The question put beside the diff.
 *
 * It names the cost, because it is one the diff cannot show: System.Text.Json drops comments while
 * parsing, so any comment in the project file is gone once it is rewritten. And it carries each
 * migration's own notice, which is the one channel a step has for saying it needs something done
 * by hand.
 */
export function proposalMessage(
    proposal: PgprojMigrationProposal,
): MessageText {
    return sentence(
        proposal.notices.length > 0
            ? l10n.t(
                  "'{0}' uses an older project format. {1} Review the changes and update the file? Comments in it are not preserved, and a backup is written next to it first. Declining stops the language server.",
                  proposal.fileName,
                  proposal.notices.join(" "),
              )
            : l10n.t(
                  "'{0}' uses an older project format. Review the changes and update the file? Comments in it are not preserved, and a backup is written next to it first. Declining stops the language server.",
                  proposal.fileName,
              ),
    );
}

/** What the client does next, given what the user picked (or dismissed). */
export type ProposalOutcome = "accept" | "decline";

/**
 * Anything that is not an explicit yes is a decline.
 *
 * Dismissing the dialog is not "ask me later": the file stays as it is and the server stops, which
 * is the same place the explicit decline leads. Treating dismissal as consent would rewrite a
 * project file because somebody pressed Escape.
 */
export function outcomeOf(answer: string | undefined): ProposalOutcome {
    return answer === acceptLabel() ? "accept" : "decline";
}

/**
 * The answer to the server, and on a decline the stop of the project's server.
 *
 * The stop is the project's own: a decline used to stop the client directly, with no catch and no
 * kill, and left the project's watchers and channels behind. The reader is told once the stop is
 * over, whether or not it went cleanly. The answer goes back at once; the server is waiting for it.
 */
export function settleProposal(
    outcome: ProposalOutcome,
    stop: () => Promise<void>,
    warn: () => void,
): { accepted: boolean } {
    if (outcome === "accept") {
        return { accepted: true };
    }
    void stop().then(warn, warn);
    return { accepted: false };
}

/** What the user is told once the server has stopped, so the state is not a mystery. */
export function declinedMessage(fileName: string): MessageText {
    return sentence(
        l10n.t(
            "'{0}' was left unchanged, so aet-eaw-edit has stopped. Update the project file, or reload the window to be asked again.",
            fileName,
        ),
    );
}

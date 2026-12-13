// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// How a gesture's command reaches the server: staged in Edit mode, posted otherwise.

import { STAGED_KINDS } from "../../staging";
import { readOnlyMessage } from "../dependencyEdit";
import { type Session } from "./handle";
import { type MessageText } from "../../../shared/messageText";

/**
 * Routes a mutation. In Edit mode a staged kind is applied optimistically to the local graph and
 * queued (flushed to the server only on Save - see `stageCommand`); everything else is asked of the
 * page, which sends it to the host (the owner of confirmation dialogs and error toasts).
 * View/Simulate never mutate.
 */
export function sendCommand(
    session: Session,
    payload: Record<string, unknown>,
    confirm?: MessageText,
): void {
    // A thread that comes in through a referenced project is read-only here. The controls for one
    // are disabled, so this only catches the gestures that have no control to disable - a wire
    // dragged onto a node, a type dropped on one - and it catches them before anything is staged.
    const owner = session.threadReadOnlyOwner(
        payload.threadUri as string | null | undefined,
    );
    if (owner) {
        session.bus.emit("status", readOnlyMessage(owner));
        return;
    }
    if (session.mode === "edit" && STAGED_KINDS.has(payload.kind as string)) {
        if (confirm) {
            // Destructive gesture: the host owns the modal and the persisted "don't ask again"
            // preference, and replies with `confirmStageResult` telling us whether to stage.
            session.bus.emit("stageConfirmRequested", payload, confirm);
        } else {
            session.stage(payload);
        }
        return;
    }
    session.bus.emit("commandRequested", payload, confirm);
}

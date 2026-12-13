// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Why a gesture on the canvas changed nothing, in one line on the canvas's lower edge. The graph stays
// in sight: the note goes with the next action, or by itself.

import { type JSX, useEffect } from "react";
import { type MessageText } from "../../shared/messageText";

/** A note of its own per refusal, so the same refusal twice starts its time again. */
export interface CanvasNoteText {
    text: MessageText;
}

/** How long a note stands when nothing is pressed. */
export const NOTE_MS = 6_000;

const ACTIONS = ["pointerdown", "keydown", "dragstart"] as const;
/** The canvas keeps its presses to itself, so they are heard on the way down. */
const CAPTURE = { capture: true };

/** Calls `done` once, at the next action on the page or after NOTE_MS. The result lets it go. */
export function untilNextAction(
    done: () => void,
    page: EventTarget = window,
): () => void {
    const stop = (): void => {
        clearTimeout(timer);
        for (const action of ACTIONS) {
            page.removeEventListener(action, end, CAPTURE);
        }
    };
    const end = (): void => {
        stop();
        done();
    };
    const timer = setTimeout(end, NOTE_MS);
    for (const action of ACTIONS) {
        page.addEventListener(action, end, CAPTURE);
    }
    return stop;
}

export const CanvasNote = ({
    note,
    onDone,
}: {
    note: CanvasNoteText;
    onDone: () => void;
}): JSX.Element => {
    useEffect(() => untilNextAction(onDone), [note, onDone]);
    return (
        <p
            className="canvas-note"
            role="status"
            data-testid="canvas-note"
            title={note.text}
        >
            {note.text}
        </p>
    );
};

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What the story editor asks of the page that hosts it.
//
// The editor's pipes and node views live outside React, beside rete, so they cannot reach the page's
// state. They used to reach it through module-level callbacks the page reassigned, where a callback
// nobody assigned was a silent no-op. The bus takes every handler at once, so a missing one fails
// the type check.

import { type PathDirection } from "../pathDirection";

/** One handler per request the editor makes of its page. All of them are required. */
export interface StoryEditorHandlers {
    /** A node's path menu asks for the graph narrowed to what leads to or from that node. */
    reachableFromRequested(nodeId: string, direction: PathDirection): void;
    /** A battle's stand-in on the galactic graph was pressed. */
    openBattleRequested(
        battleKey: string,
        label: string,
        simulate: boolean,
    ): void;
    /** A galactic event's stand-in on a battle graph was pressed. */
    revealGalacticRequested(galacticNodeId: string): void;
    /** A gesture changed the graph without a server command: the page reads the graph again. */
    graphDesynced(): void;
    /** A node was picked on the canvas while simulating. */
    simNodePicked(nodeId: string): void;
    /** A line for the page's status slot. */
    status(message: string): void;
    /** The set of staged commands changed. */
    pendingChanged(): void;
    /** A staged structural command needs a preview graph from the server. */
    previewRequested(): void;
}

export type StoryEditorRequest = keyof StoryEditorHandlers;

export class StoryEditorBus {
    private handlers: StoryEditorHandlers | null;

    constructor(handlers: StoryEditorHandlers) {
        this.handlers = handlers;
    }

    /** Replaces every handler, for a page whose handlers close over state that has moved on. */
    bind(handlers: StoryEditorHandlers): void {
        this.handlers = handlers;
    }

    /** The page is gone: every later request is dropped until handlers are bound again. */
    detach(): void {
        this.handlers = null;
    }

    emit<K extends StoryEditorRequest>(
        request: K,
        ...args: Parameters<StoryEditorHandlers[K]>
    ): void {
        const handlers = this.handlers;
        if (!handlers) {
            return;
        }
        const handler = handlers[request] as (
            ...args: Parameters<StoryEditorHandlers[K]>
        ) => void;
        handler.apply(handlers, args);
    }
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What the story editor asks of the page that hosts it.
//
// The editor's pipes and node views live outside React, beside rete, so they cannot reach the page's
// state. They used to reach it through module-level callbacks the page reassigned, where a callback
// nobody assigned was a silent no-op. The bus takes every handler at once, so a missing one fails
// the type check.
//
// What the editor wants of the HOST goes through here as well (#385): a command, a kept layout, a
// file to open, a reference to follow, the candidates for a parameter. The page holds the channel to
// the host; the editor holds none, so it runs wherever a page mounts it.

import {
    type StoryLayoutEdgeDto,
    type StoryLayoutEntryDto,
    type StoryParamOptionDto,
} from "../../../protocol";
import { type PathDirection } from "../pathDirection";
import { type MessageText } from "../../../shared/messageText";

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
    /** Why a gesture changed nothing, for the note on the canvas. */
    status(message: MessageText): void;
    /** The set of staged commands changed. */
    pendingChanged(): void;
    /** A staged structural command needs a preview graph from the server. */
    previewRequested(): void;
    /** A command for the server that is not staged; `confirm` has the host ask first. */
    commandRequested(
        payload: Record<string, unknown>,
        confirm?: MessageText,
    ): void;
    /** A destructive staged gesture: the host asks, and answers whether it is staged. */
    stageConfirmRequested(
        payload: Record<string, unknown>,
        confirm: MessageText,
    ): void;
    /** Nodes were moved: the host keeps where they are. */
    layoutChanged(entries: StoryLayoutEntryDto[]): void;
    /** An edge's corners changed: the host keeps them. */
    waypointsChanged(edges: StoryLayoutEdgeDto[]): void;
    /** A wire from a reward's dot was let go on empty canvas, at a client point. */
    rewardWireReleased(
        sourceId: string,
        clientX: number,
        clientY: number,
    ): void;
    /** An event's plot file is asked for, at a line. */
    xmlRequested(threadUri: string, line: number): void;
    /** A reference-typed parameter value is asked for where it is defined. */
    referenceRequested(value: string, referenceType: string | undefined): void;
    /** The candidates for one parameter slot, as far as `query` narrows them. */
    paramOptions(
        side: "event" | "reward",
        typeName: string,
        position: number,
        query: string,
    ): Promise<StoryParamOptionDto[]>;
}

/** What the editor tells its page. A question it asks has a method of its own on the bus. */
export type StoryEditorRequest = Exclude<
    keyof StoryEditorHandlers,
    "paramOptions"
>;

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

    /** The candidates for one parameter slot; none once the page is gone. */
    paramOptions(
        ...args: Parameters<StoryEditorHandlers["paramOptions"]>
    ): Promise<StoryParamOptionDto[]> {
        return this.handlers?.paramOptions(...args) ?? Promise.resolve([]);
    }
}

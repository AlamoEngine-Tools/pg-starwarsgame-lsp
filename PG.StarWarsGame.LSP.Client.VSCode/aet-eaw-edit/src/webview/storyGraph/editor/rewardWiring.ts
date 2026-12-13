// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A wire drawn from a reward's dot. While it runs, the events and battles the reward can reach are
// lit and the rest is dimmed; released on one of them, the reward's parameter names it. Released on
// a target that cannot take it, nothing changes and the canvas's note says why. Released on empty
// canvas, the page opens the list of what the reward can reach or create.
//
// The wire itself never becomes a connection: the edge comes with the graph the server builds from
// the written parameter, as every reward edge does.

import * as l10n from "@vscode/l10n";
import { type StoryGraphNodeDto } from "../../../protocol";
import { readOnlyMessage } from "../dependencyEdit";
import { nameTaken } from "../eventNames";
import {
    type NewTarget,
    type ReachRefusal,
    type ReachSchemas,
    type ReachSummary,
    reachOf,
    rewardNewTargets,
    rewardReachSummary,
} from "../rewardReach";
import { sendCommand } from "./commands";
import { type EditorCore } from "./core";
import { type EditorHandle } from "./handle";
import { eventLabels } from "./labels";
import { type MessageText, sentence } from "../../../shared/messageText";

/** The output a reward's edges leave from. */
export const REWARD_OUTPUT = "reward";

/** What the note says when a reward's edge is pulled at on the canvas. */
export const rewardEdgeFixedText = (): MessageText =>
    sentence(l10n.t("A reward edge changes through the reward's parameter."));

/** Why a target cannot take a reward, as the note and the list say it. */
export function refusalText(refusal: ReachRefusal): string {
    switch (refusal) {
        case "otherPlotFile":
            return l10n.t("In another plot file");
        case "noBranch":
            return l10n.t("Belongs to no branch");
        case "readsNoFlag":
            return l10n.t("Reads no flag");
        case "notABattle":
            return l10n.t("Not a battle");
        case "notAnEvent":
            return l10n.t("Not an event");
        case "notAListener":
            return l10n.t("Waits for no speech or movie of this reward");
        case "linkedByTheGame":
            return l10n.t("Linked by the game");
        case "self":
            return l10n.t("The reward's own event");
    }
}

/** What the list on empty canvas offers for one reward. */
export interface RewardOptions {
    source: StoryGraphNodeDto;
    summary: ReachSummary;
    created: NewTarget[];
}

export function installRewardWiring(
    core: EditorCore,
): Pick<EditorHandle, "rewardOptions" | "linkReward"> {
    const { bus, connection, container, graphModel, session } = core;

    const schemas: ReachSchemas = {
        reward: (type) => session.rewardTypeParams.get(type) ?? [],
        event: (type) => session.eventTypeParams.get(type) ?? [],
        eventTypes: () => session.eventTypeParams.keys(),
    };

    const dtoOf = (id: string): StoryGraphNodeDto | undefined =>
        graphModel.get(id)?.dto;

    // Where the pointer is while a wire runs: the drop names a socket only when it lands on one,
    // and a target's body is as good a place to let go as its input.
    const pointer = { x: 0, y: 0 };
    const track = (e: PointerEvent): void => {
        pointer.x = e.clientX;
        pointer.y = e.clientY;
    };

    // Whether the last press fell on a reward's own dot. The connection plugin also announces a
    // reward's output as picked when the INPUT its edge enters is pressed - that is how it takes an
    // existing edge off - and such a press must not start a wire of the reward at the edge's other
    // end. Capturing, so it is known before the plugin's own listener on the dot runs.
    let pressedRewardDot = false;
    container.addEventListener(
        "pointerdown",
        (e) => {
            pressedRewardDot =
                e.target instanceof Element &&
                e.target.closest(".reward-socket") !== null;
        },
        true,
    );

    const light = (reach: ReadonlySet<string> | null): void => {
        container.classList.toggle("reward-wiring", reach !== null);
        for (const element of container.querySelectorAll<HTMLElement>(
            "[data-node-id]",
        )) {
            const id = element.getAttribute("data-node-id") ?? "";
            element.classList.toggle("reach-in", reach?.has(id) ?? false);
        }
    };

    const linkReward = (
        sourceId: string,
        position: number,
        value: string,
    ): void => {
        const source = dtoOf(sourceId);
        if (!source?.threadUri) {
            return;
        }
        sendCommand(session, {
            kind: "setParams",
            threadUri: source.threadUri,
            eventName: source.label,
            paramKind: "reward",
            params: [{ position, value }],
        });
        // The edge a parameter makes comes from the server's graph, not from the optimistic patch.
        session.requestPreview();
    };

    const targetAt = (x: number, y: number): string | null => {
        for (const element of document.elementsFromPoint(x, y)) {
            const id = element
                .closest("[data-node-id]")
                ?.getAttribute("data-node-id");
            if (id && container.contains(element)) {
                return id;
            }
        }
        return null;
    };

    const release = (sourceId: string, targetId: string | null): void => {
        const source = dtoOf(sourceId);
        if (!source) {
            return;
        }
        if (targetId === null) {
            bus.emit("rewardWireReleased", sourceId, pointer.x, pointer.y);
            return;
        }
        // Let go where it started: a press on the dot, not a wire.
        const target = dtoOf(targetId);
        if (!target || targetId === sourceId) {
            return;
        }
        const reach = reachOf(source, target, schemas);
        if (reach.ok) {
            linkReward(sourceId, reach.position, reach.value);
        } else {
            bus.emit(
                "status",
                sentence(
                    l10n.t(
                        "Not linked to {0}: {1}",
                        target.label,
                        refusalText(reach.refusal),
                    ),
                ),
            );
        }
    };

    connection.addPipe((context) => {
        if (
            context.type === "connectionpick" &&
            context.data.socket.side === "output" &&
            context.data.socket.key === REWARD_OUTPUT
        ) {
            // Wiring writes the reward, so it is Edit mode's, on a plot file this project owns.
            if (session.mode !== "edit") {
                return undefined;
            }
            // Pressed at the edge's far end: the edge stays, and no wire starts.
            if (!pressedRewardDot) {
                bus.emit("status", rewardEdgeFixedText());
                return undefined;
            }
            const source = dtoOf(context.data.socket.nodeId);
            const owner = session.threadReadOnlyOwner(source?.threadUri);
            if (!source || owner) {
                if (owner) {
                    bus.emit("status", readOnlyMessage(owner));
                }
                return undefined;
            }
            const summary = rewardReachSummary(
                source,
                [...graphModel.values()].map((n) => n.dto),
                schemas,
            );
            light(
                new Set([
                    source.id,
                    ...summary.reachable.map((r) => r.node.id),
                ]),
            );
            window.addEventListener("pointermove", track, true);
            window.addEventListener("pointerup", track, true);
            return context;
        }
        if (
            context.type === "connectiondrop" &&
            context.data.initial.side === "output" &&
            context.data.initial.key === REWARD_OUTPUT
        ) {
            window.removeEventListener("pointermove", track, true);
            window.removeEventListener("pointerup", track, true);
            light(null);
            release(
                context.data.initial.nodeId,
                context.data.socket?.nodeId ?? targetAt(pointer.x, pointer.y),
            );
        }
        return context;
    });

    return {
        rewardOptions(sourceId: string): RewardOptions | null {
            const source = dtoOf(sourceId);
            if (!source) {
                return null;
            }
            return {
                source,
                summary: rewardReachSummary(
                    source,
                    [...graphModel.values()].map((n) => n.dto),
                    schemas,
                ),
                created: rewardNewTargets(
                    source,
                    schemas,
                    nameTaken(eventLabels(core)),
                ),
            };
        },
        linkReward,
    };
}

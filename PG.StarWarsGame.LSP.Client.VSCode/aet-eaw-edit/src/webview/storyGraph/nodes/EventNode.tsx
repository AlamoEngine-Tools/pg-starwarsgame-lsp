// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The node rete renders for a story node: an event, with its band, sockets and form, or a virtual
// node.

import * as l10n from "@vscode/l10n";
import { PartBoundary } from "../../shared/PartBoundary";
import { EventBody } from "../styles/eventBody";
import { branchGlowStyle } from "./nodeLook";
import { RefSocket } from "../edges/StoryConnection";
import { VirtualNodeView } from "./VirtualNode";
import { EventForm } from "./EventForm";
import { useEditorSession } from "../editor/sessionContext";
import { type EditorHandle } from "../editor/handle";
import { StoryNode, type Schemes } from "../editor/node";
import { rewardDot } from "../rewardDot";
import { noteBadge } from "../typeNotes";
import { RenderEmit } from "rete-react-plugin";

export function StoryNodeView(props: {
    data: StoryNode;
    emit: RenderEmit<Schemes>;
}): React.JSX.Element {
    return props.data.dto.kind === "Event" ? (
        <EventNodeView data={props.data} emit={props.emit} />
    ) : (
        <VirtualNodeView data={props.data} emit={props.emit} />
    );
}

function EventNodeView(props: {
    data: StoryNode;
    emit: RenderEmit<Schemes>;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const dto = props.data.dto;
    const input = props.data.inputs["in"];
    const output = props.data.outputs["out"];
    const rewardOutput = props.data.outputs["reward"];
    const dot = rewardDot(
        dto,
        session.rewardTypeParams.get(dto.rewardType ?? "") ?? [],
        props.data.rewardLinked,
    );
    // Edit mode is the first gate; owning the thread is the second. A thread drawn from a
    // referenced project stays visible - hiding it would hide half the graph - and reads like a
    // node in View mode, with the owner named on the mark beside its title.
    const readOnly = session.mode !== "edit" || Boolean(dto.readOnlyOwner);
    const badge = noteBadge(
        session.typeNotes.get(dto.eventType ?? "") ??
            session.typeNotes.get(dto.rewardType ?? ""),
    );
    const classes = [
        "lc-" + (dto.lifecycle ?? "Inactive"),
        dto.reachable ? "" : "unreachable",
        badge?.className ?? "",
    ]
        .filter((c) => c)
        .join(" ");
    return (
        <EventBody
            className={classes}
            selected={props.data.selected}
            $w={props.data.width}
            $h={props.data.height}
            style={branchGlowStyle(session, props.data.branchGlow, false)}
            data-testid="node"
            data-node-id={dto.id}
            data-branch={props.data.branchGlow ?? undefined}
            // The border says something is wrong with this type; the tooltip says what. A remark
            // gets one of these without changing how the node looks.
            title={badge?.title}
        >
            {/* A node whose card fails says so in its card; the graph and the other nodes stay. */}
            <PartBoundary part={`Story node ${dto.id}`}>
                <EventForm
                    dto={dto}
                    readOnly={readOnly}
                    rewardDot={
                        rewardOutput && dot !== "none" ? (
                            <RefSocket
                                name={
                                    dot === "hollow"
                                        ? "reward-socket hollow"
                                        : "reward-socket"
                                }
                                side="output"
                                socketKey="reward"
                                nodeId={props.data.id}
                                emit={props.emit}
                                payload={rewardOutput.socket}
                            />
                        ) : null
                    }
                />
            </PartBoundary>
            {props.data.simFireCount > 0 ? (
                <span
                    className="fire-badge"
                    title={l10n.t("Fired {0}x", props.data.simFireCount)}
                >
                    {props.data.simFireCount}
                </span>
            ) : null}
            {props.data.simGate ? (
                <>
                    {props.data.simGate.progress !== null ? (
                        <span
                            className="gate-meter"
                            title={props.data.simGate.label}
                        >
                            <span
                                style={{
                                    width: `${Math.round(Math.min(1, Math.max(0, props.data.simGate.progress)) * 100)}%`,
                                }}
                            />
                        </span>
                    ) : null}
                    <span className="gate-label">
                        {props.data.simGate.label}
                    </span>
                </>
            ) : null}
            {props.data.simBreakpoint ? (
                <span
                    className="bp-mark"
                    title={l10n.t(
                        "Breakpoint - the clock halts after this fires",
                    )}
                />
            ) : null}
            {input ? (
                <RefSocket
                    name="input-socket"
                    side="input"
                    socketKey="in"
                    nodeId={props.data.id}
                    emit={props.emit}
                    payload={input.socket}
                />
            ) : null}
            {output ? (
                <RefSocket
                    name="output-socket"
                    side="output"
                    socketKey="out"
                    nodeId={props.data.id}
                    emit={props.emit}
                    payload={output.socket}
                />
            ) : null}
        </EventBody>
    );
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The editable body of an event node: the band with its actions, the trigger, the reward's strip and
// the general section.

import * as l10n from "@vscode/l10n";
import { useEffect, useRef, useState } from "react";
import { Icon, SeverityMark } from "../../shared/Icon";
import { levelTip } from "../../shared/problemList";
import { problemLook } from "../../shared/problemLook";
import { bandBg, fadedBg, stepColor } from "./nodeLook";
import {
    BlurCommitInput,
    DetachButton,
    EventParamRows,
    SectionHead,
    TypeName,
} from "./EventParams";
import { useEditorSession } from "../editor/sessionContext";
import { sendCommand } from "../editor/commands";
import { type EditorHandle } from "../editor/handle";
import { PathFilterMenu } from "../PathFilterMenu";
import { readOnlyMessage } from "../dependencyEdit";
import { worstSeverity } from "../../loc/validateState";
import { Drag } from "rete-react-plugin";
import { StoryGraphNodeDto } from "../../../protocol";
import { STRIP_EDGE } from "../palette";
import { sentence } from "../../../shared/messageText";

/** An event's key in the session's `pendingAutoRename`. */
export const autoRenameKey = (
    threadUri: string | null | undefined,
    name: string,
): string => `${threadUri ?? ""}|${name}`;

/**
 * The reward's strip: the Reward section's head, washed in the reward's colour, with its glyph and
 * name, its folded parameters, and the button that takes it off. Pressing it folds the parameters
 * below, as a section head does. Empty, it is where a reward tile is dropped.
 */
function RewardStrip(props: {
    dto: StoryGraphNodeDto;
    readOnly: boolean;
    summary: string | null;
    /** The reward's own dot, on the strip's right edge, for a reward that can make an edge. */
    dot?: React.ReactNode;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const type = props.dto.rewardType ?? null;
    if (!type) {
        return (
            <div className="reward-strip empty">
                <span className="strip-drop">
                    <Icon name="reward" size={13} />
                    {props.readOnly
                        ? l10n.t("(none)")
                        : l10n.t("drop a reward type here")}
                </span>
            </div>
        );
    }
    const colour = stepColor("reward", type);
    const collapsed = session.isSectionCollapsed(props.dto.id, "reward");
    return (
        <div
            className="reward-strip"
            style={{
                background: fadedBg(colour),
                boxShadow: `inset ${STRIP_EDGE}px 0 0 ${colour}`,
            }}
        >
            <Drag.NoDrag>
                <span
                    className="strip-toggle"
                    title={
                        collapsed
                            ? l10n.t("Expand the {0} section", l10n.t("Reward"))
                            : l10n.t(
                                  "Collapse the {0} section",
                                  l10n.t("Reward"),
                              )
                    }
                    onClick={() =>
                        session.toggleSection(props.dto.id, "reward")
                    }
                >
                    <Icon
                        name={collapsed ? "collapsed" : "expanded"}
                        size={13}
                    />
                    <TypeName kind="reward" typeName={type} />
                    {collapsed && props.summary ? (
                        <span className="strip-summary">{props.summary}</span>
                    ) : null}
                </span>
            </Drag.NoDrag>
            {props.readOnly ? null : (
                <Drag.NoDrag>
                    <DetachButton
                        kind="reward"
                        typeName={type}
                        threadUri={props.dto.threadUri}
                        eventName={props.dto.label}
                    />
                </Drag.NoDrag>
            )}
            {props.dot}
        </div>
    );
}

/**
 * The editable body of an Event - the band with its actions, then the Trigger section, the reward's
 * strip and General. Node chrome (the EventBody wrapper, lifecycle border, the band's sockets) stays
 * with EventNodeView, which hands in the reward's dot for the strip to carry.
 */
export function EventForm(props: {
    dto: StoryGraphNodeDto;
    readOnly: boolean;
    rewardDot?: React.ReactNode;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const dto = props.dto;
    const readOnly = props.readOnly;
    // The node's findings, and the worst of their three levels: what its name is squiggled with
    // and its header's badge shows.
    const findings = session.nodeDiagnostics.get(dto.id) ?? [];
    const worst =
        findings.length > 0 ? problemLook(worstSeverity(findings)).tone : null;

    // Editing is SEEDED from the session's draft so a re-mount (graph refresh rebuilding this
    // node's view) restores the open rename box. The input itself is UNCONTROLLED and reads/writes
    // the durable `session.renameDrafts` - a controlled `value` can be silently reverted by a re-render,
    // and the typed text must survive a re-mount too. `inputRef` also drives explicit focus.
    const [editingTitle, setEditingTitle] = useState(() =>
        session.renameDrafts.has(dto.id),
    );
    const inputRef = useRef<HTMLInputElement>(null);

    const openRename = (): void => {
        session.renameDrafts.set(dto.id, dto.label);
        setEditingTitle(true);
    };
    const cancelRename = (): void => {
        session.renameDrafts.delete(dto.id);
        setEditingTitle(false);
    };
    const commitTitle = (): void => {
        // Read the live DOM value (the source of truth for the uncontrolled input), falling back
        // to the durable draft - never to a possibly-stale React state.
        const next = (
            inputRef.current?.value ??
            session.renameDrafts.get(dto.id) ??
            dto.label
        ).trim();
        session.renameDrafts.delete(dto.id);
        setEditingTitle(false);
        if (next && next !== dto.label) {
            // Renaming re-keys the node id (it's derived from the name), so carry its current spot
            // to the new name - otherwise the renamed node re-materialises beside a neighbour.
            session.editor?.carryPosition(dto.id, dto.threadUri, next);
            sendCommand(session, {
                kind: "renameEvent",
                eventName: dto.label,
                newName: next,
            });
        }
    };

    // Focus the input explicitly when the box opens: autoFocus is unreliable here because
    // rete-react-plugin's Drag.NoDrag intercepts pointerdown and re-dispatches a synthetic copy,
    // which does NOT carry the browser's default focus action - so a click never focused the field
    // and keystrokes went nowhere (the rename silently reset to the old name on commit).
    useEffect(() => {
        if (editingTitle && !readOnly) {
            const el = inputRef.current;
            if (el) {
                el.focus();
                el.select();
            }
        }
    }, [editingTitle, readOnly]);

    // A just-created event opens its rename box on first mount (see `session.pendingAutoRename`), so the
    // drop-then-name gesture is continuous. Runs once; the key is consumed so a later re-mount
    // doesn't reopen it.
    useEffect(() => {
        const key = autoRenameKey(dto.threadUri, dto.label);
        if (session.pendingAutoRename.has(key) && session.mode === "edit") {
            session.pendingAutoRename.delete(key);
            openRename();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- Once, as the node mounts: the create that put it here asked for the rename.
    }, []);

    const eventSchema = session.eventTypeParams.get(dto.eventType ?? "") ?? [];
    const rewardSchema =
        session.rewardTypeParams.get(dto.rewardType ?? "") ?? [];
    // A folded section says what its parameters hold; the band and the strip already name the type.
    const paramSummary = (
        params: { value: string }[] | null | undefined,
    ): string | null => {
        const values = (params ?? [])
            .map((p) => p.value)
            .filter((v) => v !== "");
        return values.length > 0 ? values.join(", ") : null;
    };
    const trigger = dto.eventType ?? null;

    return (
        <>
            <div
                className="band"
                style={{
                    background: trigger
                        ? bandBg(stepColor("trigger", trigger))
                        : "var(--colour-input)",
                }}
            >
                <div className="band-text">
                    <div className="band-type">
                        {trigger ? (
                            <TypeName kind="trigger" typeName={trigger} />
                        ) : (
                            <span className="type-empty">
                                {readOnly
                                    ? l10n.t("(none)")
                                    : l10n.t("drop a trigger type here")}
                            </span>
                        )}
                    </div>
                    <div className="band-name">
                        {editingTitle && !readOnly ? (
                            <>
                                <Drag.NoDrag>
                                    <input
                                        ref={inputRef}
                                        className="title-edit"
                                        type="text"
                                        defaultValue={
                                            session.renameDrafts.get(dto.id) ??
                                            dto.label
                                        }
                                        onChange={(e) =>
                                            session.renameDrafts.set(
                                                dto.id,
                                                e.target.value,
                                            )
                                        }
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                commitTitle();
                                            }
                                            if (e.key === "Escape") {
                                                cancelRename();
                                            }
                                        }}
                                    />
                                </Drag.NoDrag>
                                {/* Explicit commit/cancel - an unambiguous way to apply the rename besides
                            Enter. onMouseDown+preventDefault keeps the input focused so the click
                            doesn't blur-then-fight the button; there's no onBlur commit (a blur that
                            landed anywhere would otherwise fire an unintended rename). */}
                                <Drag.NoDrag>
                                    <button
                                        className="rename-ok"
                                        title={l10n.t("Apply rename (Enter)")}
                                        onMouseDown={(e) => {
                                            e.preventDefault();
                                            commitTitle();
                                        }}
                                    >
                                        <Icon name="check" />
                                    </button>
                                </Drag.NoDrag>
                                <Drag.NoDrag>
                                    <button
                                        title={l10n.t("Cancel (Esc)")}
                                        onMouseDown={(e) => {
                                            e.preventDefault();
                                            cancelRename();
                                        }}
                                    >
                                        <Icon name="close" />
                                    </button>
                                </Drag.NoDrag>
                            </>
                        ) : (
                            // NOT NoDrag-wrapped: the title is the node's drag handle (grab it to move the
                            // node). Renaming is the explicit rename button below, so a drag never lands in the
                            // rename box by accident. (A plain onClick here wouldn't fire anyway - rete's
                            // simpleNodesOrder reparents the node on pointerdown and the browser drops the
                            // click; that's why rename is a dedicated NoDrag button.)
                            <span
                                className={
                                    "title" +
                                    (worst ? ` squiggle-${worst}` : "")
                                }
                                title={l10n.t("{0} - drag to move", dto.label)}
                            >
                                {dto.label}
                            </span>
                        )}
                    </div>
                </div>
                {/* The controls below are disabled for a referenced project's thread, so the reader
                    needs to be told which project owns it - otherwise the node just looks inert. */}
                {dto.readOnlyOwner ? (
                    <span
                        className="ro-badge"
                        title={readOnlyMessage(dto.readOnlyOwner)}
                    >
                        <Icon name="readOnly" />
                        {dto.readOnlyOwner}
                    </span>
                ) : null}
                {readOnly || editingTitle ? null : (
                    <Drag.NoDrag>
                        <button
                            title={l10n.t("Rename this event")}
                            onClick={openRename}
                        >
                            <Icon name="rename" />
                        </button>
                    </Drag.NoDrag>
                )}
                {worst ? (
                    <span
                        className={`diag-badge diag-${worst}`}
                        title={findings
                            .map((d) =>
                                levelTip(
                                    problemLook(d.severity).tone,
                                    d.message,
                                ),
                            )
                            .join("\n")}
                    >
                        <SeverityMark severity={worst} />
                        {findings.length}
                    </span>
                ) : null}
                <Drag.NoDrag>
                    <button
                        title={l10n.t("Open in XML")}
                        onClick={() =>
                            // A node with no thread file opens nothing; the host skips "".
                            session.bus.emit(
                                "xmlRequested",
                                dto.threadUri ?? "",
                                dto.line ?? 0,
                            )
                        }
                    >
                        <Icon name="definition" />
                    </button>
                </Drag.NoDrag>
                <Drag.NoDrag>
                    {/* Three directions behind one icon: what leads here, the whole path, what
                        follows. The header has no room for three buttons. */}
                    <PathFilterMenu
                        active={
                            session.reachable.from === dto.id
                                ? session.reachable.direction
                                : undefined
                        }
                        onPick={(direction) =>
                            session.bus.emit(
                                "reachableFromRequested",
                                dto.id,
                                direction,
                            )
                        }
                    />
                </Drag.NoDrag>
                {readOnly ? null : (
                    <Drag.NoDrag>
                        <button
                            className="danger"
                            title={l10n.t("Delete this event")}
                            onClick={() =>
                                sendCommand(
                                    session,
                                    {
                                        kind: "deleteEvent",
                                        threadUri: dto.threadUri,
                                        eventName: dto.label,
                                    },
                                    sentence(
                                        l10n.t(
                                            "Delete story event '{0}'?",
                                            dto.label,
                                        ),
                                    ),
                                )
                            }
                        >
                            <Icon name="remove" />
                        </button>
                    </Drag.NoDrag>
                )}
            </div>

            {trigger ? (
                <>
                    <SectionHead
                        nodeId={dto.id}
                        section="trigger"
                        summary={paramSummary(dto.eventParams)}
                        end={
                            readOnly ? null : (
                                <DetachButton
                                    kind="trigger"
                                    typeName={trigger}
                                    threadUri={dto.threadUri}
                                    eventName={dto.label}
                                />
                            )
                        }
                    />
                    {session.isSectionCollapsed(dto.id, "trigger") ? null : (
                        <EventParamRows
                            kind="event"
                            nodeId={dto.id}
                            typeName={trigger}
                            threadUri={dto.threadUri}
                            eventName={dto.label}
                            params={dto.eventParams}
                            schema={eventSchema}
                            readOnly={readOnly}
                        />
                    )}
                </>
            ) : null}
            <RewardStrip
                dto={dto}
                readOnly={readOnly}
                summary={paramSummary(dto.rewardParams)}
                dot={props.rewardDot}
            />
            {dto.rewardType && !session.isSectionCollapsed(dto.id, "reward") ? (
                <EventParamRows
                    kind="reward"
                    nodeId={dto.id}
                    typeName={dto.rewardType}
                    threadUri={dto.threadUri}
                    eventName={dto.label}
                    params={dto.rewardParams}
                    schema={rewardSchema}
                    readOnly={readOnly}
                />
            ) : null}
            <SectionHead
                nodeId={dto.id}
                section="general"
                summary={dto.branch ?? null}
            />
            {session.isSectionCollapsed(dto.id, "general") ? null : (
                <>
                    <div className="row">
                        <label>{l10n.t("Branch")}</label>
                        <Drag.NoDrag>
                            <BlurCommitInput
                                value={dto.branch ?? ""}
                                disabled={readOnly}
                                onCommit={(v) =>
                                    sendCommand(session, {
                                        kind: "setBranch",
                                        threadUri: dto.threadUri,
                                        eventName: dto.label,
                                        value: v || null,
                                    })
                                }
                            />
                        </Drag.NoDrag>
                    </div>
                    <div className="row">
                        <label>{l10n.t("Perpetual")}</label>
                        <Drag.NoDrag>
                            <input
                                type="checkbox"
                                checked={dto.perpetual ?? false}
                                disabled={readOnly}
                                onChange={(e) =>
                                    sendCommand(session, {
                                        kind: "setPerpetual",
                                        threadUri: dto.threadUri,
                                        eventName: dto.label,
                                        flag: e.target.checked,
                                    })
                                }
                            />
                        </Drag.NoDrag>
                    </div>
                    <div className="row">
                        <label>{l10n.t("Dialog")}</label>
                        <Drag.NoDrag>
                            <BlurCommitInput
                                value={dto.storyDialog ?? ""}
                                disabled={readOnly}
                                onCommit={(v) =>
                                    sendCommand(session, {
                                        kind: "setDialog",
                                        threadUri: dto.threadUri,
                                        eventName: dto.label,
                                        value: v || null,
                                    })
                                }
                            />
                        </Drag.NoDrag>
                    </div>
                </>
            )}
        </>
    );
}

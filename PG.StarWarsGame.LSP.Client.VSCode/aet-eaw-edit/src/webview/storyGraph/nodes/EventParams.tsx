// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The pieces an event's form is built from: inputs that commit on blur, the parameter rows, the
// section heads, the type's name and the detach button.

import * as l10n from "@vscode/l10n";
import { useEffect, useRef, useState } from "react";
import { Combobox } from "../../shared/Combobox";
import { Icon } from "../../shared/Icon";
import { levelTip } from "../../shared/problemList";
import { problemLook } from "../../shared/problemLook";
import { type NodeSection } from "../editor/session";
import { useEditorSession } from "../editor/sessionContext";
import { sendCommand } from "../editor/commands";
import { type EditorHandle } from "../editor/handle";
import { eventIcon } from "../eventIcons";
import { rewardIcon } from "../rewardIcons";
import { otherName, tileName } from "../typeNames";
import { booleanParamLabel, paramLabel } from "../paramLabels";
import { paramRowSpecs } from "../paramRows";
import { Drag } from "rete-react-plugin";
import { StoryParamOptionDto, StoryParamSchemaDto } from "../../../protocol";
import { sentence } from "../../../shared/messageText";

/**
 * A text input that commits on blur, matching the rest of this file's edit UX (`ParamRows` before
 * it). Resyncs from `value` on prop change UNLESS the field is currently focused - Event nodes are
 * now always mounted (no more open-a-node/close-a-node lifecycle to reset stale local state), so an
 * unconditional reset-on-remount isn't available, but an unconditional resync-on-every-prop-change
 * would clobber in-progress typing every time an unrelated graph refresh lands.
 */
export function BlurCommitInput(props: {
    value: string;
    disabled: boolean;
    onCommit: (v: string) => void;
    placeholder?: string;
    className?: string;
}): React.JSX.Element {
    const [value, setValue] = useState(props.value);
    const focused = useRef(false);
    useEffect(() => {
        if (!focused.current) {
            setValue(props.value);
        }
    }, [props.value]);
    return (
        <input
            type="text"
            className={props.className}
            value={value}
            disabled={props.disabled}
            placeholder={props.placeholder}
            onFocus={() => {
                focused.current = true;
            }}
            onChange={(e) => setValue(e.target.value)}
            onBlur={() => {
                focused.current = false;
                if (value !== props.value) {
                    props.onCommit(value);
                }
            }}
        />
    );
}

/**
 * A reference-typed value input: commits on blur like `BlurCommitInput`, over the shared
 * `Combobox` fed by the server (aet/getStoryParamOptions via the extension). The list opens with
 * every option rather than only the current value; picking one commits at once. `lastSent` guards
 * the follow-up blur from re-committing the same value while the server round trip is in flight.
 */
function RefValueInput(props: {
    value: string;
    disabled: boolean;
    onCommit: (v: string) => void;
    fetchOptions: (query: string) => Promise<StoryParamOptionDto[]>;
    placeholder?: string;
    className?: string;
}): React.JSX.Element {
    const [value, setValue] = useState(props.value);
    const focused = useRef(false);
    const lastSent = useRef<string | null>(null);
    useEffect(() => {
        lastSent.current = null;
        if (!focused.current) {
            setValue(props.value);
        }
    }, [props.value]);

    const commit = (v: string): void => {
        if (v !== props.value && v !== lastSent.current) {
            lastSent.current = v;
            props.onCommit(v);
        }
    };

    return (
        <Combobox
            className={props.className}
            value={value}
            disabled={props.disabled}
            placeholder={props.placeholder}
            fetchOptions={props.fetchOptions}
            onFocus={() => {
                focused.current = true;
            }}
            onChange={setValue}
            onPick={commit}
            onEnter={commit}
            onBlur={(v) => {
                focused.current = false;
                commit(v);
            }}
        />
    );
}

/**
 * Event/reward param rows for one node: exactly the schema-declared fields of the current type
 * (optional ones as "(optional)" slots, mandatory unset ones red-outlined), plus any off-schema
 * value present in the XML as a raw "Param N" row. Row count must match
 * `estimateEventNodeHeight`'s (`paramRowSpecs` is the shared source of truth for both).
 * Booleans render as checkboxes, enums as dropdowns from the schema's inline values,
 * reference-typed rows get server-backed suggestions and a go-to button. Rows carrying a
 * server diagnostic get a severity outline and the message in their tooltip.
 */
export function EventParamRows(props: {
    kind: "event" | "reward";
    nodeId: string;
    typeName: string | null;
    threadUri: string | null | undefined;
    eventName: string;
    params: { position: number; value: string }[] | null | undefined;
    schema: StoryParamSchemaDto[];
    readOnly: boolean;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const rows = paramRowSpecs(props.params, props.schema);
    const numbered = (position: number): string =>
        props.kind === "event"
            ? l10n.t("Param {0}", position + 1)
            : l10n.t("Reward {0}", position + 1);
    const schemaByPosition = new Map(props.schema.map((s) => [s.position, s]));
    const diagnostics = session.nodeDiagnostics.get(props.nodeId) ?? [];
    // The schema's label ("Planets", "Flash id"), else the first phrase of its description, else
    // "Param N". The description is the tooltip.
    const rowLabel = (position: number): string =>
        paramLabel(schemaByPosition.get(position), numbered(position));

    const commit = (position: number, value: string): void => {
        sendCommand(session, {
            kind: "setParams",
            threadUri: props.threadUri,
            eventName: props.eventName,
            paramKind: props.kind,
            params: [{ position, value: value || null }],
        });
    };

    const typeName = props.typeName;

    return (
        <>
            {rows.map((row) => {
                const schemaParam = schemaByPosition.get(row.position);
                const enumValues = schemaParam?.enumValues ?? null;
                const referenceType = schemaParam?.referenceType ?? null;
                const isBoolean = schemaParam?.valueType === "Boolean";
                const optionalUnset = !!schemaParam?.optional && !row.value;
                const diagnostic = diagnostics.find(
                    (d) => d.side === props.kind && d.position === row.position,
                );
                const level = diagnostic
                    ? problemLook(diagnostic.severity).tone
                    : null;
                // The squiggle goes under the value; a field with no value to put it under, and a
                // checkbox, carry it under their name instead.
                const onName =
                    level !== null && (isBoolean || row.value.trim() === "");
                const controlClass = [
                    row.missing ? "missing" : "",
                    level ? `diag-${level}` : "",
                    level && !onName ? `squiggle-${level}` : "",
                ]
                    .filter((c) => c)
                    .join(" ");
                const nameClass = onName ? `squiggle-${level}` : undefined;
                const described = schemaParam?.description
                    ? `${numbered(row.position)} - ${schemaParam.description}`
                    : numbered(row.position);
                const marked = row.missing
                    ? l10n.t("{0} (required)", described)
                    : optionalUnset
                      ? l10n.t("{0} (optional)", described)
                      : described;
                const title =
                    diagnostic && level
                        ? `${marked}\n${levelTip(level, diagnostic.message)}`
                        : marked;
                // List params hold several tokens; go-to targets the first one.
                const firstToken =
                    row.value.split(/[\s,]+/).filter((t) => t)[0] ?? "";
                if (isBoolean) {
                    // Checkbox-first layout with the FULL cleaned description as its label - the
                    // checkbox already encodes the 0/1 mechanics, so the "1 = ..." prefix goes and
                    // the label is no longer squeezed into the 72px label column.
                    return (
                        <div className="row" key={row.position}>
                            <Drag.NoDrag>
                                <input
                                    type="checkbox"
                                    className={controlClass}
                                    title={title}
                                    checked={
                                        row.value === "1" ||
                                        /^(yes|true)$/i.test(row.value)
                                    }
                                    disabled={props.readOnly}
                                    onChange={(e) =>
                                        commit(
                                            row.position,
                                            e.target.checked ? "1" : "0",
                                        )
                                    }
                                />
                            </Drag.NoDrag>
                            <span
                                className={
                                    "bool-label" +
                                    (nameClass ? ` ${nameClass}` : "")
                                }
                                title={title}
                            >
                                {schemaParam?.label ??
                                    booleanParamLabel(
                                        schemaParam?.description,
                                    ) ??
                                    rowLabel(row.position)}
                            </span>
                        </div>
                    );
                }
                return (
                    <div className="row" key={row.position}>
                        <label className={nameClass} title={title}>
                            {rowLabel(row.position)}
                        </label>
                        <Drag.NoDrag>
                            {enumValues?.length ? (
                                <select
                                    className={controlClass}
                                    title={title}
                                    value={row.value}
                                    disabled={props.readOnly}
                                    onChange={(e) =>
                                        commit(row.position, e.target.value)
                                    }
                                >
                                    <option value="">
                                        {row.missing
                                            ? l10n.t("(required)")
                                            : l10n.t("(unset)")}
                                    </option>
                                    {[...new Set([row.value, ...enumValues])]
                                        .filter((v) => v)
                                        .map((v) => (
                                            <option key={v} value={v}>
                                                {v}
                                            </option>
                                        ))}
                                </select>
                            ) : referenceType && typeName ? (
                                <RefValueInput
                                    className={controlClass}
                                    value={row.value}
                                    disabled={props.readOnly}
                                    placeholder={
                                        row.missing
                                            ? l10n.t("required")
                                            : optionalUnset
                                              ? l10n.t("(optional)")
                                              : undefined
                                    }
                                    onCommit={(v) => commit(row.position, v)}
                                    fetchOptions={(query) =>
                                        session.bus.paramOptions(
                                            props.kind,
                                            typeName,
                                            row.position,
                                            query,
                                        )
                                    }
                                />
                            ) : (
                                <BlurCommitInput
                                    className={controlClass}
                                    value={row.value}
                                    disabled={props.readOnly}
                                    placeholder={
                                        row.missing
                                            ? l10n.t("required")
                                            : optionalUnset
                                              ? l10n.t("(optional)")
                                              : undefined
                                    }
                                    onCommit={(v) => commit(row.position, v)}
                                />
                            )}
                        </Drag.NoDrag>
                        {referenceType && firstToken ? (
                            <Drag.NoDrag>
                                <button
                                    className="goto"
                                    title={l10n.t(
                                        "Go to the definition of '{0}' ({1})",
                                        firstToken,
                                        referenceType,
                                    )}
                                    onClick={() =>
                                        session.bus.emit(
                                            "referenceRequested",
                                            firstToken,
                                            referenceType,
                                        )
                                    }
                                >
                                    <Icon name="definition" />
                                </button>
                            </Drag.NoDrag>
                        ) : null}
                    </div>
                );
            })}
        </>
    );
}

/**
 * Collapsible heading separating an Event node's Trigger and Reward sections. Collapse state is
 * per node id, on the session; a collapsed section shows its type name as
 * an inline summary so the node stays readable at a glance.
 */
export function SectionHead(props: {
    nodeId: string;
    section: NodeSection;
    summary: string | null;
    /** A control at the head's right end - the Trigger head's remove button. */
    end?: React.ReactNode;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const collapsed = session.isSectionCollapsed(props.nodeId, props.section);
    const label =
        props.section === "general"
            ? l10n.t("General")
            : props.section === "trigger"
              ? l10n.t("Trigger")
              : l10n.t("Reward");
    return (
        <div className="row section-head">
            <Drag.NoDrag>
                <span
                    className="section-toggle"
                    title={
                        collapsed
                            ? l10n.t("Expand the {0} section", label)
                            : l10n.t("Collapse the {0} section", label)
                    }
                    onClick={() =>
                        session.toggleSection(props.nodeId, props.section)
                    }
                >
                    <Icon
                        name={collapsed ? "collapsed" : "expanded"}
                        size={13}
                    />{" "}
                    {label}
                    {collapsed && props.summary ? ` - ${props.summary}` : ""}
                </span>
            </Drag.NoDrag>
            {props.end ? <Drag.NoDrag>{props.end}</Drag.NoDrag> : null}
        </div>
    );
}

/**
 * A type as its node names it: the type's own glyph in its family colour and the name the type
 * names setting picks, the other name in the tooltip - as the palette tile of the type shows it.
 */
export function TypeName(props: {
    kind: "trigger" | "reward";
    typeName: string;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const names =
        props.kind === "trigger"
            ? session.typeNames.event
            : session.typeNames.reward;
    const shown = tileName(names, props.typeName, "");
    const other = otherName(names, props.typeName, "");
    return (
        <span
            className="type-name"
            data-type={props.typeName}
            title={[shown.text, other].filter(Boolean).join("\n")}
        >
            <span className="type-glyph">
                <Icon
                    name={
                        props.kind === "trigger"
                            ? eventIcon(props.typeName)
                            : rewardIcon(props.typeName)
                    }
                    size={13}
                />
            </span>
            <span className="type-name-text">{shown.text}</span>
        </span>
    );
}

/**
 * Takes a type off the event. Types are immutable: this clears the type AND its params atomically
 * (server `clearEventType`/`clearRewardType`), after a question; the empty band or strip then takes
 * a type dropped from the palette - there is no dropdown, so stale params can never survive a type
 * change.
 */
export function DetachButton(props: {
    kind: "trigger" | "reward";
    typeName: string;
    threadUri: string | null | undefined;
    eventName: string;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    return (
        <button
            className="goto chip-remove"
            title={l10n.t("Remove this {0} and its parameters", props.kind)}
            onClick={() =>
                sendCommand(
                    session,
                    {
                        kind:
                            props.kind === "trigger"
                                ? "clearEventType"
                                : "clearRewardType",
                        threadUri: props.threadUri,
                        eventName: props.eventName,
                    },
                    sentence(
                        l10n.t(
                            "Remove {0} '{1}' and its parameters from '{2}'?",
                            props.kind,
                            props.typeName,
                            props.eventName,
                        ),
                    ),
                )
            }
        >
            <Icon name="detach" />
        </button>
    );
}

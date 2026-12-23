// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The palette the story graph's nodes are made from, and the form a battle is made with.

import * as l10n from "@vscode/l10n";
import { DragEvent, Fragment, useEffect, useState } from "react";
import { badgeIcon } from "../shared/badges";
import { Icon } from "../shared/Icon";
import { SearchPlate } from "../shared/SearchPlate";
import { compileMatcher, type SearchMode } from "../shared/searchPattern";
import { fadedBg, stepColor } from "./nodes/nodeLook";
import { baseName } from "./baseName";
import { eventIcon } from "./eventIcons";
import { rewardIcon } from "./rewardIcons";
import { noteLine, pillSeverity, type TypeDoc } from "./typeDocs";
import { type TypeInfo } from "./TypeInfoFlyout";
import {
    breakPieces,
    matchesType,
    otherName,
    tileName,
    type TypeNames,
} from "./typeNames";
import { Button, IconButton } from "../shared/Button";
import { DockSection } from "../shared/DockSection";

/** What a palette drag carries; interpreted on drop to open the matching create form. */
export interface PaletteDrag {
    category:
        | "trigger"
        | "reward"
        | "tactical"
        | "blank"
        | "andJunction"
        | "orJunction";
    type: string | null;
}

export const PALETTE_DRAG_MIME = "application/x-story-palette";

/** Wires the palette's Tactical category to `createTacticalAttachment` - no other UI reaches it. */
export function TacticalCreateBar(props: {
    threads: string[];
    initialType: string | null;
    /** The thread file picked at first; the first thread when not given. */
    initialThread?: string | null;
    onCreate(
        threadUri: string,
        newName: string,
        value: "land" | "space",
        file: string,
    ): void;
    onClose(): void;
}): React.JSX.Element {
    const [name, setName] = useState("New_Tactical_Link");
    const [thread, setThread] = useState(
        props.initialThread ?? props.threads[0] ?? "",
    );
    const [value, setValue] = useState<"land" | "space">(
        props.initialType === "STORY_SPACE_TACTICAL" ? "space" : "land",
    );
    const [file, setFile] = useState("");

    const create = (): void => {
        if (!name.trim() || !thread || !file.trim()) {
            return;
        }
        props.onCreate(thread, name.trim(), value, file.trim());
    };

    return (
        <div className="toolbar">
            <span>{l10n.t("New tactical link:")}</span>
            <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === "Enter") {
                        create();
                    }
                }}
            />
            <select
                value={value}
                onChange={(e) => setValue(e.target.value as "land" | "space")}
                title={l10n.t("Battle type")}
            >
                <option value="land">{l10n.t("Land")}</option>
                <option value="space">{l10n.t("Space")}</option>
            </select>
            <input
                type="text"
                placeholder={l10n.t("Tactical plot manifest file...")}
                value={file}
                onChange={(e) => setFile(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === "Enter") {
                        create();
                    }
                }}
            />
            <select
                value={thread}
                onChange={(e) => setThread(e.target.value)}
                title={l10n.t("Thread file")}
            >
                {props.threads.length === 0 ? (
                    <option value="">{l10n.t("(no thread files)")}</option>
                ) : null}
                {props.threads.map((t) => (
                    <option key={t} value={t}>
                        {baseName(t)}
                    </option>
                ))}
            </select>
            <Button
                className="primary"
                disabled={!thread || !file.trim()}
                disabledReason={l10n.t(
                    "Pick a thread file and give the story a name",
                )}
                onClick={create}
            >
                {l10n.t("Create")}
            </Button>
            <Button onClick={props.onClose}>{l10n.t("Cancel")}</Button>
        </div>
    );
}

/**
 * Drag source for node creation. Order matters: "New event" sits on top (set off by a divider),
 * then the Structure (AND/OR) group, then the long, collapsible Event-types and Rewards lists -
 * so the common actions aren't buried under 100+ type entries. Dropping New event / an Event type
 * on the canvas creates the node directly; dropping a Reward attaches it to the event node under
 * the cursor (see `onCanvasDrop`). Rewards default collapsed - you usually attach them onto a node
 * rather than pick one to create.
 */
export function NodePalette(props: {
    eventTypes: string[];
    rewardTypes: string[];
    /** What each event type is called, and which of its two names its tile shows. */
    eventNames: TypeNames;
    /** The same for the rewards: a reward and an event may share a technical name. */
    rewardNames: TypeNames;
    /** What the schema says about each type, for the mark on its tile's info pill. */
    eventDocs: ReadonlyMap<string, TypeDoc>;
    rewardDocs: ReadonlyMap<string, TypeDoc>;
    /** The type whose documentation is open beside the dock, and how a pill opens or closes it. */
    info: TypeInfo | null;
    onInfo: (info: TypeInfo | null) => void;
}): React.JSX.Element {
    const [search, setSearch] = useState("");
    // The search plate: how the pattern is read, whether its magnifier is pressed - which is
    // whether the field shows, and nothing more - and which of the two kinds of type the palette
    // shows. Both kinds on is the whole palette.
    const [searchMode, setSearchMode] = useState<SearchMode>("text");
    const [searchPressed, setSearchPressed] = useState(false);
    const [kinds, setKinds] = useState<ReadonlySet<"trigger" | "reward">>(
        new Set(["trigger", "reward"]),
    );
    const toggleKind = (kind: "trigger" | "reward"): void =>
        setKinds((current) => {
            const next = new Set(current);
            if (!next.delete(kind)) {
                next.add(kind);
            }
            return next;
        });
    // Collapse state per collapsible group; Rewards starts collapsed (it's the long one).
    const [collapsed, setCollapsed] = useState<Record<string, boolean>>({
        Rewards: true,
    });

    // The documentation flyout belongs to a tile here. When the palette goes - the mode changes,
    // the dock folds - there is no pill left for it to point at, so it goes too.
    const { onInfo } = props;
    useEffect(() => () => onInfo(null), [onInfo]);
    const q = search.trim();

    // By either name, whichever the tiles show: a type is found by what it is called in XML and
    // by what it is called in words. The pattern is read in the plate's mode.
    const eventTypes = props.eventTypes.filter((type) =>
        matchesType(props.eventNames, type, q, searchMode),
    );
    const rewardTypes = props.rewardTypes.filter((type) =>
        matchesType(props.rewardNames, type, q, searchMode),
    );
    // The structural actions (New event / AND / OR) always stay - the search only filters the types.
    const showBlank = true;
    const showAndJunction = true;
    const showOrJunction = true;

    const onDragStart = (
        e: DragEvent<HTMLDivElement>,
        drag: PaletteDrag,
    ): void => {
        e.dataTransfer.setData(PALETTE_DRAG_MIME, JSON.stringify(drag));
        e.dataTransfer.effectAllowed = "copy";
    };

    // The whole tile is washed in its family colour, which says which family a type is in. A
    // type's glyph says what the type itself is - see eventIcons.ts and rewardIcons.ts.
    // Structural tiles (New/AND/OR) keep a distinguishing glyph since their shapes differ.
    const tile = (
        key: string,
        glyph: React.JSX.Element | null,
        label: React.ReactNode,
        drag: PaletteDrag,
        title: string,
        corner: React.JSX.Element | null = null,
    ): React.JSX.Element => {
        const color = stepColor(drag.category, drag.type);
        return (
            <div
                key={key}
                className="dock-tile palette-tile"
                draggable
                data-category={drag.category}
                data-type={drag.type ?? undefined}
                style={{ background: fadedBg(color), borderColor: color }}
                onDragStart={(e) => onDragStart(e, drag)}
                title={title}
            >
                {glyph ? <span className="tile-glyph">{glyph}</span> : null}
                <span className="tile-label">{label}</span>
                {corner}
            </div>
        );
    };

    /** A structural tile's tooltip: what it is, then what dragging it does. */
    const structural = (label: string, hint: string): string =>
        `${label}\n${hint}`;

    /**
     * The tile of one event or reward type: the name the reader asked for, the other name and the
     * hint in its tooltip. A technical name is cut where it may break, after each underscore -
     * a browser breaks a line at a space only, and a name left whole is cut mid-word.
     */
    const typeTile = (
        category: "trigger" | "reward",
        type: string,
        hint: string,
    ): React.JSX.Element => {
        const names =
            category === "trigger" ? props.eventNames : props.rewardNames;
        const shown = tileName(names, type, q, searchMode);
        const other = otherName(names, type, q, searchMode);

        // The info pill: the documentation is one press away, and the pill is the tile's only
        // mark - its severity is the worst thing the schema notes about the type. A press on it
        // must not start a drag of the tile it sits on, so the pill refuses the drag itself.
        const notes = (
            category === "trigger" ? props.eventDocs : props.rewardDocs
        ).get(type)?.notes;
        const severity = pillSeverity(notes);
        const open =
            props.info?.category === category && props.info.type === type;
        const pill = (
            <button
                type="button"
                className={
                    `info-badge tile-info sev-${severity}` +
                    (open ? " active" : "")
                }
                draggable
                onDragStart={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                }}
                aria-expanded={open}
                aria-label={l10n.t("Documentation")}
                title={
                    severity === "info" || notes === undefined
                        ? l10n.t("Documentation")
                        : noteLine(notes[0])
                }
                onClick={(e) => {
                    e.stopPropagation();
                    props.onInfo(open ? null : { category, type });
                }}
            >
                <Icon name={badgeIcon(severity)} size={14} />
            </button>
        );
        return tile(
            type,
            <Icon
                name={
                    category === "trigger" ? eventIcon(type) : rewardIcon(type)
                }
            />,
            shown.technical
                ? breakPieces(shown.text).map((piece, at) => (
                      <Fragment key={at}>
                          {at > 0 ? <wbr /> : null}
                          {piece}
                      </Fragment>
                  ))
                : shown.text,
            { category, type },
            [shown.text, other, hint].filter(Boolean).join("\n"),
            pill,
        );
    };

    /**
     * A collapsible type group. Its items are sub-grouped by colour family, each family in its own
     * boxed grid (no family name - the colour is the label). An active search always expands.
     */
    const typeGroup = (
        label: string,
        category: "trigger" | "reward",
        items: string[],
        total: number,
        hint: string,
    ): React.JSX.Element | null => {
        if (!items.length || !kinds.has(category)) {
            return null;
        }
        const isCollapsed = q === "" && collapsed[label];
        const families = new Map<string, string[]>();
        for (const t of items) {
            const c = stepColor(category, t);
            const list = families.get(c);
            if (list) {
                list.push(t);
            } else {
                families.set(c, [t]);
            }
        }
        return (
            <DockSection
                id={label}
                title={label}
                // A narrowed list says so: "3" over the events reads as a schema with three.
                count={
                    items.length === total
                        ? total
                        : l10n.t("{0} of {1}", items.length, total)
                }
                collapsed={isCollapsed}
                onToggle={() =>
                    setCollapsed((c) => ({ ...c, [label]: !c[label] }))
                }
            >
                <div className="palette-types">
                    {[...families.entries()].map(([color, names]) => (
                        <div key={color} className="tile-family">
                            <div className="tile-grid">
                                {names.map((t) => typeTile(category, t, hint))}
                            </div>
                        </div>
                    ))}
                </div>
            </DockSection>
        );
    };

    return (
        // The class says which name the type tiles show: a technical name runs to three lines
        // where a display name fits two, so every row of the palette is taller with it.
        <div
            className={
                "palette-scroll" +
                (props.eventNames.mode === "technical"
                    ? " technical-names"
                    : "")
            }
        >
            {showBlank || showAndJunction || showOrJunction ? (
                <div className="dock-section palette-new">
                    <div className="tile-grid">
                        {showBlank
                            ? tile(
                                  "blank",
                                  <Icon name="add" />,
                                  l10n.t("New event"),
                                  { category: "blank", type: null },
                                  structural(
                                      l10n.t("New event"),
                                      l10n.t(
                                          "Drag onto the canvas to create a new untyped event, then edit it in place",
                                      ),
                                  ),
                              )
                            : null}
                        {showAndJunction
                            ? tile(
                                  "and",
                                  <span className="junction-glyph shape-circle" />,
                                  "AND",
                                  { category: "andJunction", type: null },
                                  structural(
                                      "AND",
                                      l10n.t(
                                          "Drag onto the canvas, wire event outputs into it, then drag its output onto the event that should require all of them together",
                                      ),
                                  ),
                              )
                            : null}
                        {showOrJunction
                            ? tile(
                                  "or",
                                  <span className="junction-glyph shape-diamond" />,
                                  "OR",
                                  { category: "orJunction", type: null },
                                  structural(
                                      "OR",
                                      l10n.t(
                                          "Drag onto the canvas, wire event outputs into it, then drag its output onto the event that any one of them should arm",
                                      ),
                                  ),
                              )
                            : null}
                    </div>
                </div>
            ) : null}
            {typeGroup(
                l10n.t("Event types"),
                "trigger",
                eventTypes,
                props.eventTypes.length,
                l10n.t("Drag onto the canvas to create an event"),
            )}
            {typeGroup(
                l10n.t("Rewards"),
                "reward",
                rewardTypes,
                props.rewardTypes.length,
                l10n.t("Drag onto an event node to attach this reward to it"),
            )}
            {q !== "" && !eventTypes.length && !rewardTypes.length ? (
                <p className="palette-empty">
                    {l10n.t('No node types match "{0}".', search)}
                </p>
            ) : null}
            {kinds.size === 0 ? (
                <p className="palette-empty">
                    {l10n.t("Nothing matches that filter.")}
                </p>
            ) : null}

            {/* The search, in the model tree's shape: a plate at the foot of the palette with the
                magnifier, the two kinds and the filter icon, whose field opens to the left of
                icons that never move - beside the plate, over the canvas. Last in the scroller, so
                it stays on the dock's bottom edge while the tiles move under it. It finds a type
                by either of its names. A kind switched off is a filter like a pattern is, and the
                reset puts both back. */}
            <SearchPlate
                open={searchPressed}
                pattern={search}
                mode={searchMode}
                filtered={search !== "" || kinds.size < 2}
                error={compileMatcher(q, searchMode).error}
                placeholder={l10n.t("Search by either name")}
                title={l10n.t("Search the node types")}
                onPattern={setSearch}
                onMode={setSearchMode}
                onOpen={setSearchPressed}
                onReset={() => {
                    setSearch("");
                    setKinds(new Set(["trigger", "reward"]));
                }}
                variant="sticky"
                beside
            >
                <IconButton
                    icon="trigger"
                    className={kinds.has("trigger") ? "active" : undefined}
                    pressed={kinds.has("trigger")}
                    title={l10n.t("Show event types")}
                    onClick={() => toggleKind("trigger")}
                />
                <IconButton
                    icon="reward"
                    className={kinds.has("reward") ? "active" : undefined}
                    pressed={kinds.has("reward")}
                    title={l10n.t("Show rewards")}
                    onClick={() => toggleKind("reward")}
                />
            </SearchPlate>
        </div>
    );
}

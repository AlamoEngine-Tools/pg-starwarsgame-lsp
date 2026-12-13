// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The story graph, as a component (#385): rete.js renders and lays out the graph (auto-arrange =
// elk.js), React renders toolbar/detail chrome. The host side (storyGraphSession.ts) owns all LSP
// traffic; this component only exchanges messages with it, over the channel the page that mounts
// it hands it. It takes nothing of the webview's transport itself, it does not mount itself, and
// it styles nothing above its own root - so a page that is not the graph's alone can mount it.
//
// Editing is mode-based. View/Simulate are read-only. In Edit mode NOTHING is written to disk until
// Save: every mutation is staged (STAGED_KINDS / staging.ts) and the whole queue is flushed to
// aet/applyEditBatch on Save (or dry-run through aet/validateEditBatch on Validate).
// Property edits are reflected instantly by an optimistic dto patch; structural gestures
// (create/delete/rename/edges) instead ask the server for a preview graph built from the composed
// working copy (aet/previewStoryGraph - the server does the graph build, the client never
// re-implements it). Staged edits are re-applied after each graph rebuild (EditorSession.reapplyStaged) so
// a reconcile never reverts them.

import "./shared/l10nSetup";
import * as l10n from "@vscode/l10n";
import {
    CSSProperties,
    DragEvent,
    Fragment,
    PointerEvent as ReactPointerEvent,
    useCallback,
    useEffect,
    useMemo,
    useReducer,
    useRef,
    useState,
} from "react";
import { Combobox } from "./shared/Combobox";
import { hoverGround, onTint, selectedGround } from "./shared/grounds";
import { badgeIcon } from "./shared/badges";
import { Icon, SeverityMark } from "./shared/Icon";
import { ModalLayerContext } from "./shared/Modal";
import { SearchPlate } from "./shared/SearchPlate";
import { compileMatcher, type SearchMode } from "./shared/searchPattern";
import { onThemeChange } from "./shared/themeChange";
import {
    comboboxCss,
    detailsFlyoutCss,
    dockBodyCss,
    dockChromeCss,
    dockHeaderCss,
    dockOverviewCss,
    playerCss,
    problemsPanelCss,
    rightDockCss,
    rotarySwitchCss,
    searchPlateCss,
    stageChromeCss,
    stageFlyoutCss,
} from "./shared/dockChrome";
import { type RotaryMode, RotaryModeSwitch } from "./shared/RotaryModeSwitch";
import { RightDock } from "./shared/RightDock";
import {
    type ProblemFilterControl,
    ProblemsPanel,
} from "./shared/ProblemsPanel";
import { filterProblems, resolveProblemJump } from "./shared/problemFilter";
import { GraphFilterPlate } from "./storyGraph/GraphFilterPlate";
import { branchKey, type BranchKeyEntry } from "./storyGraph/colourKey";
import { CanvasNote, type CanvasNoteText } from "./storyGraph/CanvasNote";
import { ColourKeyFlyout } from "./storyGraph/ColourKeyFlyout";
import {
    StoryEditorBus,
    type StoryEditorHandlers,
} from "./storyGraph/editor/bus";
import {
    type EditorMode,
    EditorSession,
    type NodeSection,
} from "./storyGraph/editor/session";
import {
    EditorSessionProvider,
    useEditorSession,
} from "./storyGraph/editor/sessionContext";
import { baseName } from "./storyGraph/baseName";
import { sendCommand } from "./storyGraph/editor/commands";
import { createEditor } from "./storyGraph/editor/createEditor";
import { type EditorHandle, type Session } from "./storyGraph/editor/handle";
import {
    EVENT_BAND_H,
    EVENT_ROW_H,
    EVENT_STRIP_H,
    StoryConnection,
    StoryNode,
    type Schemes,
} from "./storyGraph/editor/node";
import { eventIcon } from "./storyGraph/eventIcons";
import { rewardIcon } from "./storyGraph/rewardIcons";
import { rewardDot } from "./storyGraph/rewardDot";
import {
    mergePoint,
    routePath,
    routeThrough,
    type RoutePoint,
    waypointInsertIndex,
} from "./storyGraph/edgeRoute";
import { facetList } from "./storyGraph/facets";
import { PathFilterMenu } from "./storyGraph/PathFilterMenu";
import { RewardDropList } from "./storyGraph/RewardDropList";
import { newEventName } from "./storyGraph/eventNames";
import { type NewTarget } from "./storyGraph/rewardReach";
import { noteBadge, type StoryNote } from "./storyGraph/typeNotes";
import { noteLine, pillSeverity, type TypeDoc } from "./storyGraph/typeDocs";
import { TypeInfoFlyout, type TypeInfo } from "./storyGraph/TypeInfoFlyout";
import {
    breakPieces,
    matchesType,
    otherName,
    tileName,
    typeNameMode,
    type TypeNameMode,
    type TypeNames,
} from "./storyGraph/typeNames";
import { type PathDirection } from "./storyGraph/pathDirection";
import { stepZoom } from "./storyGraph/canvasZoom";
import { booleanParamLabel, paramLabel } from "./storyGraph/paramLabels";
import { paramRowSpecs } from "./storyGraph/paramRows";
import {
    editModeBlockedBy,
    readOnlyMessage,
} from "./storyGraph/dependencyEdit";
import { GRAPH_FILTER_DEBOUNCE_MS, useDebounced } from "./shared/useDebounced";
import { worstSeverity } from "./loc/validateState";
import { Drag, Presets, RenderEmit } from "rete-react-plugin";
import styled, { createGlobalStyle } from "styled-components";

import {
    StoryDiagnosticDto,
    StoryGraphEdgeDto,
    StoryGraphNodeDto,
    StoryLayoutEdgeDto,
    StoryLayoutEntryDto,
    StoryParamOptionDto,
    StoryParamSchemaDto,
    StorySimStateDto,
    StorySimStepDto,
} from "../protocol";
import { battleKeyOfNode } from "../storyBattles";
import {
    DEFAULT_PACE,
    galacticReturnNode,
    hangingDecision,
    paceIntervalMs,
    parsePace,
    selectionAnswered,
    shouldResumeAfterAnswer,
    type SimPace,
} from "./storyGraph/simModel";
import {
    type SimActions,
    SimFlyout,
    SimInventory,
    type SimLenses,
    type SimSelection,
    SimTransport,
    SimViewToggles,
    TracePanel,
} from "./storyGraph/SimDock";
import { createRequester, type Requester } from "./shared/hostRequest";
import { useViewPinStore } from "./shared/viewPins";
import { awayFromRest, restingGraphFilters } from "./storyGraph/graphFilters";
import { type StoryGraphChannel } from "./storyGraph/channel";
import { PageToolbar } from "./shared/PageToolbar";
import { requestDiscard } from "./shared/discardRequest";
import type { StoryGraphToWebview } from "../protocol/panels/storyGraph";
import { Button, IconButton } from "./shared/Button";
import { DockSection } from "./shared/DockSection";
import { SeverityTag } from "./shared/SeverityTag";
import {
    BAND_WASH,
    branchColours,
    EDGE_KINDS,
    LIFECYCLE_TOKENS,
    stepToken,
    STRIP_EDGE,
    TILE_WASH,
} from "./storyGraph/palette";

// The wire shapes come from ../protocol - one declaration shared with the extension host that
// forwards them. The copy that used to sit here had already drifted from the host'"'"'s: it carried
// storyChapter and the host'"'"'s did not.

/**
 * The complete filter state this view holds.
 *
 * Distinct from the protocol's FilterState, whose every field is optional: that one describes
 * what gets sent, and "no branch filter" travels as an absent field. Here every filter always has
 * a value, because every filter always has a control showing it.
 */
interface FilterState {
    nameFilter: string;
    /** How `nameFilter` is read, as the filter plate's field shows it. Not a filter: the reset keeps it. */
    nameFilterMode: SearchMode;
    branch: string;
    lifecycle: string;
    reachableFrom: string;
    /** Which way `reachableFrom` reaches - see pathDirection. Only meaningful with an event to anchor it. */
    reachableDirection: PathDirection;
    /** Active_Plot or Suspended_Plot, as the faction manifest registers the thread. */
    plotState: string;
}

// The pace and the lenses are per-viewer conveniences, so they live in storage rather than in the
// state document; a missing or broken store falls back to the defaults.
const SIM_PACE_KEY = "storyGraph.simPace";
const SIM_LENS_KEY = "storyGraph.simLenses";
const SIM_AUTO_RESUME_KEY = "storyGraph.simAutoResume";
// The path taken is what a simulation view is FOR, so the active-path lens is on until the reader
// takes it off; the flow tints and the script states are on for the same reason.
const DEFAULT_LENSES: SimLenses = {
    activeOnly: true,
    hideFlow: false,
    hideLua: false,
};

function readPace(): SimPace {
    try {
        return parsePace(localStorage.getItem(SIM_PACE_KEY));
    } catch {
        return DEFAULT_PACE;
    }
}

function writePace(pace: SimPace): void {
    try {
        localStorage.setItem(SIM_PACE_KEY, JSON.stringify(pace));
    } catch {
        // Storage is a convenience; nothing to do without it.
    }
}

/** On unless the reader turned it off: an answer is usually given to get the story moving. */
function readAutoResume(): boolean {
    try {
        return localStorage.getItem(SIM_AUTO_RESUME_KEY) !== "false";
    } catch {
        return true;
    }
}

function writeAutoResume(on: boolean): void {
    try {
        localStorage.setItem(SIM_AUTO_RESUME_KEY, String(on));
    } catch {
        // Same.
    }
}

function readLenses(): SimLenses {
    try {
        const parsed = JSON.parse(
            localStorage.getItem(SIM_LENS_KEY) ?? "{}",
        ) as Partial<SimLenses>;
        return {
            activeOnly: parsed.activeOnly !== false,
            hideFlow: parsed.hideFlow === true,
            hideLua: parsed.hideLua === true,
        };
    } catch {
        return DEFAULT_LENSES;
    }
}

function writeLenses(lenses: SimLenses): void {
    try {
        localStorage.setItem(SIM_LENS_KEY, JSON.stringify(lenses));
    } catch {
        // Same.
    }
}

function prefersReducedMotion(): boolean {
    return (
        typeof window !== "undefined" &&
        !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    );
}

/**
 * Completion candidates for one param slot, through the shared request relay (the panel adds the
 * campaign and faction). Empty on any failure, and after three seconds without an answer, so the
 * suggestion dropdown never hangs on a lost reply.
 */
async function fetchParamOptions(
    request: Requester,
    side: "event" | "reward",
    typeName: string,
    position: number,
    query: string,
): Promise<StoryParamOptionDto[]> {
    const result = await request(
        "aet/getStoryParamOptions",
        { side, typeName, position, query: query || undefined },
        3000,
    );
    return result && !result.error ? (result.options ?? []) : [];
}

const EMPTY_FILTERS: FilterState = {
    nameFilter: "",
    nameFilterMode: "text",
    branch: "",
    lifecycle: "",
    reachableFrom: "",
    reachableDirection: "Downstream",
    plotState: "",
};

/** Above this node count, Event nodes start with Trigger/Reward collapsed (perf on big campaigns). */
const LARGE_GRAPH_NODE_COUNT = 60;

/** An event's key in the session's `pendingAutoRename`. */
const autoRenameKey = (
    threadUri: string | null | undefined,
    name: string,
): string => `${threadUri ?? ""}|${name}`;

/** Themed chart colour for a branch - shared by the node glow and the edge glow. */
function branchColor(session: Session, branch: string): string {
    return `var(${session.branchColourOf(branch)})`;
}

/**
 * The sankey node glow: a faint branch-coloured background tint plus a soft outer halo, so a
 * branch's member nodes read as belonging to the same coloured strand as its edges. `withBorder`
 * also tints the border (virtual junctions have no lifecycle border to preserve; event nodes keep
 * theirs). One modest box-shadow per branched node - far cheaper than the per-edge SVG filter it
 * replaces. `color-mix` derives the translucent tints from the theme's chart colour.
 */
function branchGlowStyle(
    session: Session,
    branch: string | null,
    withBorder: boolean,
): CSSProperties | undefined {
    if (!branch) {
        return undefined;
    }
    const c = branchColor(session, branch);
    const tint = `color-mix(in srgb, ${c} 14%, transparent)`;
    const style: CSSProperties = {
        background: `linear-gradient(${tint}, ${tint}), var(--colour-panel)`,
        boxShadow: `0 0 8px 1px color-mix(in srgb, ${c} 45%, transparent)`,
    };
    if (withBorder) {
        style.borderColor = `color-mix(in srgb, ${c} 75%, transparent)`;
    }
    return style;
}

/**
 * Event types that need the manifest-file form (`TacticalCreateBar`) instead of the generic
 * create flow: their manifest param is declared `optional: true` in the schema even though a
 * tactical trigger without one is useless, so generic mandatory-param enforcement can't catch a
 * missing file - this is a UX rule stricter than the schema, kept as an explicit exception.
 * `LINK_TACTICAL` (the reward) needs no such exception: every one of its params is schema-mandatory,
 * so it's just an ordinary reward in the palette's Rewards list.
 */
const TACTICAL_EVENT_TYPES = new Set([
    "STORY_LAND_TACTICAL",
    "STORY_SPACE_TACTICAL",
]);

/** What a palette drag carries; interpreted on drop to open the matching create form. */
interface PaletteDrag {
    category:
        | "trigger"
        | "reward"
        | "tactical"
        | "blank"
        | "andJunction"
        | "orJunction";
    type: string | null;
}

/** A pending create form: the dragged preset plus (if dropped on the canvas) its landing spot. */
interface CreateRequest extends PaletteDrag {
    position: { x: number; y: number } | null;
    /** A battle made from a reward's wire: the reward parameter that names its plot file. */
    reward?: {
        sourceId: string;
        position: number;
        threadUri: string | null;
    };
}

const PALETTE_DRAG_MIME = "application/x-story-palette";

// ── Node / connection / socket components ────────────────────────────────────────────────────────

/** Native-tooltip text for virtual nodes - nothing on them is editable, so a hover suffices. */
const VIRTUAL_DESCRIPTIONS: Record<string, string> = {
    AndJunction: l10n.t(
        "AND junction - every input on this prereq line must fire.",
    ),
    OrJunction: l10n.t("OR junction - any one prereq line arms the event."),
    Portal: l10n.t("Portal - stands in for a cross-file target event."),
    TacticalPlot: l10n.t("Battle - opens its own graph"),
    GalacticPortal: l10n.t("Galactic event - opens the campaign graph on it"),
    StagingAnd: l10n.t(
        "Not yet attached - wire event outputs into this, then drag its output onto the event that should require all of them together. Nothing is saved until then.",
    ),
    StagingOr: l10n.t(
        "Not yet attached - wire event outputs into this, then drag its output onto the event that any one of them should arm. Nothing is saved until then.",
    ),
};

/** AND/OR/Portal/TacticalPlot - nothing on them is editable, so they keep the old compact shape. */
const NodeBox = styled.div<{ selected?: boolean; $w: number; $h: number }>`
    position: relative;
    width: ${(p) => p.$w}px;
    height: ${(p) => p.$h}px;
    background: var(--colour-panel);
    color: var(--colour-editor-ink);
    border: 2px solid var(--colour-faint);
    border-radius: var(--radius-6);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: var(--space-2) var(--space-8);
    cursor: pointer;
    /* The OR node's box is transparent - the rotated inner square is its shape - so outlining the
       box draws a rectangle around a diamond. Outline the diamond instead: an outline on a rotated
       element rotates with it. */

    ${(p) =>
        p.selected
            ? `
        &:not(.k-OrJunction):not(.k-StagingOr) {
            outline: 2px solid var(--colour-focus);
            outline-offset: 2px;
        }
        &.k-OrJunction .diamond, &.k-StagingOr .diamond {
            outline: 2px solid var(--colour-focus);
            outline-offset: 2px;
        }
    `
            : ""}
    .title {
        font-size: var(--font-size-12);
        font-family: var(--font-family-ui);
        text-align: center;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    &.unreachable {
        opacity: 0.4;
    }

    /* A battle's place in the order of play, under its name: the same words the Mod Browser uses. */

    .battle-order {
        font-size: var(--font-size-10);
        font-family: var(--font-family-ui);
        color: var(--colour-muted);
        text-align: center;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    &.k-AndJunction,
    &.k-OrJunction,
    &.k-StagingAnd,
    &.k-StagingOr {
        padding: 0;
        align-items: center;
        justify-content: center;
    }

    &.k-AndJunction,
    &.k-StagingAnd {
        border-radius: 50%;
    }

    /* The diamond is an inner rotated square, NOT a transform on the node box itself: rete reads
       socket positions from offsetLeft/offsetTop, which ignore CSS transforms, so a rotated box
       leaves the sockets visually at the diamond's upper-left/lower-right edges while the edges
       anchor elsewhere. The box stays unrotated (sockets sit at its true left/right middle = the
       diamond's corners); only the decorative inner square rotates. */

    &.k-OrJunction,
    &.k-StagingOr {
        border: none;
        background: transparent;
    }

    .diamond {
        position: absolute;
        inset: 15%;
        transform: rotate(45deg);
        border: 2px solid var(--colour-faint);
        border-radius: var(--radius-3);
        background: var(--colour-panel);
    }

    &.k-OrJunction .title,
    &.k-StagingOr .title {
        position: relative;
        z-index: 1;
    }

    &.k-Portal,
    &.k-TacticalPlot,
    &.k-GalacticPortal {
        border-style: dashed;
        border-radius: var(--radius-6);
    }

    /* A portal to another panel is a doorway, so it takes the pointer that says so. */

    &.k-TacticalPlot,
    &.k-GalacticPortal {
        cursor: pointer;
    }

    /* Dashed = "not yet attached", same visual language as Portal/TacticalPlot's "not fully
       resolved" - nothing about a staging junction is saved until its output reaches an event. */

    &.k-StagingAnd {
        border-style: dashed;
    }

    &.k-StagingOr .diamond {
        border-style: dashed;
    }

    .discard {
        position: absolute;
        top: -8px;
        right: -8px;
        width: 14px;
        height: 14px;
        line-height: 12px;
        text-align: center;
        border-radius: 50%;
        background: var(--colour-panel);
        border: var(--space-1) solid var(--colour-faint);
        color: var(--colour-muted);
        cursor: pointer;
        font-size: var(--font-size-10);
        padding: 0;
    }

    .discard:hover {
        color: var(--colour-critical);
    }

    .jump {
        position: absolute;
        bottom: -8px;
        right: -8px;
        width: 14px;
        height: 14px;
        line-height: 12px;
        text-align: center;
        border-radius: 50%;
        background: var(--colour-panel);
        border: var(--space-1) solid var(--colour-faint);
        color: var(--colour-muted);
        cursor: pointer;
        font-size: var(--font-size-10);
        padding: 0;
    }

    .jump:hover {
        color: var(--colour-focus);
    }

    /* The way back sits on the side the galaxy is on: a battle's portals point left, to the
       galactic level, the way the tactical stub's arrow points right, into the battle. */

    .jump.back {
        right: auto;
        left: -8px;
    }

    /* top uses calc(50% - 7px), not transform: translateY(-50%) - rete positions connection
       endpoints from offsetTop/offsetLeft (rete-render-utils' getElementCenter), which does not
       reflect CSS transforms, so a translateY-centered socket draws edges anchored below it. */

    .input-socket {
        position: absolute;
        left: -7px;
        top: calc(50% - 7px);
    }

    .output-socket {
        position: absolute;
        right: -7px;
        top: calc(50% - 7px);
    }
`;

const { RefSocket } = Presets.classic;

/** What a tactical stub says about its battle while the galaxy simulates: not started, running with its own tick, won or lost. */
function battleStatusText(battle: { status: string; tick: number }): string {
    switch (battle.status) {
        case "running":
            return l10n.t("Running - t{0}", battle.tick);
        case "won":
            return l10n.t("Won");
        case "lost":
            return l10n.t("Lost");
        default:
            return l10n.t("Not started");
    }
}

function VirtualNodeView(props: {
    data: StoryNode;
    emit: RenderEmit<Schemes>;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const dto = props.data.dto;
    const input = props.data.inputs["in"];
    const output = props.data.outputs["out"];
    const classes = ["k-" + dto.kind, dto.reachable ? "" : "unreachable"]
        .filter((c) => c)
        .join(" ");
    const title =
        dto.kind === "AndJunction"
            ? "AND"
            : dto.kind === "OrJunction" || dto.kind === "StagingOr"
              ? "OR"
              : dto.label;
    // Glow only the solid AND junctions; the OR box is transparent (the diamond carries its
    // shape), so a background tint there would show as an odd square - its edges glow instead.
    const glow =
        dto.kind === "AndJunction"
            ? branchGlowStyle(session, props.data.branchGlow, true)
            : undefined;

    return (
        <NodeBox
            className={classes}
            selected={props.data.selected}
            $w={props.data.width}
            $h={props.data.height}
            style={glow}
            title={VIRTUAL_DESCRIPTIONS[dto.kind] ?? dto.kind}
            data-testid="node"
            data-node-id={dto.id}
        >
            {dto.kind === "OrJunction" || dto.kind === "StagingOr" ? (
                <div className="diamond" />
            ) : null}
            <div className="title">{title}</div>
            {(dto.kind === "StagingAnd" || dto.kind === "StagingOr") &&
            session.mode === "edit" ? (
                <Drag.NoDrag>
                    <button
                        className="discard"
                        title={l10n.t("Discard - nothing was saved")}
                        onClick={() =>
                            session.editor?.discardStagingJunction(dto.id)
                        }
                    >
                        <Icon name="close" size={10} />
                    </button>
                </Drag.NoDrag>
            ) : null}
            {dto.kind === "TacticalPlot" && battleKeyOfNode(dto.id) ? (
                <Drag.NoDrag>
                    <button
                        className="jump"
                        title={
                            session.mode === "simulate"
                                ? l10n.t(
                                      "Open this battle's graph in Simulation",
                                  )
                                : l10n.t("Open this battle's graph")
                        }
                        onClick={() =>
                            session.bus.emit(
                                "openBattleRequested",
                                battleKeyOfNode(dto.id)!,
                                dto.label,
                                session.mode === "simulate",
                            )
                        }
                    >
                        <Icon name="openSubgraph" size={10} />
                    </button>
                </Drag.NoDrag>
            ) : null}
            {/* One second line: the battle's place in the order of play, and while the galaxy
                simulates what the battle is doing instead, which is the news then. */}
            {dto.kind === "TacticalPlot" &&
            dto.battleOrder &&
            !props.data.simBattle ? (
                <span className="battle-order">
                    {l10n.t(
                        "Battle {0} of {1}",
                        dto.battleOrder.rank + 1,
                        dto.battleOrder.count,
                    )}
                </span>
            ) : null}
            {dto.kind === "TacticalPlot" && props.data.simBattle ? (
                <span
                    className={
                        "sim-battle-status " + props.data.simBattle.status
                    }
                    title={battleStatusText(props.data.simBattle)}
                >
                    {battleStatusText(props.data.simBattle)}
                </span>
            ) : null}
            {dto.kind === "GalacticPortal" && dto.portalTarget ? (
                <Drag.NoDrag>
                    <button
                        className="jump back"
                        title={l10n.t("Open the campaign graph on this event")}
                        onClick={() =>
                            session.bus.emit(
                                "revealGalacticRequested",
                                dto.portalTarget!,
                            )
                        }
                    >
                        <Icon name="openParentGraph" size={10} />
                    </button>
                </Drag.NoDrag>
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
        </NodeBox>
    );
}

function StoryNodeView(props: {
    data: StoryNode;
    emit: RenderEmit<Schemes>;
}): React.JSX.Element {
    return props.data.dto.kind === "Event" ? (
        <EventNodeView data={props.data} emit={props.emit} />
    ) : (
        <VirtualNodeView data={props.data} emit={props.emit} />
    );
}

/**
 * Blueprint-style node body: every trigger/reward field lives here now, editable in place - no
 * more side panel. Every interactive element is wrapped in `Drag.NoDrag` (rete-react-plugin's own
 * mechanism, used internally by its context-menu search input): rete's `NodeView` attaches a plain
 * pointerdown listener to the whole node element with no target check, so without this an input
 * click/drag-to-select-text would be swallowed as a "move the node" gesture instead.
 */
const EventBody = styled.div<{ selected?: boolean; $w: number; $h: number }>`
    position: relative;
    width: ${(p) => p.$w}px;
    height: ${(p) => p.$h}px;
    background: var(--colour-panel);
    color: var(--colour-editor-ink);
    border: 2px solid var(--colour-faint);
    border-radius: var(--radius-6);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    padding: 0 0 var(--space-6);
    font-size: var(--font-size-11);
    /* Simulation overlay: fire count, top-right, outside the border so it never covers the name. */

    .fire-badge {
        position: absolute;
        top: -9px;
        right: -6px;
        min-width: 18px;
        height: 18px;
        padding: 0 5px;
        border-radius: 9px;
        box-sizing: border-box;
        background: var(--lifecycle-fired, var(--colour-badge));
        color: var(--colour-badge-ink);
        font-size: var(--font-size-10, 10px);
        font-weight: bold;
        line-height: 18px;
        text-align: center;
        pointer-events: none;
    }

    /* Simulation overlay: an armed clock or flag gate as a meter along the bottom edge, filling
       as the gate closes. A flag gate with no measurable progress draws the label only. */

    .gate-meter {
        position: absolute;
        left: 0;
        right: 0;
        bottom: -1px;
        height: 4px;
        background: color-mix(
            in srgb,
            var(--lifecycle-armed, var(--colour-warning)) 30%,
            transparent
        );
        border-radius: 0 0 var(--radius-6) var(--radius-6);
        overflow: hidden;
        pointer-events: none;
    }

    .gate-meter > span {
        display: block;
        height: 100%;
        background: var(--lifecycle-armed, var(--colour-warning));
    }

    .gate-label {
        position: absolute;
        right: var(--space-4);
        bottom: var(--space-4);
        font-size: var(--font-size-10, 10px);
        color: var(--colour-muted);
        pointer-events: none;
    }

    /* Simulation overlay: a breakpoint as the editor's own red dot, in the gutter position - the
       top-left corner, outside the border like the fire badge opposite. */

    .bp-mark {
        position: absolute;
        top: -7px;
        left: -7px;
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: var(--colour-breakpoint);
        border: 2px solid var(--colour-panel);
        box-sizing: border-box;
        pointer-events: none;
    }

    font-family: var(--font-family-ui);
    cursor: default;

    ${(p) => (p.selected ? "outline: 2px solid var(--colour-focus); outline-offset: 2px;" : "")}
    /* Generated from LIFECYCLE_TOKENS, which the colour key swatches and the overview rects also read.
           These four rules, those swatches and a hex mirror for the canvas used to be three separate
           copies of one mapping, kept in step by hand. */
    ${Object.entries(LIFECYCLE_TOKENS)
        .map(
            ([lifecycle, token]) =>
                `&.lc-${lifecycle} { border-color: var(${token}); }`,
        )
        .join("\n    ")}
    &.unreachable {
        opacity: 0.5;
    }

    /* Nobody has verified this type against the game. The dashed border predates the note model
       and readers already know it, so it stayed. */

    &.untested {
        border-style: dashed;
    }

    /* The engine accepts this type and then ignores it, or does the wrong thing with it. Louder
       than untested, because the node is not merely unverified - it does not work. */

    &.note-bugged {
        border-color: var(--colour-error);
        border-style: dashed;
    }

    /* Still works, something replaced it. Struck through the way the editor marks a deprecated
       symbol anywhere else, rather than inventing a second vocabulary for the same idea. */

    &.note-deprecated .title {
        text-decoration: line-through;
    }

    /* The headband: the trigger's family colour (set inline), its type over the event's name, and
       the node's buttons. It spans the card edge to edge; the rows below keep their inset. */

    .band {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        height: ${EVENT_BAND_H}px;
        box-sizing: border-box;
        flex-shrink: 0;
        padding: 0 var(--space-6) 0 var(--space-8);
        /* The card's own radius less its 2px border, so the band follows the inside of the
           corner instead of poking through it. */
        border-radius: calc(var(--radius-6) - 2px) calc(var(--radius-6) - 2px) 0
            0;
        /* The band is its trigger's colour washed into the panel: see bandBg. */
        ${onTint}
    }

    .band-text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
    }

    .band-type,
    .band-name {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-width: 0;
    }

    .band-type .type-empty {
        padding: 0;
        border: none;
    }

    /* Same Drag.NoDrag wrapper-span problem as .row > span: the wrappers are plain inline spans,
       so a long title never shrinks and pushes the icon buttons out of the node. In the name line
       the first span wraps the rename box (flexes and shrinks); everywhere else a span wraps an
       icon button (keeps its natural size). */

    .band > span,
    .band-name > span {
        flex-shrink: 0;
        display: flex;
        min-width: 0;
    }

    .band-name > span:first-of-type {
        flex: 1;
    }

    .band .title,
    .band input.title-edit {
        flex: 1;
        min-width: 0;
        font-weight: bold;
        font-size: var(--font-size-12);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    /* The title is the node's drag handle - grab it to move the node (rename is the ✎ button). */

    .band .title {
        cursor: move;
    }

    .band input.title-edit {
        background: var(--colour-input);
        color: var(--colour-input-ink);
        border: var(--space-1) solid var(--colour-focus);
        font-size: var(--font-size-11);
        font-family: inherit;
        padding: 0 var(--space-2);
    }

    .band button {
        flex-shrink: 0;
        background: transparent;
        border: none;
        color: var(--colour-muted);
        cursor: pointer;
        padding: 0 var(--space-2);
        font-size: var(--font-size-11);
        line-height: 1.6;
    }

    .band button:hover {
        color: var(--colour-editor-ink);
    }

    .band button.danger:hover {
        color: var(--colour-critical);
    }

    /* A type as its node names it, in the band and in the strip: the glyph in the family colour
       (set inline), then the name. */

    .type-name {
        display: inline-flex;
        align-items: center;
        gap: var(--space-4);
        min-width: 0;
    }

    .type-glyph {
        display: inline-flex;
        flex-shrink: 0;
    }

    .type-name-text {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    /* The reward's strip: the Reward section's head, washed in the reward's colour with an edge
       of it (set inline). Empty, it is the dashed place a reward tile is dropped. */

    .reward-strip {
        position: relative;
        display: flex;
        align-items: center;
        gap: var(--space-4);
        height: ${EVENT_STRIP_H}px;
        box-sizing: border-box;
        flex-shrink: 0;
        padding: 0 var(--space-8);
        border-top: var(--space-1) solid var(--colour-line);
        /* The strip is its reward's colour washed into the panel: see fadedBg. */
        ${onTint}
    }

    .reward-strip > span:first-of-type {
        flex: 1;
        min-width: 0;
        display: flex;
    }

    .strip-toggle {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: var(--space-4);
        cursor: pointer;
    }

    .strip-toggle .type-name-text {
        font-weight: 600;
    }

    .strip-summary {
        flex: 1;
        min-width: 0;
        color: var(--colour-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .reward-strip.empty {
        border-top: none;
        padding: var(--space-2) var(--space-6);
    }

    .strip-drop {
        flex: 1;
        min-width: 0;
        height: 100%;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        gap: var(--space-4);
        padding: 0 var(--space-6);
        border: var(--space-1) dashed var(--colour-line);
        border-radius: var(--radius-3);
        color: var(--colour-muted);
        font-style: italic;
        overflow: hidden;
        white-space: nowrap;
    }

    .row {
        display: flex;
        align-items: center;
        gap: var(--space-4);
        height: ${EVENT_ROW_H}px;
        box-sizing: border-box;
        padding: 0 var(--space-8);
        flex-shrink: 0;
    }

    .row label {
        width: 72px;
        flex-shrink: 0;
        color: var(--colour-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .row.section-head {
        border-top: var(--space-1) solid var(--colour-line);
    }

    .section-toggle {
        flex: 1;
        min-width: 0;
        align-self: center;
        cursor: pointer;
        font-weight: bold;
        font-size: var(--font-size-10);
        letter-spacing: 0.5px;
        text-transform: uppercase;
        color: var(--colour-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .section-toggle:hover {
        color: var(--colour-editor-ink);
    }

    /* Drag.NoDrag's own wrapper is an unstyleable <span> - flex it via the child combinator so the
       control it wraps still fills the row like every other field. */

    .row > span {
        flex: 1;
        min-width: 0;
        display: flex;
    }

    .row select,
    .row input[type="text"] {
        flex: 1;
        min-width: 0;
        font-size: var(--font-size-11);
        font-family: inherit;
        background: var(--colour-input);
        color: var(--colour-input-ink);
        border: var(--space-1) solid var(--colour-input-line);
        padding: 0 var(--space-2);
    }

    .row input[type="checkbox"] {
        margin: 0;
    }

    .row input.missing,
    .row select.missing {
        border-color: var(--colour-critical);
    }

    .row input.diag-error,
    .row select.diag-error {
        border-color: var(--colour-critical);
        outline: var(--space-1) solid var(--colour-critical);
    }

    .row input.diag-warning,
    .row select.diag-warning {
        border-color: var(--colour-data-yellow);
        outline: var(--space-1) solid var(--colour-data-yellow);
    }

    .row input:disabled,
    .row select:disabled {
        opacity: 0.7;
    }

    /* NoDrag wrappers around a row's buttons must not flex like the input wrappers. */

    .row > span:has(> button) {
        flex: 0 0 auto;
    }

    .row > span > .type-chip,
    .row > .type-empty,
    .row > span > .type-empty {
        flex: 1;
        min-width: 0;
    }

    .row button.chip-remove:hover {
        color: var(--colour-critical);
    }

    .band .diag-badge {
        flex-shrink: 0;
        cursor: help;
    }

    /* Names the referenced project that owns this thread, next to the controls it disables. It
       reads as state rather than as a warning - nothing is wrong, the edit just belongs elsewhere -
       so it takes the muted foreground, not an error colour. */

    .band .ro-badge {
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        flex-shrink: 0;
        min-width: 0;
        max-width: 40%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: var(--font-size-10);
        color: var(--colour-muted);
        cursor: help;
    }

    /* Boolean rows lead with the checkbox; the label text takes the rest of the row. */

    .row > span:has(> input[type="checkbox"]) {
        flex: 0 0 auto;
    }

    .row .bool-label {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .row button.goto {
        flex-shrink: 0;
        background: transparent;
        border: none;
        color: var(--colour-muted);
        cursor: pointer;
        padding: 0 var(--space-2);
        font-size: var(--font-size-11);
    }

    .row button.goto:hover {
        color: var(--colour-focus);
    }

    /* same socket-offset rule as NodeBox - see the comment there for why calc(), not transform. The
       band's dots sit at its middle, so an edge meets the card at the event's name; the reward's
       dot at the middle of its strip, on the same right edge as the band's out. */

    .input-socket {
        position: absolute;
        left: -7px;
        top: ${EVENT_BAND_H / 2 - 7}px;
    }

    .output-socket {
        position: absolute;
        right: -7px;
        top: ${EVENT_BAND_H / 2 - 7}px;
    }

    .reward-socket {
        position: absolute;
        right: -7px;
        top: calc(50% - 7px);
    }

    /* A reward that could make an edge and has none yet: the dot as a ring. */

    .reward-socket.hollow [data-testid="socket"] {
        box-sizing: border-box;
        background: var(--colour-panel);
        border: 2px solid var(--colour-data-neutral);
        opacity: 1;
    }
`;

/**
 * A text input that commits on blur, matching the rest of this file's edit UX (`ParamRows` before
 * it). Resyncs from `value` on prop change UNLESS the field is currently focused - Event nodes are
 * now always mounted (no more open-a-node/close-a-node lifecycle to reset stale local state), so an
 * unconditional reset-on-remount isn't available, but an unconditional resync-on-every-prop-change
 * would clobber in-progress typing every time an unrelated graph refresh lands.
 */
function BlurCommitInput(props: {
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
 * reference-typed rows get server-backed suggestions and a ↗ go-to button. Rows carrying a
 * server diagnostic get a severity outline and the message in their tooltip.
 */
function EventParamRows(props: {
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
    const label = props.kind === "event" ? "Param" : "Reward";
    const schemaByPosition = new Map(props.schema.map((s) => [s.position, s]));
    const diagnostics = session.nodeDiagnostics.get(props.nodeId) ?? [];
    // The schema's label ("Planets", "Flash id"), else the first phrase of its description, else
    // "Param N". The description is the tooltip.
    const rowLabel = (position: number): string =>
        paramLabel(schemaByPosition.get(position), `${label} ${position + 1}`);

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
                const controlClass = [
                    row.missing ? "missing" : "",
                    diagnostic
                        ? `diag-${diagnostic.severity === "error" ? "error" : "warning"}`
                        : "",
                ]
                    .filter((c) => c)
                    .join(" ");
                const title =
                    `${label} ${row.position + 1}` +
                    (schemaParam?.description
                        ? ` - ${schemaParam.description}`
                        : "") +
                    (row.missing
                        ? " (required)"
                        : optionalUnset
                          ? " (optional)"
                          : "") +
                    (diagnostic ? `\nWarning: ${diagnostic.message}` : "");
                // List params hold several tokens; go-to targets the first one.
                const firstToken =
                    row.value.split(/[\s,]+/).filter((t) => t)[0] ?? "";
                if (isBoolean) {
                    // Checkbox-first layout with the FULL cleaned description as its label - the
                    // checkbox already encodes the 0/1 mechanics, so the "1 = …" prefix goes and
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
                            <span className="bool-label" title={title}>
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
                        <label title={title}>{rowLabel(row.position)}</label>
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
function SectionHead(props: {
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
            ? "General"
            : props.section === "trigger"
              ? "Trigger"
              : "Reward";
    return (
        <div className="row section-head">
            <Drag.NoDrag>
                <span
                    className="section-toggle"
                    title={
                        collapsed
                            ? l10n.t(
                                  "Expand the {0} section",
                                  label.toLowerCase(),
                              )
                            : l10n.t(
                                  "Collapse the {0} section",
                                  label.toLowerCase(),
                              )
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
function TypeName(props: {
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
function DetachButton(props: {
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
                    l10n.t(
                        "Remove {0} '{1}' and its parameters from '{2}'?",
                        props.kind,
                        props.typeName,
                        props.eventName,
                    ),
                )
            }
        >
            <Icon name="detach" />
        </button>
    );
}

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
                        : l10n.t("drop a {0} type here", "reward")}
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
                            ? l10n.t("Expand the {0} section", "reward")
                            : l10n.t("Collapse the {0} section", "reward")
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

/**
 * The editable body of an Event - the band with its actions, then the Trigger section, the reward's
 * strip and General. Node chrome (the EventBody wrapper, lifecycle border, the band's sockets) stays
 * with EventNodeView, which hands in the reward's dot for the strip to carry.
 */
function EventForm(props: {
    dto: StoryGraphNodeDto;
    readOnly: boolean;
    rewardDot?: React.ReactNode;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const dto = props.dto;
    const readOnly = props.readOnly;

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
                                    : l10n.t("drop a {0} type here", "trigger")}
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
                            // node). Renaming is the explicit ✎ button below, so a drag never lands in the
                            // rename box by accident. (A plain onClick here wouldn't fire anyway - rete's
                            // simpleNodesOrder reparents the node on pointerdown and the browser drops the
                            // click; that's why rename is a dedicated NoDrag button.)
                            <span
                                className="title"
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
                {(session.nodeDiagnostics.get(dto.id)?.length ?? 0) > 0 ? (
                    <span
                        className={
                            "diag-badge " +
                            (session.nodeDiagnostics
                                .get(dto.id)!
                                .some((d) => d.severity === "error")
                                ? "diag-error"
                                : "diag-warning")
                        }
                        title={session.nodeDiagnostics
                            .get(dto.id)!
                            .map((d) => d.message)
                            .join("\n")}
                    >
                        <SeverityMark
                            severity={
                                session.nodeDiagnostics
                                    .get(dto.id)!
                                    .some((d) => d.severity === "error")
                                    ? "error"
                                    : "warning"
                            }
                        />
                        {session.nodeDiagnostics.get(dto.id)!.length}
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
                                    l10n.t(
                                        "Delete story event '{0}'?",
                                        dto.label,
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

const ConnSvg = styled.svg`
    overflow: visible !important;
    position: absolute;
    pointer-events: none;
    width: 9999px;
    height: 9999px;

    path {
        fill: none;
        stroke-width: 2px;
        stroke: var(--colour-data-neutral);
        marker-end: url(#story-arrow);
    }

    /* Where edges of one kind join in front of an event's input: hollow, in the edges' colour,
       never dashed, so it reads as a point on the line rather than as part of its pattern. */
    circle {
        fill: var(--colour-panel);
        stroke-width: 2px;
        stroke: var(--colour-data-neutral);
    }

    /* A waypoint is the same hollow dot, a little larger, and the one part of an edge that takes
       the pointer: dragged in Edit mode, focused to be deleted. */
    circle.waypoint {
        pointer-events: all;
        cursor: move;
        outline: none;
    }

    circle.waypoint:focus-visible,
    circle.waypoint:focus {
        stroke-width: 3px;
    }

    /* Generated from EDGE_KINDS, which the colour key swatches read too - a swatch and the edge it
       describes cannot drift apart if both come from the one list. TacticalEntry deliberately
       shares Tactical's presentation: it is the same relation seen from the stub side. */

    ${EDGE_KINDS.filter((k) => k.kind !== "Prereq")
        .map((k) => {
            const kinds =
                k.kind === "Tactical"
                    ? ["&.k-Tactical", "&.k-TacticalEntry"]
                    : [`&.k-${k.kind}`];
            const paths = kinds.map((s) => `${s} path`).join(", ");
            const dots = kinds.map((s) => `${s} circle`).join(", ");
            return `${paths} { stroke: var(${k.token}); ${k.dash ? `stroke-dasharray: ${k.dash};` : ""} } ${dots} { stroke: var(${k.token}); }`;
        })
        .join("\n    ")}
    /* Sankey glow underlay: a fat translucent stroke UNDER the crisp edge. A plain wide path is
           far cheaper than an SVG filter (drop-shadow was the main pan/zoom perf sink on big
           campaigns) and still reads as a coloured halo. No arrowhead on the underlay. */
    path.glow-underlay {
        stroke-width: 7px;
        marker-end: none;
        stroke-linecap: round;
    }

    /* Simulation flow: a step travelling along the edge is a marching dash in the fired colour;
       once it has passed, the edge keeps that colour at lower weight so the path the story took
       stays readable. The marching dash is motion, so reduced-motion viewers get the colour only. */
    @keyframes story-flow {
        to {
            stroke-dashoffset: -28px;
        }
    }

    &.flow-active path:not(.glow-underlay) {
        stroke: var(--lifecycle-fired, var(--colour-passed));
        stroke-width: 3px;
        stroke-dasharray: 10 4;
        animation: story-flow 0.5s linear infinite;
    }

    /* The path taken keeps moving, slowly: the maintainer's spec is a flow view, and a still
       tint reads as a colour key rather than as something that ran. Same dash the LOD flow
       canvas draws, so a graph looks the same whether rete or the canvas holds its edges. */

    &.flow-spent path:not(.glow-underlay) {
        stroke: var(--lifecycle-fired, var(--colour-passed));
        stroke-width: 2.5px;
        stroke-dasharray: 6 8;
        animation: story-flow 2.4s linear infinite;
    }

    @media (prefers-reduced-motion: reduce) {
        &.flow-active path:not(.glow-underlay),
        &.flow-spent path:not(.glow-underlay) {
            animation: none;
            stroke-dasharray: none;
        }
    }
`;

function StoryConnectionView(props: {
    data: StoryConnection;
}): React.JSX.Element | null {
    const session = useEditorSession<EditorHandle>();
    // The route is drawn from the two dots rather than from the preset's curve: square-cornered,
    // through the corners an author set, and through the merge point where this edge joins others
    // of its kind (see edgeRoute).
    const { start, end } = Presets.classic.useConnection();
    // A waypoint being dragged, where it is now; kept once the drag ends.
    const [dragging, setDragging] = useState<{
        index: number;
        at: RoutePoint;
    } | null>(null);
    const [, redraw] = useState(0);
    if (!start || !end) {
        return null;
    }
    const connection = props.data;
    // The connection plugin's drag preview is a plain ClassicPreset.Connection: no `merges`, no
    // waypoints, nothing to keep.
    const editable = connection instanceof StoryConnection;
    const merges = connection.merges ?? false;
    const kept = connection.waypoints ?? [];
    const waypoints = dragging
        ? kept.map((w, i) => (i === dragging.index ? dragging.at : w))
        : kept;
    const path = routePath(routeThrough(start, waypoints, end, merges));
    const merge = merges ? mergePoint(end) : null;

    const editing = (): boolean => editable && session.mode === "edit";
    // In the canvas's own coordinates, which the route is drawn in, whatever the zoom.
    const pointAt = (e: React.MouseEvent<SVGElement>): RoutePoint => {
        const matrix = e.currentTarget.ownerSVGElement?.getScreenCTM();
        const at = matrix
            ? new DOMPoint(e.clientX, e.clientY).matrixTransform(
                  matrix.inverse(),
              )
            : new DOMPoint(e.clientX, e.clientY);
        return { x: Math.round(at.x), y: Math.round(at.y) };
    };
    const keep = (next: RoutePoint[]): void => {
        connection.waypoints = next;
        session.keepWaypoints({
            fromId: connection.source,
            toId: connection.target,
            kind: connection.kind,
            waypoints: next.map((w) => ({ x: w.x, y: w.y })),
        });
        redraw((n) => n + 1);
    };
    const remove = (index: number): void =>
        keep(kept.filter((_, i) => i !== index));

    // Sankey-style branch glow: prereq edges feeding a branch carry its hue, so a branch's flow
    // reads as one coloured strand even where it crosses other paths.
    // `?? null` matters: the connection plugin's transient drag pseudo-connection is a plain
    // ClassicPreset.Connection with no `branch` field (undefined) - coalesce it so the guard below
    // doesn't call branchColor(session, undefined).
    const branch = props.data.branch ?? null;
    const c = branch !== null ? branchColor(session, branch) : null;
    return (
        <ConnSvg
            className={
                "k-" +
                (props.data.kind ?? "") +
                " flow-" +
                (props.data.flow ?? "idle")
            }
            data-testid="connection"
        >
            {c !== null ? (
                <path
                    className="glow-underlay"
                    d={path}
                    style={{
                        stroke: `color-mix(in srgb, ${c} 40%, transparent)`,
                    }}
                />
            ) : null}
            <path
                d={path}
                style={c !== null ? { stroke: c, strokeWidth: 2.5 } : undefined}
            />
            {/* What a double-click lands on: wider than the line, and invisible. In any mode but
                Edit the click goes on to the canvas, which zooms. */}
            <path
                className="edge-hit"
                data-testid="edge-hit"
                d={path}
                style={{
                    stroke: "transparent",
                    strokeWidth: 12,
                    strokeDasharray: "none",
                    markerEnd: "none",
                    animation: "none",
                    pointerEvents: editable ? "stroke" : "none",
                }}
                onDoubleClick={(e) => {
                    if (!editing()) {
                        return;
                    }
                    e.stopPropagation();
                    const at = pointAt(e);
                    const next = [...kept];
                    next.splice(
                        waypointInsertIndex(start, kept, end, merges, at),
                        0,
                        at,
                    );
                    keep(next);
                }}
            />
            {merge !== null ? (
                <circle
                    className="merge-dot"
                    data-testid="merge-dot"
                    cx={merge.x}
                    cy={merge.y}
                    r={4}
                    style={c !== null ? { stroke: c } : undefined}
                />
            ) : null}
            {waypoints.map((w, i) => (
                <circle
                    key={i}
                    className="waypoint"
                    data-testid="waypoint"
                    cx={w.x}
                    cy={w.y}
                    r={5}
                    tabIndex={-1}
                    style={c !== null ? { stroke: c } : undefined}
                    onPointerDown={(e) => {
                        if (!editing()) {
                            return; // the canvas pans, as from anywhere else
                        }
                        e.stopPropagation();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        e.currentTarget.focus();
                        setDragging({ index: i, at: kept[i] });
                    }}
                    onPointerMove={(e) => {
                        if (dragging?.index === i) {
                            setDragging({ index: i, at: pointAt(e) });
                        }
                    }}
                    onPointerUp={(e) => {
                        if (dragging?.index !== i) {
                            return;
                        }
                        e.currentTarget.releasePointerCapture(e.pointerId);
                        setDragging(null);
                        const at = dragging.at;
                        if (at.x !== kept[i].x || at.y !== kept[i].y) {
                            keep(kept.map((w2, j) => (j === i ? at : w2)));
                        }
                    }}
                    onDoubleClick={(e) => {
                        if (!editing()) {
                            return;
                        }
                        e.stopPropagation();
                        remove(i);
                    }}
                    onKeyDown={(e) => {
                        if (
                            editing() &&
                            (e.key === "Delete" || e.key === "Backspace")
                        ) {
                            e.preventDefault();
                            e.stopPropagation();
                            remove(i);
                        }
                    }}
                />
            ))}
        </ConnSvg>
    );
}

const SocketDot = styled.div`
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--colour-data-neutral);
    opacity: 0.55;
    cursor: crosshair;

    &:hover {
        opacity: 1;
    }
`;

function StorySocketView(): React.JSX.Element {
    return <SocketDot data-testid="socket" />;
}

// ── App chrome ───────────────────────────────────────────────────────────────────────────────────

const GraphStyle = createGlobalStyle`
    /* The graph's own rules, for what is inside its root. A page that mounts the graph has
       elements of its own, so nothing here names the page or a bare element: the reset and the
       text-entry rule sit under the graph's root, at the weight a bare selector has, so every
       rule that used to win over them still does. The page itself - its height, its ground, the
       token layer at its root - is the mounting page's to style. */
    :where([data-story-graph]),
    :where([data-story-graph]) * {
        box-sizing: border-box;
        margin: 0;
        padding: 0;
    }

    /* Text entry needs a caret and selection to be usable at all. */
    :where([data-story-graph]) input,
    :where([data-story-graph]) textarea {
        user-select: text;
        -webkit-user-select: text;
    }

    /* Diagnostic messages and sim log lines are worth copying out, and neither panel has a drag
       gesture of its own, so a selection there can't strand one. */
    .problem-msg {
        user-select: text;
        -webkit-user-select: text;
    }

    /* Jump-to-node flash: a bright pulsing ring so a diagnostic's culprit node is unmistakable in
       a large graph. The animated box-shadow transiently overrides a node's branch-glow shadow. */
    @keyframes story-flash {
        0%, 100% {
            box-shadow: 0 0 0 0 rgba(0, 0, 0, 0);
        }
        20%, 60% {
            box-shadow: 0 0 0 4px var(--colour-focus),
            0 0 18px 6px var(--colour-focus);
        }
    }

    .story-flash {
        animation: story-flash 0.8s ease-in-out 2;
        border-radius: var(--radius-6);
        z-index: 5;
    }

    /* Same reason as the selection outline: on an OR node the ring belongs to the diamond, not to
       the transparent box around it. */
    .story-flash.k-OrJunction, .story-flash.k-StagingOr {
        animation: none;
    }

    .story-flash.k-OrJunction .diamond, .story-flash.k-StagingOr .diamond {
        animation: story-flash 0.8s ease-in-out 2;
    }

    /* The shared Combobox - global because it renders inside Event node bodies, the toolbar's
       create forms and the simulator's dialogs. */
    ${comboboxCss}
        /* Diagnostic severity accents - node header badges and the problems list. */
    .diag-badge {
        font-size: var(--font-size-10);
        font-weight: bold;
        padding: 0 var(--space-2);
    }

    .diag-badge.diag-error {
        color: var(--colour-critical);
    }

    .diag-badge.diag-warning {
        color: var(--colour-data-yellow);
    }

    /* Immutable-type chips - used in node bodies and the toolbar's create form. In a node body the
       chip is tinted by its trigger/reward family colour (stepColor/fadedBg, set inline) and leads
       with its trigger or reward glyph; the create form leaves the default badge colours. */
    .type-chip {
        display: inline-flex;
        align-items: center;
        gap: var(--space-4);
        min-width: 0;
        padding: var(--space-1) var(--space-6);
        border: var(--space-1) solid var(--colour-line);
        border-radius: var(--radius-3);
        background: var(--colour-badge);
        /* Pair the text with the badge background - without this the chip inherited the dark
           editor foreground and read as near-black on the theme's (often blue) badge colour. */
        color: var(--colour-badge-ink);
    }

    .type-chip svg {
        width: var(--icon-size-12);
        height: var(--icon-size-12);
        flex-shrink: 0;
    }

    .type-chip-name {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .type-empty {
        padding: var(--space-1) var(--space-6);
        border: var(--space-1) dashed var(--colour-line);
        border-radius: var(--radius-3);
        color: var(--colour-muted);
        font-style: italic;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    /* A wire from a reward dot is running: what the reward can reach is lit, the rest dimmed. */
    .reward-wiring [data-node-id]:not(.reach-in) {
        opacity: 0.35;
    }

    .reward-wiring [data-node-id].reach-in {
        outline: 2px solid var(--colour-focus);
        outline-offset: 2px;
    }
`;

const Shell = styled.div`
    ${dockChromeCss}
    ${rotarySwitchCss}
    ${stageChromeCss}
    ${stageFlyoutCss}

    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    font-family: var(--font-family-ui);
    font-size: var(--font-size-body);
    color: var(--colour-editor-ink);
    background: var(--colour-editor-ground);
    /* This is a canvas app, not a document: nearly every pointer gesture is a drag (pan, node
       move, socket wiring), and a drag that starts on a label or ends over the dock would
       otherwise leave a text selection behind. A live selection then hijacks subsequent drags -
       the browser extends the selection instead of letting the gesture through, so panning
       appears to stop working. Selection is re-enabled only where typing or copying is the
       point. */
    user-select: none;
    -webkit-user-select: none;

    .toolbar {
        padding: var(--space-4) var(--space-8);
        display: flex;
        gap: var(--space-6);
        align-items: center;
        background: var(--colour-sidebar);
        border-bottom: var(--space-1) solid var(--colour-line);
        flex-shrink: 0;
    }

    select,
    input[type="text"] {
        background: var(--colour-input);
        color: var(--colour-input-ink);
        border: var(--space-1) solid var(--colour-input-line);
        padding: var(--space-2) var(--space-6);
        font-size: var(--font-size-body);
        font-family: var(--font-family-ui);
        outline: none;
        min-width: 0;
    }

    input[type="text"] {
        flex: 1;
    }

    input[type="text"]:focus,
    select:focus {
        border-color: var(--colour-focus);
    }

    button {
        background: var(--colour-action-2);
        color: var(--colour-action-2-ink);
        border: none;
        padding: var(--space-2) var(--space-8);
        cursor: pointer;
        font-size: var(--font-size-body);
        font-family: var(--font-family-ui);
        white-space: nowrap;
        flex-shrink: 0;
    }

    button:hover {
        background: var(--colour-action-2-hover);
    }

    button.primary {
        background: var(--colour-action);
        color: var(--colour-action-ink);
    }

    button.danger {
        color: var(--colour-critical);
    }

    .mode-switch {
        display: flex;
        flex-shrink: 0;
        border: var(--space-1) solid var(--colour-line);
        border-radius: var(--radius-3);
        overflow: hidden;
    }

    .mode-switch button {
        border-radius: 0;
    }

    .mode-switch button + button {
        border-left: var(--space-1) solid var(--colour-line);
    }

    .body {
        flex: 1;
        display: flex;
        overflow: hidden;
        min-height: 0;
    }

    /* The canvas column: the graph, with the bottom panels under it. They sit INSIDE this column so
       they border the dock rather than running underneath it - the dock is full height, the same
       arrangement the localisation editors use (.grid-column there).
       min-height: 0 is load-bearing - without it the canvas refuses to shrink below its content and
       pushes the panels off the bottom. */

    .canvas-column {
        flex: 1;
        display: flex;
        flex-direction: column;
        min-width: 0;
        min-height: 0;
    }

    .canvas-area {
        flex: 1;
        position: relative;
        overflow: hidden;
        min-height: 0;
    }

    .canvas {
        position: absolute;
        inset: 0;
        z-index: 1;
    }

    /* Swimlanes: a screen-space canvas behind the nodes and behind the LOD canvas (see SwimlaneCanvas). */

    .swimlane-canvas {
        position: absolute;
        inset: 0;
        z-index: 0;
        pointer-events: none;
    }

    /* LOD overview: a screen-space canvas behind the nodes (z-index below .canvas), redrawn on
       pan/zoom. See the LodOverview component. */

    .lod-canvas {
        position: absolute;
        inset: 0;
        z-index: 0;
        pointer-events: none;
    }

    .status {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: var(--space-16);
        color: var(--colour-muted);
        background: var(--colour-editor-ground);
    }

    /* ── Right dock ─────────────────────────────────────────────────────── */

    ${rightDockCss}
    ${dockHeaderCss}
    ${dockBodyCss}
    ${dockOverviewCss}
    /* The minimap takes the whole foot, centred, and the canvas tools float over it in two pills
       (the maintainer's pick of the mocked placements, 2026-12-08): what is drawn behind the nodes
       on its right edge, centred, and zoom, fit and arrange on its lower-right corner. */
    .overview-mid {
        position: relative;
        display: flex;
    }

    /* A pill of icon tools over what they act on: the shared tool plate (dockChrome), placed. */
    .canvas-pill {
        position: absolute;
        z-index: 2;
        display: flex;
        align-items: center;
        gap: var(--space-2);
    }

    .canvas-pill.lanes {
        flex-direction: column;
        right: var(--space-4);
        top: 50%;
        transform: translateY(-50%);
    }

    .canvas-pill.zoom {
        right: var(--space-4);
        bottom: var(--space-6);
    }

    .canvas-pill .pill-divider {
        align-self: stretch;
        width: var(--space-1);
        margin: var(--space-2) var(--space-2);
        background: var(--colour-line-strong);
    }

    .canvas-pill .zoom-readout {
        min-width: 5ch;
        text-align: center;
        font-size: var(--font-size-smaller);
        font-variant-numeric: tabular-nums;
    }

    /* Icons inherit their button's colour (never coloured individually) and scale per context. An
       SVG glyph sits on the middle of the line beside it, as the codicon font does. The dial sizes
       its own glyphs in rotarySwitchCss. */

    .codicon {
        font-size: var(--icon-size-16);
        vertical-align: middle;
    }

    button svg,
    .section-toggle svg,
    .ro-badge svg {
        vertical-align: middle;
    }

    .resize-handle-w {
        position: absolute;
        top: 0;
        left: -3px;
        width: 6px;
        height: 100%;
        cursor: ew-resize;
        z-index: 2;
    }

    .resize-handle-w:hover,
    .resize-handle-w:active {
        background: var(--colour-sash);
    }

    /* ── Palette (dock content, Edit mode) ─────────────────────────────── */

    .palette-scroll {
        min-width: 0;
        /* A column at least as tall as the dock's content, so the search plate, its last child,
           stands at the dock's foot however little the palette holds. Narrowed to one tile the
           palette is far shorter than the dock, and a plate that followed the last tile up moved
           under the hand typing in it. */
        display: flex;
        flex-direction: column;
        min-height: 100%;
    }

    .palette-new {
        padding-bottom: var(--space-12);
        border-bottom: var(--space-1) solid var(--colour-line);
    }

    /* The .toggle variant lived here: a third hand-rolled folding heading, on a div with an
       onClick, so it could not be reached by keyboard at all. DockSection carries the cursor, the
       hover and a real button. */
    /* Colour family: just a gap between groups - no box (the tile tint is the grouping). */

    .tile-family {
        margin-bottom: var(--space-6);
    }

    /* Geometry comes from the shared dock chrome, so a palette tile is the same object as a tile in
       the localisation docks. Only the colour is this editor's own: tiles are tinted by type family,
       which is what makes the palette scannable. */

    .palette-tile {
        border-style: solid;
        border-width: var(--space-1);
        cursor: grab;
        /* For the info pill in its corner. */
        position: relative;
        /* The tile is its family's colour washed into the panel: see fadedBg. */
        ${onTint}
    }

    /* The pill in a type tile's corner: it opens the type's documentation beside the dock, and it
       is the tile's only mark - red where the engine does not run the type, yellow where nobody
       has verified it. The look is the shared info badge's; this is where it stands. */

    .palette-tile .tile-info {
        position: absolute;
        top: var(--space-2);
        right: var(--space-2);
    }

    .palette-tile .tile-info.active {
        opacity: 1;
        background: var(--colour-toolbar-hover);
    }

    ${detailsFlyoutCss}

    ${searchPlateCss}

    /* What the documentation flyout holds. Prose wraps here, unlike a card's facts, and the two
       names in its head are a type's two names, so neither is cut short while there is room. */

    .type-doc .details-body {
        font-size: var(--font-size-12);
        line-height: 1.45;
    }

    .type-doc p {
        margin: 0;
    }

    .type-doc-notes {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
    }

    .type-doc-notes li {
        display: flex;
        align-items: flex-start;
        gap: var(--space-6);
    }

    .type-doc-notes li svg {
        flex-shrink: 0;
        margin-top: var(--space-2);
    }

    .type-doc-notes .sev-warning svg {
        color: var(--colour-warning);
    }
    .type-doc-notes .sev-error svg {
        color: var(--colour-error);
    }

    .type-doc-heading {
        display: flex;
        align-items: baseline;
        gap: var(--space-6);
        padding-top: var(--space-4);
        border-top: var(--space-1) solid var(--colour-line);
        font-size: var(--font-size-11);
        color: var(--colour-muted);
    }

    .type-doc-heading .section-count {
        margin-left: auto;
    }

    .type-doc-none {
        color: var(--colour-muted);
    }

    .type-doc-params {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-8);
    }

    /* A parameter: its position, its name, what it holds, then the sentence under the three. */

    .type-doc-params li {
        display: grid;
        grid-template-columns: auto auto 1fr auto;
        align-items: baseline;
        column-gap: var(--space-6);
        row-gap: var(--space-2);
    }

    .type-doc-params .param-position {
        color: var(--colour-muted);
        font-variant-numeric: tabular-nums;
    }

    .type-doc-params .param-name {
        font-weight: 600;
    }

    .type-doc-params .param-kind {
        min-width: 0;
        color: var(--colour-muted);
        font-family: var(--font-family-code);
        font-size: var(--font-size-11);
        overflow-wrap: anywhere;
    }

    .type-doc-params .param-optional {
        color: var(--colour-muted);
        font-size: var(--font-size-11);
    }

    .type-doc-params .param-text {
        grid-column: 2 / -1;
        color: var(--colour-muted);
    }

    .palette-tile:hover {
        outline: var(--space-1) solid var(--colour-focus);
    }

    /* A palette tile is smaller than the dock's shared tile. There are two hundred type tiles and
       a type's display name is two or three short words, so the size is fitted to those names
       (--palette-tile-w and -h) and the dock shows more of them at once. The three structural
       tiles - New event, AND, OR - are the same size: they are the same kind of thing to drag,
       and at the shared size they stood one to a row above a grid of two. Where the reader has
       asked for technical names every row is taller: an identifier runs to three lines where a
       display name fits two. */

    .palette-scroll .tile-grid {
        grid-template-columns: repeat(auto-fill, var(--palette-tile-w));
        grid-auto-rows: var(--palette-tile-h);
    }

    .palette-scroll.technical-names .tile-grid {
        grid-auto-rows: var(--palette-tile-h-technical);
    }

    .palette-scroll .palette-tile {
        gap: var(--space-2);
        padding: var(--space-4);
    }

    /* Whole words. The shared tile breaks a label anywhere, which is right for a raw token and
       cuts a display name in the middle of a word; here a line breaks at a space, at the break
       opportunities a technical name is given after each underscore, and inside a word only when
       that word alone is wider than the tile. */

    .palette-scroll .palette-tile .tile-label {
        font-size: var(--font-size-11);
        overflow-wrap: break-word;
        word-break: normal;
    }

    .palette-scroll.technical-names .palette-tile .tile-label {
        -webkit-line-clamp: 3;
    }

    .palette-empty {
        font-size: var(--font-size-11);
        color: var(--colour-muted);
    }

    /* ── Minimap (dock overview) ───────────────────────────────────────── */

    .minimap-wrap {
        flex: 1;
        min-width: 0;
        display: flex;
    }

    .minimap {
        display: block;
        border: var(--space-1) solid var(--colour-line);
        border-radius: var(--radius-3);
        background: var(--colour-editor-ground);
        cursor: crosshair;
    }

    .minimap.minimap-empty {
        flex: 1;
        height: 200px;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: var(--font-size-11);
        color: var(--colour-muted);
    }

    .minimap .mm-node {
        opacity: 0.9;
    }

    .minimap .mm-region {
        opacity: 0.15;
    }

    .minimap .mm-view {
        fill: var(--colour-focus);
        fill-opacity: 0.12;
        stroke: var(--colour-focus);
        stroke-width: 1;
    }

    /* ── Simulation (storyGraph/SimDock) ───────────────────────────────── */

    /* The player's status readout, in the slot the preview's player gives its scrubber: dock-wide,
       the state at the left and the tick and clock at the right. A button when there is something
       to open or to play, a plain span when there is only the state to read. */

    .sim-status {
        display: flex;
        align-items: center;
        gap: var(--space-6);
        width: 100%;
        box-sizing: border-box;
        min-height: 28px;
        padding: var(--space-4) var(--space-8);
        border-radius: var(--radius-6);
        border: var(--space-1) solid var(--colour-line-strong);
        background: transparent;
        color: var(--colour-muted);
        font: inherit;
        font-size: var(--font-size-12);
        text-align: left;
    }

    button.sim-status {
        cursor: pointer;
    }

    button.sim-status:hover {
        background: var(--colour-toolbar-hover);
    }

    .sim-status-text {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .sim-status-time {
        flex: none;
        font-variant-numeric: tabular-nums;
    }

    .sim-status.owed {
        border-color: var(--lifecycle-armed, var(--colour-warning));
        color: var(--colour-ink);
    }

    .sim-status.halted {
        border-color: var(--colour-breakpoint);
        color: var(--colour-ink);
    }

    /* Running is the one state that has to be legible at a glance from across the dock: the
       fired colour on the border and a live dot. Paused keeps the quiet default look. */

    .sim-status.running {
        border-color: var(--lifecycle-fired, var(--colour-passed));
        color: var(--colour-ink);
    }

    /* The galaxy standing still for a battle, and a battle that has ended. */

    .sim-status.battle {
        border-color: var(--colour-focus);
        color: var(--colour-ink);
    }

    .sim-status.resolved.won {
        border-color: var(--lifecycle-fired, var(--colour-passed));
    }

    .sim-status.resolved.lost,
    .sim-status.lost {
        border-color: var(--colour-critical);
        color: var(--colour-ink);
    }

    /* What the server last refused: the reason play stopped, under the readout until the next
       state. */

    .sim-notice {
        color: var(--colour-warning);
        font-size: var(--font-size-11);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    /* The portal's picks: the flags a battle could write, chosen before it is decided unplayed. */

    .sim-picks {
        margin: var(--space-1) 0;
    }

    .sim-pick-row {
        cursor: pointer;
    }

    .sim-pick-row input[type="checkbox"] {
        margin: 0 var(--space-1) 0 0;
    }

    .sim-status-dot {
        flex: none;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--lifecycle-fired, var(--colour-passed));
        animation: sim-live 1.2s ease-in-out infinite;
    }

    @keyframes sim-live {
        0%,
        100% {
            opacity: 1;
        }
        50% {
            opacity: 0.25;
        }
    }
    @media (prefers-reduced-motion: reduce) {
        .sim-status-dot {
            animation: none;
        }
    }

    .sim-row.add {
        color: var(--colour-muted);
    }

    /* Content: inventories. A row is a button - it opens its detail beside the dock - and reads
       the name at the left and the value at the right, ellipsised, one line. */

    .sim-inventory {
        display: flex;
        flex-direction: column;
        font-size: var(--font-size-12);
    }

    .sim-group {
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
    }

    .sim-group-title {
        display: flex;
        align-items: center;
        gap: var(--space-4);
        font-size: var(--font-size-smaller);
        color: var(--colour-muted);
        padding: var(--space-2) 0 0;
    }

    .sim-row {
        display: flex;
        align-items: center;
        gap: var(--space-4);
        min-width: 0;
        width: 100%;
        padding: var(--space-2) var(--space-4);
        border: none;
        border-radius: var(--radius-3);
        background: transparent;
        color: var(--colour-ink);
        font: inherit;
        text-align: left;
        box-sizing: border-box;
    }

    button.sim-row {
        cursor: pointer;
    }

    button.sim-row:hover:not(.selected),
    .sim-row.decision:hover:not(.selected) {
        ${hoverGround}
    }

    .sim-row.selected {
        ${selectedGround}
    }

    .sim-row.gone {
        text-decoration: line-through;
        color: var(--colour-muted);
    }

    .sim-row-name {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .sim-row-value {
        flex: none;
        max-width: 45%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--colour-muted);
        font-variant-numeric: tabular-nums;
    }

    .sim-row.selected .sim-row-value {
        color: inherit;
    }

    /* A decision row is two controls: the row opens the choices, the check applies the one the
       event itself supplies. */

    .sim-row.decision {
        padding: 0;
    }

    .sim-row-main {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: var(--space-4);
        padding: var(--space-2) var(--space-4);
        border: none;
        background: transparent;
        color: inherit;
        font: inherit;
        text-align: left;
        cursor: pointer;
    }

    .sim-planet-list {
        display: flex;
        flex-direction: column;
        max-height: 180px;
        overflow-y: auto;
    }

    /* A link is dockChromeCss's .link; a fired one takes the lifecycle colour. */
    .link.fired {
        color: var(--lifecycle-fired, var(--colour-passed));
    }

    .sim-answer {
        display: inline-flex;
        align-items: center;
        gap: var(--space-4);
        justify-content: flex-start;
        width: 100%;
    }

    .sim-answer.active {
        border-color: var(--colour-focus);
    }

    .sim-chip-row {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-4);
    }

    .sim-pick {
        padding: var(--space-1) var(--space-6);
        font-size: var(--font-size-smaller);
    }

    .sim-arm-line {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-4);
        padding: var(--space-2) 0;
    }

    .sim-arm-line.satisfied {
        color: var(--lifecycle-fired, var(--colour-passed));
    }

    .sim-arm-member {
        display: inline-flex;
        align-items: center;
        gap: var(--space-4);
    }

    .sim-arm-or,
    .sim-arm-and {
        color: var(--colour-muted);
        font-size: var(--font-size-smaller);
        text-transform: uppercase;
    }

    .sim-row-value.lc-Fired {
        color: var(--lifecycle-fired, var(--colour-passed));
    }

    .sim-row-value.lc-Armed {
        color: var(--lifecycle-armed, var(--colour-warning));
    }

    .sim-row-value.lc-Disabled {
        color: var(--lifecycle-disabled, var(--colour-error));
    }

    /* Foot: the transport is the shared player - the status readout in the scrubber's slot, the
       speed one slider under it. Break on gates takes the far end of the transport row, where a
       player keeps its record button. */

    ${playerCss}
    .sim-transport .sim-break-gates {
        margin-left: auto;
    }

    /* The view toggles' plate: the canvas's top-left corner, the colour key's opposite. */

    .lens-corner {
        left: 8px;
        top: 8px;
    }

    /* Lenses. Each hides one thing; a node that is not an Event has no lifecycle class and is
       left alone by the path lens. */

    &.lens-active-only [data-testid="node"].lc-Waiting,
    &.lens-active-only [data-testid="node"].lc-Inactive,
    &.lens-active-only [data-testid="node"].lc-Disabled,
    &.lens-active-only [data-testid="connection"].flow-idle {
        opacity: 0.22;
    }

    /* Armed is not passed either: it waits for the story to reach it. Lighter than the waiting
       tier, since it is in play, but never as strong as a node the story has run through - so
       the path taken reads at a glance. */

    &.lens-active-only [data-testid="node"].lc-Armed {
        opacity: 0.6;
    }

    &.lens-hide-flow
        [data-testid="connection"].flow-active
        path:not(.glow-underlay),
    &.lens-hide-flow
        [data-testid="connection"].flow-spent
        path:not(.glow-underlay) {
        stroke: revert-layer;
        stroke-width: revert-layer;
        stroke-dasharray: revert-layer;
        animation: none;
    }

    &.lens-hide-lua [data-testid="node"].k-LuaState,
    &.lens-hide-lua [data-testid="connection"].k-LuaLink {
        display: none;
    }

    /* Trace: the problems bar's frame, its search plate on the lower right corner. The frame does
       not scroll - only its row list does - so the plate stays on the corner while the rows move. */

    .sim-trace {
        position: relative;
        overflow: hidden;
        border-top: var(--space-1) solid var(--colour-line);
        background: var(--colour-sidebar);
        flex-shrink: 0;
        font-size: var(--font-size-11);
        padding: 0 var(--space-4) var(--space-2);
    }

    /* Room past the last row, so it can be scrolled out from under the plate. */

    .sim-trace .problem-list {
        padding-bottom: calc(var(--space-24) + var(--space-16));
    }

    .sim-trace-row {
        display: grid;
        grid-template-columns:
            36px minmax(80px, 1.2fr) 70px minmax(60px, 0.8fr)
            minmax(60px, 0.8fr) 2fr;
        gap: var(--space-6);
        align-items: center;
        padding: var(--space-1) var(--space-4);
        border-radius: var(--radius-3);
        font-variant-numeric: tabular-nums;
    }

    .sim-trace-row > span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        min-width: 0;
    }

    .sim-trace-row.clickable {
        cursor: pointer;
    }

    .sim-trace-row.clickable:hover {
        ${hoverGround}
    }

    .sim-trace-row.muted {
        display: block;
        color: var(--colour-muted);
        font-style: italic;
    }

    .sim-trace-tick {
        color: var(--colour-muted);
    }

    .sim-trace-cause {
        color: var(--colour-muted);
    }

    .sim-trace-row.cause-trigger .sim-trace-node,
    .sim-trace-row.cause-prereq .sim-trace-node,
    .sim-trace-row.cause-poll .sim-trace-node,
    .sim-trace-row.cause-world .sim-trace-node,
    .sim-trace-row.cause-lua .sim-trace-node,
    .sim-trace-row.cause-manual .sim-trace-node {
        color: var(--lifecycle-fired, var(--colour-passed));
    }

    .sim-trace-row.cause-breakpoint {
        color: var(--colour-breakpoint);
    }

    .sim-trace-row.cause-ignored {
        color: var(--colour-muted);
    }

    .sim-trace-detail {
        color: var(--colour-muted);
    }

    @media (max-width: 700px) {
        .sim-trace-row {
            grid-template-columns: 36px 1fr 70px;
        }

        .sim-trace-change,
        .sim-trace-via,
        .sim-trace-detail {
            display: none;
        }
    }

    .sim-head {
        font-weight: bold;
        margin-bottom: var(--space-2);
    }

    /* ── Bottom panels (full width) ────────────────────────────────────── */

    ${problemsPanelCss}
    .bottom-panels {
        flex-shrink: 0;
        display: flex;
        flex-direction: column;
    }

    /* The trace shares the problems bar's title row, so its bar stays sticky over a long
       scrolling list. The paddings are this editor's own measured values, kept deliberately: the
       shared block carries the localisation grids' 2px/6px, and the two differ by a pixel or two
       from a calibration that was done here. */

    /* No stacking of its own: the resize handle overlaps the bar's top edge and has to win. With
       the frame a flex column and the row list the scroller, the bar no longer needs to stick. */

    .panel-bar {
        background: var(--colour-sidebar);
        padding: var(--space-1) var(--space-4) var(--space-2);
    }

    .problem-row {
        padding: var(--space-1) var(--space-4);
    }

    .problems {
        position: relative;
        overflow-y: auto;
        border-top: var(--space-1) solid var(--colour-line);
        background: var(--colour-sidebar);
        flex-shrink: 0;
        font-size: var(--font-size-12);
        padding: var(--space-2) var(--space-4);
    }

    .problem-node {
        flex-shrink: 0;
        max-width: 180px;
        color: var(--colour-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .problem-row button {
        background: transparent;
        border: none;
        color: var(--colour-muted);
        cursor: pointer;
        padding: 0 var(--space-2);
        flex-shrink: 0;
    }

    .problem-row button:hover {
        background: transparent;
        color: var(--colour-editor-ink);
    }

    /* The colour key's corner plate - bottom right, where the legend strip used to end. */

    /* The canvas's lower right corner, shared by the event filter's plate and the colour key: one
       row along the bottom edge, the key in the corner and the plate to its left, growing leftwards
       and upwards when it opens. As wide as the canvas so the open plate can take a share of it;
       the empty part of the row lets the canvas under it be dragged. */

    .canvas-foot {
        position: absolute;
        left: 8px;
        right: 8px;
        bottom: 8px;
        z-index: 2;
        display: flex;
        justify-content: flex-end;
        align-items: flex-end;
        gap: var(--space-12);
        pointer-events: none;
    }

    .canvas-foot > * {
        pointer-events: auto;
    }

    /* The note stands above the foot's plates, whatever height they take, and centred on the canvas. */
    .canvas-foot > .canvas-note {
        position: absolute;
        bottom: calc(100% + var(--space-8));
        left: 50%;
        transform: translateX(-50%);
        box-sizing: border-box;
        max-width: 100%;
        margin: 0;
        padding: var(--space-4) var(--space-12);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--colour-ink);
        background: var(--colour-panel);
        border: var(--space-1) solid var(--colour-line-strong);
        border-radius: var(--radius-6);
    }

    .canvas-foot > .key-corner {
        position: static;
        flex-shrink: 0;
    }

    /* The colour key (storyGraph/ColourKeyFlyout). One row per swatch, the swatch in a fixed-width
       cell so every label starts at the same x whether it follows a box, a stroke or a shape. */

    .colour-key .key-list {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-6);
    }

    .colour-key .key-list li {
        display: grid;
        grid-template-columns: 22px 1fr;
        align-items: center;
        column-gap: var(--space-8);
    }

    .colour-key .key-label {
        min-width: 0;
        overflow-wrap: anywhere;
    }

    /* Under its label, not beside it: a branch name can be long. */

    .colour-key .key-shared {
        grid-column: 2;
        color: var(--colour-muted);
        font-size: var(--font-size-11);
    }

    .colour-key .swatch {
        display: inline-block;
        width: 10px;
        height: 10px;
        border-radius: var(--radius-3);
        border: 2px solid;
        justify-self: center;
    }

    /* The overview draws a node as a filled rect with a stroke, so a branch swatch is one too. */

    .colour-key .branch-swatch {
        width: 14px;
        height: 10px;
        border-width: 1.5px;
    }

    /* A real stroke rather than a bordered box: the dash pattern is part of what an edge kind
       means, and a square cannot show it. */

    .colour-key .edge-swatch {
        justify-self: center;
    }

    .colour-key .shape-circle,
    .colour-key .shape-diamond {
        justify-self: center;
    }

    /* The AND/OR socket shapes, drawn rather than typed. They stand for the shapes the graph
       renders, so they are figures and not text - and the house rule keeps user-facing strings
       ASCII, which a box-drawing character is not. */

    .shape-circle,
    .shape-diamond {
        display: inline-block;
        width: 9px;
        height: 9px;
        border: 1.5px solid currentColor;
        vertical-align: -1px;
    }

    .shape-circle {
        border-radius: 50%;
    }

    .shape-diamond {
        transform: rotate(45deg);
    }
`;

const LIFECYCLES = ["Inactive", "Waiting", "Armed", "Fired", "Disabled"];

/**
 * How the faction's plot manifest registers a thread.
 *
 * Two stops and an 'any', so it is a dropdown rather than a slider - the two are not points on
 * an axis, they are the two lists a manifest keeps.
 */
const PLOT_STATES = ["Active", "Suspended"];

/**
 * The story graph of one campaign faction and scope, with its dock and its simulator: the page of
 * the standalone graph's tab, and of a Story entry in the Mod Browser.
 *
 * @param props.channel The graph's line to its host. It is the graph's for its life: the page that
 * mounts the graph hands it one channel and keeps it, and nothing here reaches the host otherwise.
 */
export function StoryGraph(props: {
    channel: StoryGraphChannel;
}): React.JSX.Element {
    const [host] = useState(() => props.channel);
    const [request] = useState(() => createRequester(host));
    /** The filter pills' pins, as the project's view state keeps them (#381). */
    const pins = useViewPinStore(request);
    const post = host.post;
    const sendSim = (method: string, args?: Record<string, unknown>): void =>
        post({ type: "sim", method, args });
    const simRequest = (
        of: Session,
        method: string,
        args?: Record<string, unknown>,
    ): void => sendSim(method, { sinceSeq: of.simLastSeq, ...(args ?? {}) });
    const containerRef = useRef<HTMLDivElement>(null);
    const editorRef = useRef<EditorHandle | null>(null);
    const filtersRef = useRef<FilterState>({ ...EMPTY_FILTERS });
    // User-driven fetches (filter changes) re-layout; edit-driven refreshes patch in place.
    const fullRenderRef = useRef(true);
    const pendingGraphRef = useRef<{
        nodes: StoryGraphNodeDto[];
        edges: StoryGraphEdgeDto[];
        layout: StoryLayoutEntryDto[];
        full: boolean;
    } | null>(null);

    const [filters, setFiltersState] = useState<FilterState>({
        ...EMPTY_FILTERS,
    });
    // What the filter box shows, ahead of what has been applied. Every applied pattern costs a server
    // request and a full rebuild, so a typed word must ask once, at the end of it (#131).
    const [nameDraft, setNameDraft] = useState("");
    const [branches, setBranches] = useState<string[]>([]);
    /** Whether a graph has said which branches the campaign has, which a branch's pin waits for. */
    const [branchesKnown, setBranchesKnown] = useState(false);
    /** Whether the graph has been taken to its pins once, which it is when it opens. */
    const pinsApplied = useRef(false);
    // The branches the graph on screen actually draws, for the colour key - not the campaign-wide
    // facet list above, which also names branches the current filter is hiding.
    const [branchEntries, setBranchEntries] = useState<BranchKeyEntry[]>([]);
    const [colourKeyOpen, setColourKeyOpen] = useState(false);
    /** The pill that opens the colour key, which is where the key opens. */
    const colourKeyPill = useRef<HTMLButtonElement | null>(null);
    const [threads, setThreads] = useState<string[]>([]);
    const [eventTypes, setEventTypes] = useState<string[]>([]);
    const [rewardTypes, setRewardTypes] = useState<string[]>([]);
    // What each type is called in words, and which of its two names the palette's tiles show. The
    // labels come with the schema, the choice is the reader's setting.
    const [eventTypeLabels, setEventTypeLabels] = useState<
        ReadonlyMap<string, string>
    >(new Map());
    const [rewardTypeLabels, setRewardTypeLabels] = useState<
        ReadonlyMap<string, string>
    >(new Map());
    const [typeNames, setTypeNames] = useState<TypeNameMode>("display");
    // The nodes' type chips follow the same names as the palette. A node reads them from the
    // session when it renders, so a change of either repaints the nodes already mounted.
    useEffect(() => {
        session.typeNames = {
            event: { mode: typeNames, labels: eventTypeLabels },
            reward: { mode: typeNames, labels: rewardTypeLabels },
        };
        editorRef.current?.repaintAllNodes();
    }, [typeNames, eventTypeLabels, rewardTypeLabels]);
    // What the schema says about each type in prose, and whose documentation is open beside the
    // palette - one at a time, like every row flyout.
    const [eventTypeDocs, setEventTypeDocs] = useState<
        ReadonlyMap<string, TypeDoc>
    >(new Map());
    const [rewardTypeDocs, setRewardTypeDocs] = useState<
        ReadonlyMap<string, TypeDoc>
    >(new Map());
    const [typeInfo, setTypeInfo] = useState<TypeInfo | null>(null);
    const [status, setStatus] = useState<string | null>(
        l10n.t("Loading story graph..."),
    );
    // True while a full rebuild's auto-arrange is in flight, so the canvas stays covered instead
    // of flashing the pre-layout node stack (every node starts at the same spot) before it settles.
    const [layouting, setLayouting] = useState(false);
    // Why the last gesture changed nothing. Not the status: that covers the graph, and a refused
    // gesture leaves the graph as it is.
    const [note, setNote] = useState<CanvasNoteText | null>(null);
    const sayNote = useCallback((text: string) => setNote({ text }), []);
    const clearNote = useCallback(() => setNote(null), []);
    const [createRequest, setCreateRequest] = useState<CreateRequest | null>(
        null,
    );
    // A reward's wire let go on empty canvas: the list of what it can reach opens where it was.
    const [rewardDrop, setRewardDrop] = useState<{
        sourceId: string;
        x: number;
        y: number;
    } | null>(null);
    const [simState, setSimState] = useState<StorySimStateDto | null>(null);
    const simRef = useRef<StorySimStateDto | null>(null);
    // Playback: step deltas are played in order on one promise chain; the transport's timer only
    // sends the next tick once the previous response has landed (inFlight), and a halt or a
    // decision stops it.
    const playQueueRef = useRef<Promise<void>>(Promise.resolve());
    const [pace, setPaceState] = useState<SimPace>(() => readPace());
    const paceRef = useRef(pace);
    const [playing, setPlaying] = useState(false);
    const playingRef = useRef(false);
    // Auto-resume: whether the last pause was the clock waiting on the author rather than the
    // reader pressing pause, and whether the state now arriving answers something - what decides
    // if play picks itself up again.
    const pausedForWaitRef = useRef(false);
    const [autoResume, setAutoResumeState] = useState(readAutoResume);
    const setAutoResume = useCallback((on: boolean) => {
        setAutoResumeState(on);
        writeAutoResume(on);
    }, []);
    // Mirror for the state routine, which outlives the render that set it.
    const autoResumeRef = useRef(autoResume);
    autoResumeRef.current = autoResume;
    // What the server last refused, shown beside the chip until the next state arrives.
    const [simNotice, setSimNotice] = useState<string | null>(null);
    // Whether this battle panel already handed the reader back to the galaxy for its outcome.
    const resolvedOnceRef = useRef(false);
    // The decision the last state hung on, so it opens once when it becomes that and not per tick.
    const hangRef = useRef<string | null>(null);
    const answeredRef = useRef(false);
    const inFlightRef = useRef<number | null>(null);
    const setPace = useCallback((next: SimPace) => {
        paceRef.current = next;
        setPaceState(next);
        writePace(next);
    }, []);
    const setPlayingBoth = useCallback((next: boolean) => {
        playingRef.current = next;
        setPlaying(next);
    }, []);
    const [mode, setMode] = useState<EditorMode>("view");
    // Which modes the flags permit. Both default off, matching the extension's own fallbacks, so a
    // panel that somehow never receives the message stays read-only rather than offering modes whose
    // every request the server would reject. View is implied - the panel wouldn't open without it.
    const [availableModes, setAvailableModes] = useState<{
        edit: boolean;
        simulate: boolean;
    }>({ edit: false, simulate: false });
    /** Why Edit is disabled for the graph on screen, or null when it can be entered. */
    const [editBlockedBy, setEditBlockedBy] = useState<string | null>(null);
    const [problems, setProblems] = useState<StoryDiagnosticDto[]>([]);

    /**
     * The nodes the graph currently holds, for narrowing the problems table to them.
     *
     * The graph is filtered on the SERVER - a filtered-out event is not in the response at all -
     * while diagnostics are computed for the whole campaign, so without this the table reports
     * findings about nodes that are not on screen. Null until the first graph arrives: filtering
     * against a set nobody has filled would empty the table for reasons that have nothing to do
     * with the filter.
     */
    const [graphNodeIds, setGraphNodeIds] = useState<Set<string> | null>(null);
    /**
     * A problem jump waiting for the graph that can show it (#129).
     *
     * Clicking a problem outside the current filter has to drop the filter and re-fetch before the
     * node exists to centre on, so the id is parked here and {@link runSetGraph} spends it once the
     * new graph has settled.
     */
    const pendingJumpRef = useRef<string | null>(null);

    /** The reader has asked to see the findings the view filter holds back. */
    const [showAllProblems, setShowAllProblems] = useState(false);
    const [showProblems, setShowProblems] = useState(false);
    const [showTrace, setShowTrace] = useState(true);
    const [simSteps, setSimSteps] = useState<StorySimStepDto[]>([]);
    // Mirrors for the paint after a graph rebuild, which runs from a promise chain rather than a
    // render: the accumulated trace and the overlay routine itself.
    const simStepsRef = useRef<StorySimStepDto[]>([]);
    const applySimOverlayRef = useRef<
        ((state: StorySimStateDto | null, replay?: boolean) => void) | null
    >(null);
    // What the simulation's detail dialog shows, and which lenses the canvas wears.
    const [simSelection, setSimSelection] = useState<SimSelection | null>(null);
    // Mirror for the overlay routine, which decides whether a wait already has its decision open.
    const simSelectionRef = useRef<SimSelection | null>(null);
    simSelectionRef.current = simSelection;
    const [simLenses, setSimLensesState] = useState<SimLenses>(() =>
        readLenses(),
    );
    const setSimLenses = useCallback((next: SimLenses) => {
        setSimLensesState(next);
        writeLenses(next);
    }, []);
    const simLensesRef = useRef(simLenses);
    simLensesRef.current = simLenses;
    // The overview honours the lenses too, so a zoom across the LOD threshold changes nothing.
    useEffect(() => {
        editorRef.current?.setSimLenses(simLenses);
    }, [simLenses]);
    // The graph as the server sent it, for the event dialog's arming lines and the trace's node names.
    // Refs rather than state: the graph changes rarely and the canvas already re-renders on it.
    const simGraphRef = useRef<{
        nodes: StoryGraphNodeDto[];
        edges: StoryGraphEdgeDto[];
    }>({ nodes: [], edges: [] });
    const [simGraphVersion, setSimGraphVersion] = useState(0);
    const labelOf = useCallback(
        (id: string): string | undefined =>
            simGraphRef.current.nodes.find((n) => n.id === id)?.label,
        [],
    );
    // Whether the current (possibly staged) state has been validated since it last changed.
    const [validated, setValidated] = useState(false);
    // Swimlane overlays, toggled independently (persisted per-workspace via WorkspaceSettings).
    const [showThreadLanes, setShowThreadLanes] = useState(false);
    const [showChapterLanes, setShowChapterLanes] = useState(false);
    // The dotted grid behind the nodes: the person's choice, on until turned off.
    const [showGrid, setShowGrid] = useState(true);
    /**
     * The battle this panel shows, or null at the galactic level. Told by the extension with every
     * graph, since the panel is one scope for its whole life; it decides what a thread lane means.
     */
    const [scope, setScope] = useState<string | null>(null);
    /**
     * Whether the last graph has finished mounting. A centre request that arrives mid-build parks
     * in {@link pendingJumpRef} for {@link runSetGraph} to spend; one that arrives after can go
     * straight to the editor.
     */
    const graphSettledRef = useRef(true);
    // Count of unsaved staged edits - drives the Save button's enabled/dirty state.
    const [pendingCount, setPendingCount] = useState(0);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        session.mode = mode;
        editorRef.current?.refreshMode();
    }, [mode]);

    const saveEdits = useCallback(() => {
        if (!session.hasPendingChanges()) {
            return;
        }
        setSaving(true);
        post({
            type: "saveBatch",
            commands: [...session.pendingCommands],
        });
    }, []);

    // Drops what is staged and stays in Edit: the graph is read again, which shows what is saved.
    const discardEdits = useCallback(() => {
        void requestDiscard(host, session.pendingCommands.length).then(
            (confirmed) => {
                if (!confirmed) {
                    return;
                }
                session.clearPending();
                post({ type: "fetch", filters: filtersRef.current });
            },
        );
    }, []);

    const validateEdits = useCallback(() => {
        post({
            type: "validateBatch",
            commands: [...session.pendingCommands],
        });
    }, []);

    // When a Save is triggered by leaving Edit with unsaved changes, the mode switch waits for the
    // save to land (View/Simulate must run against committed text) - this holds the target mode.
    const pendingModeAfterSave = useRef<EditorMode | null>(null);

    const doSwitchMode = useCallback((next: EditorMode) => {
        setMode(next);
        if (next === "simulate") {
            setShowTrace(true); // re-show the trace each time simulation is entered
            if (!simRef.current?.running) {
                session.simLastSeq = 0;
                sendSim("start");
            }
        } else if (simRef.current?.running) {
            setPlayingBoth(false);
            setSimSelection(null);
            sendSim("stop");
        }
        if (next !== "edit") {
            setCreateRequest(null);
        }
    }, []);

    const switchMode = useCallback(
        (next: EditorMode) => {
            // A disabled mode is not offered by the switch, but guard here too - this is the single
            // funnel every mode change goes through, including the centre-button cycle.
            if (
                (next === "edit" &&
                    (!availableModes.edit || editBlockedBy !== null)) ||
                (next === "simulate" && !availableModes.simulate)
            ) {
                return;
            }
            // Leaving Edit with unsaved staged changes → ask (the panel shows the modal and replies with
            // 'dirtyExitChoice'); the switch happens then. Simulate/View therefore run on committed text.
            if (
                mode === "edit" &&
                next !== "edit" &&
                session.hasPendingChanges()
            ) {
                post({ type: "confirmDirtyExit", next });
                return;
            }
            doSwitchMode(next);
        },
        [mode, doSwitchMode, availableModes, editBlockedBy],
    );

    const onCanvasDragOver = useCallback(
        (e: DragEvent): void => {
            if (mode !== "edit") {
                return;
            }
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
        },
        [mode],
    );

    /**
     * Creates a new event node directly on the canvas (no toolbar form): a unique default name in
     * the nearest thread, at `position`, optionally pre-typed. Everything about it - the name,
     * Branch/Perpetual/Dialog, and trigger/reward types (dropped on) - is then editable in the node
     * body. The name is auto so the user can just drop and rename in place.
     */
    const createEventAt = useCallback(
        (
            position: { x: number; y: number },
            eventType: string | null,
        ): void => {
            const handle = editorRef.current;
            if (!handle) {
                return;
            }
            const thread = handle.nearestEventThread(position, threads);
            if (!thread) {
                sayNote(
                    l10n.t(
                        "This campaign has no thread file to add events to - create a thread first.",
                    ),
                );
                return;
            }
            // The landing thread is picked by proximity, so a drop near a referenced project's events
            // lands in a file this workspace cannot write. Say so here rather than at Save.
            const owner = session.threadReadOnlyOwner(thread);
            if (owner) {
                sayNote(
                    l10n.t(
                        "{0}. Drop the event beside this project's own events.",
                        readOnlyMessage(owner),
                    ),
                );
                return;
            }
            const name = newEventName(handle.eventLabels());
            handle.presetPosition(thread, name, position);
            // Open the new node's rename box as soon as it materialises - drop then type the name.
            session.pendingAutoRename.add(autoRenameKey(thread, name));
            sendCommand(session, {
                kind: "createEvent",
                threadUri: thread,
                newName: name,
                eventType: eventType || null,
            });
        },
        [sayNote, threads],
    );

    const closeRewardDrop = useCallback(() => setRewardDrop(null), []);

    /**
     * Creates what a reward's list offers as New, where the wire was let go. The event lands in the
     * reward's own plot file, which a same-file reward needs and which the reward's author owns.
     */
    const createForReward = useCallback(
        (
            source: StoryGraphNodeDto,
            target: NewTarget,
            at: { x: number; y: number },
        ): void => {
            const handle = editorRef.current;
            const thread = source.threadUri;
            if (!handle || !thread) {
                return;
            }
            const position = handle.toGraphPosition(at.x, at.y);
            if (target.kind === "battle") {
                setCreateRequest({
                    category: "tactical",
                    type: null,
                    position,
                    reward: {
                        sourceId: source.id,
                        position: target.position,
                        threadUri: thread,
                    },
                });
                return;
            }
            if (target.kind === "flagReader") {
                if (!target.flag) {
                    return;
                }
                const flagSlot = (
                    session.eventTypeParams.get(target.eventType) ?? []
                ).find((p) => p.referenceType === "StoryFlag");
                const name = newEventName(handle.eventLabels());
                handle.presetPosition(thread, name, position);
                session.pendingAutoRename.add(autoRenameKey(thread, name));
                sendCommand(session, {
                    kind: "createEvent",
                    threadUri: thread,
                    newName: name,
                    eventType: target.eventType,
                    eventParams: [
                        {
                            position: flagSlot?.position ?? 0,
                            value: target.flag,
                        },
                    ],
                });
                return;
            }
            handle.presetPosition(thread, target.name, position);
            sendCommand(session, {
                kind: "createEvent",
                threadUri: thread,
                newName: target.name,
                eventType: null,
            });
            handle.linkReward(source.id, target.position, target.name);
        },
        // The session is created once with the page and never replaced.
        [],
    );

    const onCanvasDrop = useCallback(
        (e: DragEvent): void => {
            if (mode !== "edit") {
                return;
            }
            const raw = e.dataTransfer.getData(PALETTE_DRAG_MIME);
            if (!raw) {
                return;
            }
            e.preventDefault();
            const drag = JSON.parse(raw) as PaletteDrag;
            // Types attach by dropping onto a node (data-node-id lookup, not geometry) - and only
            // into an EMPTY slot: types are immutable, an occupied slot must be cleared (✕) first.
            const targetId =
                e.target instanceof HTMLElement
                    ? (e.target
                          .closest("[data-node-id]")
                          ?.getAttribute("data-node-id") ?? null)
                    : null;
            const target = targetId
                ? editorRef.current?.getEventNode(targetId)
                : null;
            if (drag.category === "reward") {
                // Dropped on blank canvas or a virtual node it's a no-op, not a create form.
                if (target && drag.type && !target.rewardType) {
                    sendCommand(session, {
                        kind: "setRewardType",
                        threadUri: target.threadUri,
                        eventName: target.eventName,
                        value: drag.type,
                    });
                }
                return;
            }
            if (drag.category === "trigger" && target) {
                // Tactical triggers need their manifest-file form - no drop-on-node shortcut for them.
                if (
                    drag.type &&
                    !target.eventType &&
                    !TACTICAL_EVENT_TYPES.has(drag.type)
                ) {
                    sendCommand(session, {
                        kind: "setEventType",
                        threadUri: target.threadUri,
                        eventName: target.eventName,
                        value: drag.type,
                    });
                }
                return;
            }
            if (
                drag.category === "andJunction" ||
                drag.category === "orJunction"
            ) {
                // Local-only - no server command, no create form. Wiring it up is itself the gesture.
                const position =
                    editorRef.current?.toGraphPosition(e.clientX, e.clientY) ??
                    null;
                if (position) {
                    editorRef.current?.createStagingJunction(
                        position,
                        drag.category === "orJunction" ? "or" : "and",
                    );
                }
                return;
            }
            const position =
                editorRef.current?.toGraphPosition(e.clientX, e.clientY) ??
                null;
            if (!position) {
                return;
            }
            // Land/space tactical triggers still need the dedicated manifest-file form (their plot
            // file is mandatory and can't be filled in-node later); everything else drops as an
            // editable node straight onto the canvas - no toolbar form.
            if (drag.type && TACTICAL_EVENT_TYPES.has(drag.type)) {
                setCreateRequest({ ...drag, category: "tactical", position });
                return;
            }
            createEventAt(
                position,
                drag.category === "trigger" ? drag.type : null,
            );
        },
        [mode, createEventAt],
    );

    /**
     * A fresh state from the server. `replay` plays the delta steps before painting the final
     * state; a re-render of the graph passes false and only repaints, since those steps were
     * played already.
     */
    const applySimOverlay = useCallback(
        (state: StorySimStateDto | null, replay = true) => {
            simRef.current = state;
            setSimState(state);
            inFlightRef.current = null;
            setSimNotice(null);
            // A battle that has resolved takes no more ticks: play stops here rather than being
            // refused once per interval - and the moment the outcome lands, the galaxy takes the
            // reader back on the event the story goes on from, as the game returns to the galactic map.
            if (state?.outcome) {
                setPlayingBoth(false);
                if (state.scope && !resolvedOnceRef.current) {
                    resolvedOnceRef.current = true;
                    const target = galacticReturnNode(
                        simGraphRef.current.nodes,
                        simGraphRef.current.edges,
                        state.outcome,
                    );
                    if (target) {
                        post({
                            type: "revealScope",
                            nodeId: target,
                        });
                    }
                }
            } else {
                resolvedOnceRef.current = false;
            }
            const handle = editorRef.current;
            if (!state?.running) {
                session.simLastSeq = 0;
                setPlayingBoth(false);
                setSimSteps([]);
                simStepsRef.current = [];
                setSimSelection(null);
                handle?.resetSimVisuals();
                handle?.applyLifecycles(null);
                handle?.applyFireCounts(null);
                handle?.applyBattles(null);
                return;
            }
            const lifecycles = new Map(
                state.nodes.map((n) => [n.nodeId, n.lifecycle]),
            );
            const fireCounts = new Map(
                state.nodes.map((n) => [n.nodeId, n.fireCount]),
            );
            const nodeStates = new Map(state.nodes.map((n) => [n.nodeId, n]));
            const breakpoints = new Set(state.breakpoints);
            // Every state, not only a rebuild: the lens effect can run before the editor exists, and
            // the overview must dim from the first state on. Measured: without this the zoomed-out
            // view drew every unreached event at full strength while the detail view greyed it.
            handle?.setSimLenses(simLensesRef.current);
            // Play pauses itself only where the clock cannot go on: a breakpoint, or nothing left for
            // the clock alone to change. Not on a new decision - on a real campaign one arms nearly
            // every tick (measured on Underworld: play stopped after each tick and read as broken),
            // and stopping there is what run-to-decision is for.
            const waiting =
                state.interventions.length > 0 &&
                (state.clockPending ?? 1) === 0;
            // The decision the story hangs on (simModel.hangingDecision): a pending or starting battle
            // whatever the clock still owes, else - once the clock has nothing left - the decision
            // armed last. It opens beside the dock with its node in view the moment it becomes that
            // decision, and not again while it stays so: a dialog the reader closed stays closed until
            // the story hangs on something else.
            // A decision's dialog closes once the decision is answered - by its own answer, or by a
            // battle's outcome landing - rather than staying up with nothing left to answer.
            if (
                simSelectionRef.current &&
                selectionAnswered(simSelectionRef.current, state)
            ) {
                setSimSelection(null);
            }
            const battleDecision = state.interventions.find(
                (i) => i.kind === "battle",
            );
            const hang =
                battleDecision ??
                (waiting
                    ? hangingDecision(state.interventions, simStepsRef.current)
                    : null);
            const hangId = hang?.nodeId ?? null;
            if (hangId && hangId !== hangRef.current) {
                const current = simSelectionRef.current;
                if (!(
                    current?.kind === "decision" && current.nodeId === hangId
                )) {
                    setSimSelection({ kind: "decision", nodeId: hangId });
                    editorRef.current?.centerNode(hangId);
                }
            }
            hangRef.current = hangId;
            if (state.haltedAt || waiting) {
                // Remember that it was the wait, not the reader, that stopped play: an answer resumes it.
                if (playingRef.current && !state.haltedAt) {
                    pausedForWaitRef.current = true;
                }
                setPlayingBoth(false);
            } else if (
                answeredRef.current &&
                shouldResumeAfterAnswer({
                    autoResume: autoResumeRef.current,
                    pausedForWait: pausedForWaitRef.current,
                    stillWaiting: waiting,
                    halted: !!state.haltedAt,
                })
            ) {
                pausedForWaitRef.current = false;
                setPlayingBoth(true);
            }
            answeredRef.current = false;
            if (!handle) {
                session.simLastSeq = state.totalSteps;
                return;
            }
            // The battles' standing is the galactic session's word, whole every time.
            handle.applyBattles(state.battles ?? null);
            if (!replay) {
                // The graph was rebuilt under the simulation: paint everything the server's state says,
                // paths taken included, from the whole trace seen so far.
                handle.setSimLenses(simLensesRef.current);
                handle.applyLifecycles(lifecycles);
                handle.applyFireCounts(fireCounts);
                handle.applySimMarks(nodeStates, breakpoints);
                handle.applyFlow(simStepsRef.current);
                return;
            }
            // A rewind (seek, restart) hands back the trace from the top: repaint from nothing.
            const rewind =
                state.totalSteps < session.simLastSeq ||
                state.steps.some((s) => s.seq < session.simLastSeq);
            const fresh = session.simLastSeq === 0;
            const delta = rewind
                ? state.steps
                : state.steps.filter((s) => s.seq >= session.simLastSeq);
            session.simLastSeq = state.totalSteps;
            // The trace panel shows the whole record; each response carries only the steps after the
            // last one played, so they accumulate here and a rewind starts the record over.
            setSimSteps((prev) => {
                const next =
                    rewind || fresh ? [...state.steps] : [...prev, ...delta];
                simStepsRef.current = next;
                return next;
            });
            const tickMs =
                fresh || rewind || prefersReducedMotion()
                    ? 0
                    : Math.min(600, paceIntervalMs(paceRef.current) * 0.6);
            playQueueRef.current = playQueueRef.current
                .then(() => {
                    if (rewind) {
                        handle.resetSimVisuals();
                    }
                    return handle.playSimSteps(delta, tickMs);
                })
                .then(() => {
                    // The state is authoritative; playback only staged the way there.
                    handle.applyLifecycles(lifecycles);
                    handle.applyFireCounts(fireCounts);
                    handle.applySimMarks(nodeStates, breakpoints);
                })
                .catch(() => undefined);
        },
        [],
    );
    applySimOverlayRef.current = applySimOverlay;

    // The transport timer: while playing in pulse or custom pace, request one tick per interval,
    // never more than one in flight. A response that never comes (an error dialog took it)
    // releases the slot after a few seconds so the timer cannot wedge.
    useEffect(() => {
        if (!playing || pace.mode === "step") {
            return;
        }
        const requestTick = (): void => {
            const now = Date.now();
            if (
                inFlightRef.current !== null &&
                now - inFlightRef.current < 5000
            ) {
                return;
            }
            inFlightRef.current = now;
            simRequest(session, "tick", { count: 1 });
        };
        requestTick();
        const id = setInterval(requestTick, paceIntervalMs(pace));
        return () => clearInterval(id);
    }, [playing, pace]);

    // Every request the dock can make. Built once: the callbacks read refs, so a re-render of the
    // dock never has to wait for a new object.
    const simActions = useMemo<SimActions>(
        () => ({
            playPause: () => {
                if (paceRef.current.mode === "step") {
                    simRequest(session, "tick", { count: 1 });
                    return;
                }
                setPlayingBoth(!playingRef.current);
            },
            tick: () => {
                setPlayingBoth(false);
                simRequest(session, "tick", { count: 1 });
            },
            back: () => {
                setPlayingBoth(false);
                const tick = simRef.current?.tick ?? 0;
                if (tick > 0) {
                    sendSim("seek", { tick: tick - 1 });
                }
            },
            restart: () => {
                setPlayingBoth(false);
                sendSim("seek", { tick: 0 });
            },
            runToDecision: () => {
                setPlayingBoth(false);
                simRequest(session, "runToDecision");
            },
            satisfy: (nodeId) => {
                answeredRef.current = true;
                simRequest(session, "satisfyTrigger", { nodeId });
            },
            // Ruling a listener out answers the wait as much as firing it does; reconsidering does not.
            ruleOut: (nodeId, ruledOut) => {
                if (ruledOut) {
                    answeredRef.current = true;
                }
                simRequest(session, "ruleOut", { nodeId, ruledOut });
            },
            world: (change) => {
                answeredRef.current = true;
                simRequest(session, "world", { change });
            },
            // The battle's own panel, straight into Simulation when the reader is entering it; the
            // resolution names the battle, and the answer is this panel's own scope.
            openBattle: (battleKey, label, simulate) =>
                post({
                    type: "openScope",
                    scope: battleKey,
                    label,
                    simulate,
                }),
            resolveBattle: (battleKey, won, picks) => {
                answeredRef.current = true;
                simRequest(session, "resolveBattle", {
                    battle: battleKey,
                    won,
                    flags: picks?.length ? [...picks] : undefined,
                });
            },
            retryBattle: (battleKey) => {
                simRequest(session, "retryBattle", { battle: battleKey });
            },
            luaNotify: (id) => {
                answeredRef.current = true;
                simRequest(session, "luaNotify", { id });
            },
            setFlag: (flag, value) => {
                answeredRef.current = true;
                simRequest(session, "setFlag", { flag, value });
            },
            setBreakpoints: (nodeIds, onConditionalGates) =>
                sendSim("breakpoints", { nodeIds, onConditionalGates }),
            setMediaCompletes: (on) =>
                sendSim("options", { assumeMediaCompletes: on }),
            centerNode: (nodeId) => editorRef.current?.centerNode(nodeId),
            copy: (text) => post({ type: "copy", text }),
        }),
        [],
    );

    const fetchGraph = useCallback((next: FilterState) => {
        filtersRef.current = next;
        // Node bodies render through rete's portal pipeline, where App state is out of reach, so the
        // active filter reaches their menus through the session, as the mode does.
        session.reachable = {
            from: next.reachableFrom,
            direction: next.reachableDirection,
        };
        setFiltersState(next);
        fullRenderRef.current = true;
        post({ type: "fetch", filters: next });
    }, []);

    /** Runs setGraph, keeping the canvas covered for the duration of a full rebuild's auto-arrange. */
    const runSetGraph = useCallback(
        (
            handle: EditorHandle,
            g: {
                nodes: StoryGraphNodeDto[];
                edges: StoryGraphEdgeDto[];
                layout: StoryLayoutEntryDto[];
                full: boolean;
            },
        ) => {
            if (g.full) {
                setLayouting(true);
            }
            graphSettledRef.current = false;
            // Re-apply staged edits once the (re)built graph settles, so a reconcile never reverts them.
            const done = handle
                .setGraph(g.nodes, g.edges, g.layout, g.full)
                .then(() => session.reapplyStaged())
                .then(() => {
                    // A running simulation is painted over the settled graph, not over the one that
                    // was there when its last state arrived - a filter or relayout replaces the nodes.
                    if (simRef.current?.running) {
                        applySimOverlayRef.current?.(simRef.current, false);
                    }
                })
                .then(() => {
                    graphSettledRef.current = true;
                    // A jump parked by a problem click or a portal, now that its node is mounted and
                    // centreable.
                    const queued = pendingJumpRef.current;
                    if (queued === null) {
                        return;
                    }
                    pendingJumpRef.current = null;
                    handle.centerNode(queued);
                });
            if (g.full) {
                void done.finally(() => setLayouting(false));
            }
        },
        [],
    );

    const applyGraph = useCallback(
        (
            nodes: StoryGraphNodeDto[],
            edges: StoryGraphEdgeDto[],
            layout: StoryLayoutEntryDto[],
            full: boolean,
            facets: { branches?: string[]; threads?: string[] } = {},
        ) => {
            // Both lists describe the campaign, not this filtered result - see facetList. The thread
            // list is not a filter, it backs the picker for placing a NEW event, which likewise has to
            // be able to target a thread the current filter is hiding.
            setBranches(
                facetList(
                    facets.branches,
                    nodes.map((n) => n.branch),
                    filtersRef.current.branch,
                ),
            );
            setBranchesKnown(true);
            setThreads(
                facetList(
                    facets.threads,
                    nodes.map((n) => n.threadUri),
                    "",
                ),
            );
            // A graph with nothing of this project's own in it cannot be edited at all, and the switch
            // has to say so BEFORE anything is dragged onto the canvas - disabling the fields on each
            // node still leaves the canvas taking drops.
            setEditBlockedBy(editModeBlockedBy(nodes));
            if (!nodes.length) {
                setStatus(l10n.t("No events match the current filters."));
                return;
            }
            setStatus(null);
            const handle = editorRef.current;
            if (handle) {
                pendingGraphRef.current = null;
                runSetGraph(handle, { nodes, edges, layout, full });
            } else {
                pendingGraphRef.current = { nodes, edges, layout, full };
            }
        },
        [runSetGraph],
    );

    useEffect(() => {
        const onMessage = (data: unknown): void => {
            const msg = data as StoryGraphToWebview;
            switch (msg.type) {
                case "schema": {
                    session.typeNotes.clear();
                    for (const [name, notes] of Object.entries(
                        (msg.typeNotes as
                            Record<string, StoryNote[]> | undefined) ?? {},
                    )) {
                        session.typeNotes.set(name, notes);
                    }
                    setEventTypes(
                        (msg.eventTypes as string[] | undefined) ?? [],
                    );
                    setRewardTypes(
                        (msg.rewardTypes as string[] | undefined) ?? [],
                    );
                    setEventTypeLabels(
                        new Map(
                            Object.entries(
                                (msg.eventTypeLabels as
                                    Record<string, string> | undefined) ?? {},
                            ),
                        ),
                    );
                    setRewardTypeLabels(
                        new Map(
                            Object.entries(
                                (msg.rewardTypeLabels as
                                    Record<string, string> | undefined) ?? {},
                            ),
                        ),
                    );
                    setEventTypeDocs(
                        new Map(
                            Object.entries(
                                (msg.eventTypeDocs as
                                    Record<string, TypeDoc> | undefined) ?? {},
                            ),
                        ),
                    );
                    setRewardTypeDocs(
                        new Map(
                            Object.entries(
                                (msg.rewardTypeDocs as
                                    Record<string, TypeDoc> | undefined) ?? {},
                            ),
                        ),
                    );
                    // EventNodeView is rendered by rete's own portal pipeline, not as an App
                    // child, so it can't receive these as React props - they are kept on the
                    // session (eventTypeParams, rewardTypeParams) for that reason.
                    session.eventTypeParams.clear();
                    for (const [name, params] of Object.entries(
                        (msg.eventTypeParams as
                            | Record<string, StoryParamSchemaDto[]>
                            | undefined) ?? {},
                    )) {
                        session.eventTypeParams.set(name, params);
                    }
                    session.rewardTypeParams.clear();
                    for (const [name, params] of Object.entries(
                        (msg.rewardTypeParams as
                            | Record<string, StoryParamSchemaDto[]>
                            | undefined) ?? {},
                    )) {
                        session.rewardTypeParams.set(name, params);
                    }
                    editorRef.current?.refreshMode(); // param schema changed → row counts may have too
                    break;
                }
                case "graph": {
                    // A preview (staged structural change) always patches in place - never re-layout,
                    // so the viewport and node positions stay put - and must not consume a pending
                    // full render queued by a real fetch/filter change.
                    const full = msg.preview ? false : fullRenderRef.current;
                    if (!msg.preview) {
                        fullRenderRef.current = false;
                    }
                    const graphNodes =
                        (msg.nodes as StoryGraphNodeDto[] | undefined) ?? [];
                    setScope(
                        typeof msg.scope === "string" && msg.scope
                            ? msg.scope
                            : null,
                    );
                    // Big campaigns render hundreds of full form nodes - collapse the Trigger and
                    // Reward sections by default past a threshold so first paint (and every later
                    // measure) touches far less DOM. Only seeds nodes with no explicit choice yet,
                    // so a user's expand/collapse persists across refreshes. Must run BEFORE the
                    // graph is applied - buildFull reads collapse state when it measures heights.
                    if (graphNodes.length > LARGE_GRAPH_NODE_COUNT) {
                        for (const dto of graphNodes) {
                            if (dto.kind === "Event") {
                                session.foldByDefault(dto.id);
                            }
                        }
                    }
                    setGraphNodeIds(new Set(graphNodes.map((n) => n.id)));
                    simGraphRef.current = {
                        nodes: graphNodes,
                        edges:
                            (msg.edges as StoryGraphEdgeDto[] | undefined) ??
                            [],
                    };
                    setSimGraphVersion((v) => v + 1);
                    // The stored corners, before the graph is applied: the build hands each
                    // connection its own as it creates it.
                    session.takeWaypoints(
                        (msg.waypoints as StoryLayoutEdgeDto[] | undefined) ??
                            [],
                        (msg.edges as StoryGraphEdgeDto[] | undefined) ?? [],
                        !msg.preview,
                    );
                    // Colours follow the CAMPAIGN's branches, so a filter leaves them alone. Set
                    // before the graph is applied: the build reads the assignment as it goes.
                    const campaignBranches = facetList(
                        msg.branches as string[] | undefined,
                        graphNodes.map((n) => n.branch),
                        filtersRef.current.branch,
                    );
                    const coloursMoved =
                        campaignBranches.join("\n") !==
                        session.branchColourList.join("\n");
                    if (coloursMoved) {
                        session.branchColourList = campaignBranches;
                        session.branchColourOf =
                            branchColours(campaignBranches);
                    }
                    setBranchEntries(
                        branchKey(graphNodes, session.branchColourOf),
                    );
                    applyGraph(
                        graphNodes,
                        (msg.edges as StoryGraphEdgeDto[] | undefined) ?? [],
                        (msg.layout as StoryLayoutEntryDto[] | undefined) ?? [],
                        full,
                        {
                            branches: msg.branches as string[] | undefined,
                            threads: msg.threads as string[] | undefined,
                        },
                    );
                    // A full build repaints everything anyway; a patch keeps nodes that were
                    // rendered in the old slots.
                    if (coloursMoved && !full) {
                        editorRef.current?.repaintBranchColours();
                    }
                    // A running simulation keeps painting its lifecycles over fresh renders.
                    if (simRef.current?.running) {
                        applySimOverlay(simRef.current, false);
                    }
                    break;
                }
                case "simState":
                    applySimOverlay(
                        (msg.state as StorySimStateDto | null) ?? null,
                    );
                    break;
                case "simError":
                    // The server refused the command: the slot is free, play stops - the next
                    // tick would be refused the same way - and the dock says why until the next
                    // state arrives.
                    inFlightRef.current = null;
                    setPlayingBoth(false);
                    setSimNotice(String(msg.message ?? ""));
                    break;
                case "simChanged":
                    simRequest(session, "getState");
                    break;
                case "enterMode":
                    // A battle entered from the galactic simulation opens into its own session.
                    if (
                        msg.mode === "simulate" ||
                        msg.mode === "edit" ||
                        msg.mode === "view"
                    ) {
                        doSwitchMode(msg.mode);
                    }
                    break;
                case "centerNode": {
                    // A portal's landing spot. Outside the current filter the node was never sent,
                    // so the filter goes and the jump waits for the fuller graph; mid-build it waits
                    // for the nodes to mount; otherwise it goes straight to the editor.
                    const id = String(msg.nodeId ?? "");
                    if (!id) {
                        break;
                    }
                    const inView = new Set(
                        simGraphRef.current.nodes.map((n) => n.id),
                    );
                    if (resolveProblemJump(id, inView) === "unfilter") {
                        pendingJumpRef.current = id;
                        setNameDraft("");
                        fetchGraph({ ...EMPTY_FILTERS });
                    } else if (!graphSettledRef.current) {
                        pendingJumpRef.current = id;
                    } else {
                        editorRef.current?.centerNode(id);
                    }
                    break;
                }
                case "diagnostics": {
                    const diags =
                        (msg.diagnostics as StoryDiagnosticDto[] | undefined) ??
                        [];
                    // Repaint only the nodes whose marker set actually changed (union of before
                    // and after), not every node - a whole-graph refreshMode() here was a real
                    // hitch on large campaigns.
                    const affected = new Set<string>(
                        session.nodeDiagnostics.keys(),
                    );
                    session.nodeDiagnostics.clear();
                    for (const d of diags) {
                        if (!d.nodeId) {
                            continue;
                        }
                        const list =
                            session.nodeDiagnostics.get(d.nodeId) ?? [];
                        list.push(d);
                        session.nodeDiagnostics.set(d.nodeId, list);
                        affected.add(d.nodeId);
                    }
                    setProblems(diags);
                    setValidated(true); // a validation run just completed
                    // Validate is the only source of diagnostics now - auto-open the bottom panel
                    // when there's something to show (clean run just greens the Validate button).
                    setShowProblems(diags.length > 0);
                    editorRef.current?.repaintNodes(affected);
                    break;
                }
                case "invalidate":
                    post({
                        type: "fetch",
                        filters: filtersRef.current,
                    });
                    break;
                case "workspaceSettings":
                    setShowThreadLanes(msg.showThreadLanes === true);
                    setShowChapterLanes(msg.showChapterLanes === true);
                    break;
                case "canvasView":
                    setShowGrid(msg.grid !== false);
                    break;
                case "availableModes":
                    setAvailableModes({
                        edit: msg.edit === true,
                        simulate: msg.simulate === true,
                    });
                    break;
                case "typeNames":
                    setTypeNames(typeNameMode(msg.mode));
                    break;
                case "confirmStageResult":
                    if (msg.proceed) {
                        session.stage(msg.payload as Record<string, unknown>);
                    }
                    break;
                case "saveResult":
                    setSaving(false);
                    // Success clears the queue; the server's storyGraphChanged then reconciles the
                    // graph to committed truth. Failure keeps the queue - the panel surfaced the
                    // error and named the offending change, so the user can fix and re-save.
                    if (msg.success) {
                        session.clearPending();
                        // A successful save returns to View mode (a dirty-exit save targets whatever
                        // mode the user was switching to - View or Simulate).
                        doSwitchMode(pendingModeAfterSave.current ?? "view");
                        pendingModeAfterSave.current = null;
                    } else {
                        pendingModeAfterSave.current = null; // save failed → stay in Edit to fix it
                    }
                    break;
                case "dirtyExitChoice": {
                    const next = msg.next as EditorMode;
                    if (msg.choice === "save") {
                        pendingModeAfterSave.current = next; // switch once the save lands
                        saveEdits();
                    } else if (msg.choice === "discard") {
                        session.clearPending();
                        // Staged edits were local-only - re-fetch to drop them and show committed state.
                        post({
                            type: "fetch",
                            filters: filtersRef.current,
                        });
                        doSwitchMode(next);
                    }
                    // 'cancel' → stay in Edit with the queue intact
                    break;
                }
                case "error":
                    setStatus(l10n.t("Warning: {0}", String(msg.message)));
                    break;
            }
        };
        const stop = host.listen(onMessage);
        post({ type: "ready" });
        return stop;
    }, [applyGraph, applySimOverlay, doSwitchMode, saveEdits]);

    // What the editor asks of this page. The pipes and node views live outside React, beside rete,
    // so a gesture reaches the page's state through the bus. It is built once and its handlers are
    // bound again after every render, so each closes over that render's state.
    const handlers: StoryEditorHandlers = {
        reachableFromRequested: (id, direction) =>
            setFilter({ reachableFrom: id, reachableDirection: direction }),
        // A portal pressed: opening or revealing another panel is the extension's to do.
        openBattleRequested: (battleKey, label, simulate) =>
            post({
                type: "openScope",
                scope: battleKey,
                label,
                simulate,
            }),
        revealGalacticRequested: (galacticNodeId) =>
            post({ type: "revealScope", nodeId: galacticNodeId }),
        // Re-fetch with the current filters; the incremental patch restores the view.
        graphDesynced: () =>
            post({ type: "fetch", filters: filtersRef.current }),
        // A node picked on the canvas while simulating opens its detail beside the dock.
        simNodePicked: (nodeId) => {
            const kind = simGraphRef.current.nodes.find(
                (n) => n.id === nodeId,
            )?.kind;
            const battleKey = battleKeyOfNode(nodeId);
            if (kind === "Event") {
                setSimSelection({ kind: "node", nodeId });
            } else if (kind === "TacticalPlot" && battleKey) {
                setSimSelection({ kind: "battle", key: battleKey });
            }
        },
        status: sayNote,
        pendingChanged: () => {
            setPendingCount(session.pendingCommands.length);
            setValidated(false); // the staged set changed → the last validation is stale
            // Mirror the queue to the extension so it can offer to save if the tab is closed while
            // dirty (a disposed webview can't prompt - the panel owns that).
            post({
                type: "pendingSync",
                commands: [...session.pendingCommands],
            });
        },
        // Asks the extension for a preview graph over the staged commands.
        previewRequested: () =>
            post({
                type: "previewGraph",
                commands: [...session.pendingCommands],
                filters: filtersRef.current,
            }),
        // What the editor wants of the host: it holds no line to it, this page does.
        commandRequested: (payload, confirm) =>
            post({ type: "command", payload, confirm }),
        stageConfirmRequested: (payload, confirm) =>
            post({ type: "confirmStage", payload, confirm }),
        layoutChanged: (entries) => post({ type: "saveLayout", entries }),
        waypointsChanged: (edges) =>
            post({ type: "saveLayout", entries: [], edges }),
        rewardWireReleased: (sourceId, x, y) =>
            setRewardDrop({ sourceId, x, y }),
        xmlRequested: (threadUri, line) =>
            post({ type: "openXml", threadUri, line }),
        referenceRequested: (value, referenceType) =>
            post({ type: "resolveRef", value, referenceType }),
        paramOptions: (side, typeName, position, query) =>
            fetchParamOptions(request, side, typeName, position, query),
    };
    const [bus] = useState(() => new StoryEditorBus(handlers));
    useEffect(() => {
        bus.bind(handlers);
        return () => {
            bus.detach();
        };
    });
    const [session] = useState(() => new EditorSession<EditorHandle>(bus));
    useEffect(() => () => session.dispose(), [session]);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) {
            return;
        }
        let disposed = false;
        let handle: EditorHandle | null = null;
        void createEditor(container, bus, session, {
            node: StoryNodeView,
            connection: StoryConnectionView,
            socket: StorySocketView,
        }).then((created) => {
            if (disposed) {
                created.destroy();
                return;
            }
            handle = created;
            editorRef.current = created;
            session.attach(created);
            const pending = pendingGraphRef.current;
            if (pending) {
                pendingGraphRef.current = null;
                runSetGraph(created, pending);
            }
        });
        return () => {
            disposed = true;
            editorRef.current = null;
            session.attach(null);
            handle?.destroy();
        };
    }, [runSetGraph, bus, session]);

    const setFilter = (patch: Partial<FilterState>): void =>
        fetchGraph({ ...filtersRef.current, ...patch });

    // Applies the typed filter once it has settled. Guarded against re-applying what is already the
    // active filter, which is what `clearFilters` and the first render would otherwise do.
    const settledName = useDebounced(nameDraft, GRAPH_FILTER_DEBOUNCE_MS);
    useEffect(() => {
        if (settledName === filtersRef.current.nameFilter) {
            return;
        }
        // setFilter reads the filter REF rather than state, so the settled text is the only dependency.
        setFilter({ nameFilter: settledName });
    }, [settledName]);

    /** Where the pinned filters rest: at their pins where this graph has the value, at nothing otherwise. */
    const resting = restingGraphFilters(pins.at, {
        branch: branches,
        lifecycle: LIFECYCLES,
        plotState: PLOT_STATES,
    });

    // The graph opens at its pins: once, when they and the campaign's branches are known, and only
    // while nothing has been filtered yet.
    useEffect(() => {
        if (!pins.loaded || !branchesKnown || pinsApplied.current) {
            return;
        }
        pinsApplied.current = true;
        const now = filtersRef.current;
        const untouched = !awayFromRest(now, {
            branch: "",
            lifecycle: "",
            plotState: "",
        });
        if (untouched && awayFromRest(now, resting)) {
            fetchGraph({ ...now, ...resting });
        }
    }, [
        pins.loaded,
        branchesKnown,
        resting.branch,
        resting.lifecycle,
        resting.plotState,
    ]);

    const clearFilters = (): void => {
        setNameDraft("");
        // The mode stays: it is how the reader types patterns, not something that narrows the graph.
        fetchGraph({
            ...EMPTY_FILTERS,
            ...resting,
            nameFilterMode: filtersRef.current.nameFilterMode,
        });
    };
    const toggleLane = (which: "thread" | "chapter"): void => {
        const nextThread =
            which === "thread" ? !showThreadLanes : showThreadLanes;
        const nextChapter =
            which === "chapter" ? !showChapterLanes : showChapterLanes;
        setShowThreadLanes(nextThread);
        setShowChapterLanes(nextChapter);
        post({
            type: "setLanePref",
            showThreadLanes: nextThread,
            showChapterLanes: nextChapter,
        });
    };

    // Validate button reads out validation health (codicon name; coloured via sev-* class):
    // unvalidated (stale/never run) beats error beats warning beats clean. The precedence and the
    // glyph mapping are shared with the localisation editor's Validate tag so the two controls mean
    // the same thing - two copies of this rule drifted apart once already.
    /**
     * What "in this view" means here: the node is in the graph the server sent back.
     *
     * A finding that names no node - a malformed manifest, an unresolved plot entry - is about a
     * FILE and no graph filter can bring it into view, so it is always kept. Undefined until the
     * first graph arrives, which is how the panel knows not to filter yet.
     */
    const problemInView = useMemo(
        () =>
            graphNodeIds === null
                ? undefined
                : (p: StoryDiagnosticDto) =>
                      !p.nodeId || graphNodeIds.has(p.nodeId),
        [graphNodeIds],
    );

    const problemView = useMemo(
        () => filterProblems(problems, problemInView, showAllProblems),
        [problems, problemInView, showAllProblems],
    );

    // The badge follows what is ON SCREEN, so it agrees with the table under it. What stops that
    // reading as all-clear over a hidden error is the panel's own "n of m" and its filter chip.
    const severity = !validated
        ? "unvalidated"
        : worstSeverity(problemView.shown);
    const [modalLayer, setModalLayer] = useState<HTMLElement | null>(null);

    const page = (
        <ModalLayerContext.Provider value={modalLayer}>
            <Shell
                data-story-graph=""
                className={
                    mode === "simulate"
                        ? [
                              simLenses.activeOnly ? "lens-active-only" : "",
                              simLenses.hideFlow ? "lens-hide-flow" : "",
                              simLenses.hideLua ? "lens-hide-lua" : "",
                          ]
                              .filter((c) => c)
                              .join(" ")
                        : undefined
                }
            >
                <GraphStyle />
                <svg
                    width="0"
                    height="0"
                    style={{ position: "absolute" }}
                    aria-hidden="true"
                >
                    <defs>
                        <marker
                            id="story-arrow"
                            viewBox="0 0 10 10"
                            refX="9"
                            refY="5"
                            markerWidth="6"
                            markerHeight="6"
                            orient="auto-start-reverse"
                        >
                            <path
                                d="M 0 0 L 10 5 L 0 10 z"
                                fill="var(--colour-data-neutral)"
                            />
                        </marker>
                    </defs>
                </svg>
                {rewardDrop && mode === "edit"
                    ? (() => {
                          const options = editorRef.current?.rewardOptions(
                              rewardDrop.sourceId,
                          );
                          return options ? (
                              <RewardDropList
                                  options={options}
                                  at={rewardDrop}
                                  onClose={closeRewardDrop}
                                  onPick={(target) => {
                                      const handle = editorRef.current;
                                      handle?.linkReward(
                                          rewardDrop.sourceId,
                                          target.position,
                                          target.value,
                                      );
                                      handle?.centerNode(target.node.id);
                                      closeRewardDrop();
                                  }}
                                  onCreate={(target) => {
                                      createForReward(
                                          options.source,
                                          target,
                                          rewardDrop,
                                      );
                                      closeRewardDrop();
                                  }}
                              />
                          ) : null;
                      })()
                    : null}
                {createRequest &&
                createRequest.category === "tactical" &&
                mode === "edit" ? (
                    <TacticalCreateBar
                        key={`tactical:${createRequest.type ?? ""}`}
                        threads={threads}
                        initialType={createRequest.type}
                        initialThread={createRequest.reward?.threadUri}
                        onCreate={(threadUri, newName, value, file) => {
                            if (createRequest.position) {
                                editorRef.current?.presetPosition(
                                    threadUri,
                                    newName,
                                    createRequest.position,
                                );
                            }
                            sendCommand(session, {
                                kind: "createTacticalAttachment",
                                threadUri,
                                newName,
                                value,
                                file,
                            });
                            // Made from a reward's wire: the reward names the new battle's plot file.
                            if (createRequest.reward) {
                                editorRef.current?.linkReward(
                                    createRequest.reward.sourceId,
                                    createRequest.reward.position,
                                    file,
                                );
                            }
                            setCreateRequest(null);
                        }}
                        onClose={() => setCreateRequest(null)}
                    />
                ) : null}
                <PageToolbar
                    // A window without story editing shows the story and stages nothing.
                    save={
                        availableModes.edit
                            ? {
                                  title: l10n.t(
                                      "Save - write all staged changes to the XML files",
                                  ),
                                  pending: pendingCount,
                                  disabled:
                                      mode !== "edit" ||
                                      pendingCount === 0 ||
                                      saving,
                                  disabledReason:
                                      mode !== "edit"
                                          ? l10n.t("Save - Edit mode only")
                                          : saving
                                            ? l10n.t(
                                                  "Save - writing the staged changes now",
                                              )
                                            : l10n.t(
                                                  "Save - nothing is staged",
                                              ),
                                  onSave: saveEdits,
                              }
                            : undefined
                    }
                    discard={
                        availableModes.edit
                            ? {
                                  title: l10n.t(
                                      "Discard - drop all staged changes",
                                  ),
                                  disabled:
                                      mode !== "edit" ||
                                      pendingCount === 0 ||
                                      saving,
                                  disabledReason:
                                      mode !== "edit"
                                          ? l10n.t("Discard - Edit mode only")
                                          : saving
                                            ? l10n.t(
                                                  "Discard - writing the staged changes now",
                                              )
                                            : l10n.t(
                                                  "Discard - nothing is staged",
                                              ),
                                  onDiscard: discardEdits,
                              }
                            : undefined
                    }
                    verdict={
                        <SeverityTag
                            severity={severity}
                            count={problems.length}
                            title={l10n.t(
                                "Validate - check the story for problems (opens the panel below)",
                            )}
                            onClick={() => {
                                validateEdits();
                            }}
                        />
                    }
                />
                <div className="body">
                    <div className="canvas-column">
                        <div className="canvas-area">
                            {/* Screen-space canvases behind the nodes (.canvas is z-index 1), redrawn on pan/zoom. */}
                            <SwimlaneCanvas
                                getHandle={() => editorRef.current}
                                showThread={showThreadLanes && scope === null}
                                showChapter={showChapterLanes}
                                showGrid={showGrid}
                            />
                            <LodOverview getHandle={() => editorRef.current} />
                            <FlowOverlay
                                getHandle={() => editorRef.current}
                                hidden={simLenses.hideFlow}
                            />
                            <div
                                className="canvas"
                                ref={containerRef}
                                onDragOver={onCanvasDragOver}
                                onDrop={onCanvasDrop}
                            />
                            {status || layouting ? (
                                <p className="status">
                                    {status ?? l10n.t("Arranging layout...")}
                                </p>
                            ) : null}
                            {/* The canvas's lower right corner: the event filter, and the colour key on
                        a corner plate like the preview's stage controls. After the status cover, so
                        both can still be used while a layout runs. */}
                            <div className="canvas-foot">
                                {note ? (
                                    <CanvasNote
                                        note={note}
                                        onDone={clearNote}
                                    />
                                ) : null}
                                <GraphFilterPlate
                                    filters={filters}
                                    draft={nameDraft}
                                    onDraft={setNameDraft}
                                    onFilter={setFilter}
                                    onReset={clearFilters}
                                    resting={resting}
                                    pins={pins}
                                    branches={branches}
                                    lifecycles={LIFECYCLES}
                                    plotStates={PLOT_STATES}
                                />
                                <div className="stage-chrome key-corner">
                                    <IconButton
                                        icon="details"
                                        title={l10n.t("Colour key")}
                                        className={
                                            colourKeyOpen ? "active" : undefined
                                        }
                                        expanded={colourKeyOpen}
                                        ref={colourKeyPill}
                                        onClick={() =>
                                            setColourKeyOpen((open) => !open)
                                        }
                                    />
                                </div>
                            </div>
                            {colourKeyOpen ? (
                                <ColourKeyFlyout
                                    anchor={colourKeyPill}
                                    branches={branchEntries}
                                    onClose={() => setColourKeyOpen(false)}
                                />
                            ) : null}
                            {/* The simulation's view toggles, top-left, where the preview keeps its own. */}
                            {mode === "simulate" && simState?.running ? (
                                <SimViewToggles
                                    lenses={simLenses}
                                    traceOpen={showTrace}
                                    setLenses={setSimLenses}
                                    setTraceOpen={setShowTrace}
                                />
                            ) : null}
                            {/* A simulation row's detail, beside the dock rather than unfolded inside it. */}
                            {mode === "simulate" &&
                            simState?.running &&
                            simSelection ? (
                                <SimFlyout
                                    key={simGraphVersion}
                                    state={simState}
                                    selection={simSelection}
                                    graph={simGraphRef.current}
                                    labelOf={labelOf}
                                    actions={simActions}
                                    onSelect={setSimSelection}
                                    onClose={() => setSimSelection(null)}
                                />
                            ) : null}
                            {/* A type's documentation, beside the dock rather than unfolded inside the
                        palette. Only in Edit mode: the palette is the one place it opens from. */}
                            {mode === "edit" && typeInfo ? (
                                <TypeInfoFlyout
                                    info={typeInfo}
                                    names={{
                                        mode: typeNames,
                                        labels:
                                            typeInfo.category === "trigger"
                                                ? eventTypeLabels
                                                : rewardTypeLabels,
                                    }}
                                    doc={(typeInfo.category === "trigger"
                                        ? eventTypeDocs
                                        : rewardTypeDocs
                                    ).get(typeInfo.type)}
                                    params={
                                        (typeInfo.category === "trigger"
                                            ? session.eventTypeParams
                                            : session.rewardTypeParams
                                        ).get(typeInfo.type) ?? []
                                    }
                                    onClose={() => setTypeInfo(null)}
                                />
                            ) : null}
                        </div>
                        <div className="bottom-panels">
                            {showProblems && problems.length ? (
                                <ProblemsBar
                                    problems={problemView.shown}
                                    label={problemView.label}
                                    filter={{
                                        hidden: problemView.hidden,
                                        showingAll: showAllProblems,
                                        filterable: problemView.filterable,
                                        onToggle: () =>
                                            setShowAllProblems((open) => !open),
                                    }}
                                    onJump={(id) => {
                                        // Centring on a node the server filtered out is a no-op, so a
                                        // problem from outside the view clears the filter and jumps when
                                        // the fuller graph lands.
                                        if (
                                            resolveProblemJump(
                                                id,
                                                graphNodeIds,
                                            ) === "unfilter"
                                        ) {
                                            pendingJumpRef.current = id;
                                            clearFilters();
                                            return;
                                        }
                                        editorRef.current?.centerNode(id);
                                    }}
                                    onClose={() => setShowProblems(false)}
                                />
                            ) : null}
                            {mode === "simulate" &&
                            simState?.running &&
                            showTrace ? (
                                <TracePanel
                                    state={simState}
                                    steps={simSteps}
                                    labelOf={labelOf}
                                    actions={simActions}
                                    onClose={() => setShowTrace(false)}
                                />
                            ) : null}
                        </div>
                    </div>
                    <RightDock
                        memoKey="storyGraph.dock"
                        headerHoldsDial
                        initialWidth={300}
                        minWidth={210}
                        maxWidth={520}
                        header={
                            <>
                                <RotaryModeSwitch
                                    mode={mode}
                                    modes={STORY_MODES.filter((m) =>
                                        m.id === "edit"
                                            ? availableModes.edit
                                            : m.id === "simulate"
                                              ? availableModes.simulate
                                              : true,
                                    )
                                        // Edit is DISABLED on a graph whose every thread belongs to a
                                        // referenced project. Not hidden, and not left clickable with
                                        // the refusal arriving after the drop.
                                        .map((m) =>
                                            m.id === "edit" &&
                                            editBlockedBy !== null
                                                ? {
                                                      ...m,
                                                      disabled: true,
                                                      disabledReason:
                                                          editBlockedBy,
                                                  }
                                                : m,
                                        )}
                                    onSelect={switchMode}
                                />
                            </>
                        }
                        content={
                            <>
                                {mode === "edit" ? (
                                    <NodePalette
                                        eventTypes={eventTypes}
                                        rewardTypes={rewardTypes}
                                        eventNames={{
                                            mode: typeNames,
                                            labels: eventTypeLabels,
                                        }}
                                        rewardNames={{
                                            mode: typeNames,
                                            labels: rewardTypeLabels,
                                        }}
                                        eventDocs={eventTypeDocs}
                                        rewardDocs={rewardTypeDocs}
                                        info={typeInfo}
                                        onInfo={setTypeInfo}
                                    />
                                ) : null}
                                {mode === "simulate" && simState?.running ? (
                                    <SimInventory
                                        state={simState}
                                        selection={simSelection}
                                        labelOf={labelOf}
                                        actions={simActions}
                                        onSelect={setSimSelection}
                                    />
                                ) : null}
                                {mode === "simulate" && !simState?.running ? (
                                    <div className="dock-hint">
                                        {l10n.t("Starting simulation...")}
                                    </div>
                                ) : null}
                                {mode === "view" ? (
                                    <div className="dock-hint">
                                        {l10n.t(
                                            "Read-only. Switch to Edit to change the story, or Simulation to run it forward.",
                                        )}
                                    </div>
                                ) : null}
                            </>
                        }
                        overview={
                            <>
                                {/* In Simulation the foot is the tick transport - the preview's player with
                            ticks for frames - above the view controls every mode has. */}
                                {mode === "simulate" && simState?.running ? (
                                    <SimTransport
                                        state={simState}
                                        pace={pace}
                                        playing={playing}
                                        setPace={setPace}
                                        actions={simActions}
                                        labelOf={labelOf}
                                        notice={simNotice}
                                        autoResume={autoResume}
                                        setAutoResume={setAutoResume}
                                        onSelect={(selection) => {
                                            setSimSelection(selection);
                                            // The readout names an event; show it too, as a row press does.
                                            if (
                                                selection.kind === "node" ||
                                                selection.kind === "decision"
                                            ) {
                                                simActions.centerNode(
                                                    selection.nodeId,
                                                );
                                            }
                                        }}
                                    />
                                ) : null}
                                <div className="overview-mid">
                                    <Minimap
                                        getHandle={() => editorRef.current}
                                        showThreads={
                                            showThreadLanes && scope === null
                                        }
                                    />
                                    {/* The canvas tools over the minimap: how close, how framed and
                                    how laid out on its lower-right corner, what is drawn behind the
                                    nodes on its right edge. */}
                                    <div
                                        className="tool-plate canvas-pill zoom"
                                        role="toolbar"
                                        aria-label={l10n.t("Zoom and layout")}
                                    >
                                        <IconButton
                                            icon="zoomOut"
                                            title={l10n.t("Zoom out")}
                                            onClick={() => {
                                                const handle =
                                                    editorRef.current;
                                                handle?.zoomTo(
                                                    stepZoom(
                                                        handle.zoomLevel(),
                                                        -1,
                                                    ),
                                                );
                                            }}
                                        />
                                        <CanvasZoomReadout
                                            getHandle={() => editorRef.current}
                                        />
                                        <IconButton
                                            icon="zoomIn"
                                            title={l10n.t("Zoom in")}
                                            onClick={() => {
                                                const handle =
                                                    editorRef.current;
                                                handle?.zoomTo(
                                                    stepZoom(
                                                        handle.zoomLevel(),
                                                        1,
                                                    ),
                                                );
                                            }}
                                        />
                                        <span
                                            className="pill-divider"
                                            aria-hidden="true"
                                        />
                                        <IconButton
                                            icon="frame"
                                            title={l10n.t("Fit graph to view")}
                                            onClick={() =>
                                                editorRef.current?.fit()
                                            }
                                        />
                                        <IconButton
                                            icon="arrange"
                                            onClick={() => {
                                                const handle =
                                                    editorRef.current;
                                                if (!handle) {
                                                    return;
                                                }
                                                setLayouting(true);
                                                // Let the overlay paint before the (heavy, synchronous) arrange
                                                // starts, so a big graph's multi-second freeze is covered by it.
                                                requestAnimationFrame(() =>
                                                    requestAnimationFrame(
                                                        () => {
                                                            void handle
                                                                .autoArrange()
                                                                .finally(() =>
                                                                    setLayouting(
                                                                        false,
                                                                    ),
                                                                );
                                                        },
                                                    ),
                                                );
                                            }}
                                            title={l10n.t(
                                                "Arrange - recompute the automatic layout",
                                            )}
                                        />
                                    </div>
                                    <div
                                        className="tool-plate canvas-pill lanes"
                                        role="toolbar"
                                        aria-label={l10n.t("Behind the nodes")}
                                    >
                                        <IconButton
                                            icon="threadLanes"
                                            className={
                                                showThreadLanes &&
                                                scope === null
                                                    ? "active"
                                                    : undefined
                                            }
                                            pressed={
                                                showThreadLanes &&
                                                scope === null
                                            }
                                            title={l10n.t(
                                                "Toggle thread lanes",
                                            )}
                                            disabled={scope !== null}
                                            disabledReason={l10n.t(
                                                "Thread lanes - galactic graph only",
                                            )}
                                            onClick={() => toggleLane("thread")}
                                        />
                                        <IconButton
                                            icon="chapterLanes"
                                            className={
                                                showChapterLanes
                                                    ? "active"
                                                    : undefined
                                            }
                                            pressed={showChapterLanes}
                                            title={l10n.t(
                                                "Toggle chapter lanes",
                                            )}
                                            onClick={() =>
                                                toggleLane("chapter")
                                            }
                                        />
                                        <IconButton
                                            icon="grid"
                                            className={
                                                showGrid ? "active" : undefined
                                            }
                                            pressed={showGrid}
                                            title={l10n.t("Toggle dotted grid")}
                                            onClick={() => {
                                                setShowGrid(!showGrid);
                                                post({
                                                    type: "setCanvasView",
                                                    grid: !showGrid,
                                                });
                                            }}
                                        />
                                    </div>
                                </div>
                            </>
                        }
                    />
                </div>
                {/* Last in the shell, so a modal opened from inside a panel with its own stacking
                    context (the canvas area, the dock) still covers the whole view. */}
                <div className="modal-layer" ref={setModalLayer} />
            </Shell>
        </ModalLayerContext.Provider>
    );
    return (
        <EditorSessionProvider session={session}>{page}</EditorSessionProvider>
    );
}

/**
 * The campaign's validation problems. A row whose diagnostic lives on a graph node is clickable
 * as a whole (jumps to the node); the ↗ button opens the XML at the diagnostic's line either way.
 *
 * The frame - resizable top edge, counted title, close button, remembered height - is
 * {@link ProblemsPanel}, shared with the localisation editors. Only the rows are the graph's own:
 * these name a node and offer its XML, which is not what a table of translations has to say.
 */
function ProblemsBar(props: {
    problems: StoryDiagnosticDto[];
    /** The count for the heading, which says "3 of 12" while the view filter is holding some back. */
    label: string;
    filter: ProblemFilterControl;
    onJump: (nodeId: string) => void;
    onClose: () => void;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    return (
        <ProblemsPanel
            className="problems"
            memoKey="storyGraph.problems"
            defaultHeight={150}
            title={l10n.t("Problems ({0})", props.label)}
            filter={props.filter}
            onClose={props.onClose}
        >
            <div className="problem-list">
                {props.problems.map((problem, i) => (
                    <div
                        className={
                            "problem-row" + (problem.nodeId ? " clickable" : "")
                        }
                        key={i}
                        title={
                            problem.nodeId
                                ? l10n.t("Click to show this node in the graph")
                                : undefined
                        }
                        onClick={
                            problem.nodeId
                                ? () => props.onJump(problem.nodeId!)
                                : undefined
                        }
                    >
                        <span
                            className={
                                "diag-badge diag-" +
                                (problem.severity === "error"
                                    ? "error"
                                    : "warning")
                            }
                        >
                            <SeverityMark
                                severity={
                                    problem.severity === "error"
                                        ? "error"
                                        : "warning"
                                }
                            />
                        </span>
                        <span
                            className="problem-node"
                            title={problem.nodeId ?? problem.uri}
                        >
                            {problem.nodeId
                                ? problem.nodeId.slice(
                                      problem.nodeId.indexOf("#") + 1,
                                  )
                                : baseName(problem.uri)}
                        </span>
                        <span className="problem-msg" title={problem.message}>
                            {problem.message}
                        </span>
                        <button
                            onClick={(e) => {
                                e.stopPropagation(); // the XML button must not also trigger the row's jump
                                session.bus.emit(
                                    "xmlRequested",
                                    problem.uri,
                                    problem.line,
                                );
                            }}
                            title={l10n.t("Open in XML")}
                        >
                            <Icon name="definition" />
                        </button>
                    </div>
                ))}
            </div>
        </ProblemsPanel>
    );
}

/**
 * The three editor modes on a "half-horizon" arc: they sit ABOVE the horizontal line through the
 * lower half of the centre readout. Edit and Simulation are feature-flagged and a mode that is off
 * is omitted entirely rather than shown disabled - there is nothing the user could do about it from
 * here, and every request it makes would be refused server-side.
 */
const STORY_MODES: RotaryMode<EditorMode>[] = [
    { id: "view", icon: "viewMode", label: l10n.t("View"), angle: 210 },
    { id: "edit", icon: "editMode", label: l10n.t("Edit"), angle: 270 },
    {
        id: "simulate",
        icon: "simulationMode",
        label: l10n.t("Simulation"),
        angle: 330,
    },
];

// Tall enough for the two pills over it to stand apart: the lanes pill centred on the right edge,
// the zoom pill below it on the lower-right corner.
const MINIMAP_H = 200;

/**
 * The canvas's zoom in percent, in the zoom pill between its two buttons. It follows the canvas
 * however it was zoomed - the wheel, the buttons, a fit - through the same pan/zoom bridge the
 * minimap reads.
 */
function CanvasZoomReadout(props: {
    getHandle: () => EditorHandle | null;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const [, force] = useReducer((x: number) => x + 1, 0);
    useEffect(() => session.areaChanged.subscribe(() => force()), []);
    const zoom = props.getHandle()?.zoomLevel() ?? 1;

    return (
        <span
            className="zoom-readout"
            title={l10n.t(
                "Zoom - scroll over the graph, or press zoom in or out",
            )}
        >
            {l10n.t("{0}%", Math.round(zoom * 100))}
        </span>
    );
}

/**
 * A hand-built overview of the whole graph (the rete minimap plugin can only overlay the canvas, not
 * dock here). Draws every node scaled to the graph extent plus the current viewport rectangle;
 * click/drag pans. Width is dynamic - measured from its flex slot - with a fixed height. Stays live
 * via the `onAreaChanged` bridge (pan/zoom/node-move) and re-reads node geometry on every render.
 */
function Minimap(props: {
    getHandle: () => EditorHandle | null;
    /** Whether the thread regions are drawn, as they are on the canvas. */
    showThreads: boolean;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const [, force] = useReducer((x: number) => x + 1, 0);
    const wrapRef = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(150);
    const dragging = useRef(false);
    useEffect(() => session.areaChanged.subscribe(() => force()), []);
    useEffect(() => {
        const el = wrapRef.current;
        if (!el) {
            return;
        }
        const measure = (): void =>
            setWidth(Math.max(60, Math.round(el.clientWidth)));
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    const handle = props.getHandle();
    const data = handle?.getMinimap(props.showThreads);

    let inner: React.JSX.Element;
    if (!data || data.nodes.length === 0) {
        inner = (
            <div className="minimap minimap-empty">{l10n.t("no nodes")}</div>
        );
    } else {
        // Extent comes from the NODES only. The viewport rect is measured in graph coordinates, so
        // zooming out inflates it without bound (w = canvasWidth / k); letting it drive the extent
        // collapsed `scale` toward zero and rendered every node sub-pixel - the minimap went blank
        // exactly when a large campaign was zoomed out far enough to fit on screen. The viewport is
        // still drawn, just clipped to the node extent.
        let minX = Infinity,
            minY = Infinity,
            maxX = -Infinity,
            maxY = -Infinity;
        for (const r of data.nodes) {
            minX = Math.min(minX, r.x);
            minY = Math.min(minY, r.y);
            maxX = Math.max(maxX, r.x + r.w);
            maxY = Math.max(maxY, r.y + r.h);
        }
        const pad = 60;
        minX -= pad;
        minY -= pad;
        maxX += pad;
        maxY += pad;
        const scale = Math.min(
            width / (maxX - minX),
            MINIMAP_H / (maxY - minY),
        );
        // Centre the drawing in the (usually wider) box so it isn't jammed to the top-left.
        const offX = (width - (maxX - minX) * scale) / 2;
        const offY = (MINIMAP_H - (maxY - minY) * scale) / 2;
        const sx = (x: number): number => (x - minX) * scale + offX;
        const sy = (y: number): number => (y - minY) * scale + offY;
        const panFromEvent = (e: ReactPointerEvent<SVGSVGElement>): void => {
            const rect = e.currentTarget.getBoundingClientRect();
            handle?.panTo(
                (e.clientX - rect.left - offX) / scale + minX,
                (e.clientY - rect.top - offY) / scale + minY,
            );
        };
        inner = (
            <svg
                className="minimap"
                width={width}
                height={MINIMAP_H}
                onPointerDown={(e) => {
                    dragging.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    panFromEvent(e);
                }}
                onPointerMove={(e) => {
                    if (dragging.current) {
                        panFromEvent(e);
                    }
                }}
                onPointerUp={() => {
                    dragging.current = false;
                }}
            >
                <title>{l10n.t("Overview - click or drag to navigate")}</title>
                {/* The far view: thread regions, then each node as its block, its reward a line. */}
                {data.regions.map((r, i) => (
                    <rect
                        key={`r${i}`}
                        className="mm-region"
                        x={sx(r.x)}
                        y={sy(r.y)}
                        width={r.w * scale}
                        height={r.h * scale}
                        style={{ fill: `var(${r.token})` }}
                    />
                ))}
                {data.nodes.map((n, i) => (
                    <g key={i}>
                        <rect
                            className="mm-node"
                            x={sx(n.x)}
                            y={sy(n.y)}
                            width={n.w * scale}
                            height={n.h * scale}
                            style={{ fill: `var(${n.fill})` }}
                        />
                        {n.line ? (
                            <rect
                                className="mm-line"
                                x={sx(n.x)}
                                y={sy(n.y + n.lineY)}
                                width={n.w * scale}
                                height={Math.max(1, EVENT_STRIP_H * scale)}
                                style={{ fill: `var(${n.line})` }}
                            />
                        ) : null}
                    </g>
                ))}
                {/* Clamped to the drawn extent so a zoomed-out viewport (which can be many times
                    the graph's size) still reads as a bordered box hugging the edges, rather than
                    an off-screen rectangle leaving only a flat wash of fill behind. */}
                {(() => {
                    const vx0 = Math.max(data.viewport.x, minX);
                    const vy0 = Math.max(data.viewport.y, minY);
                    const vx1 = Math.min(
                        data.viewport.x + data.viewport.w,
                        maxX,
                    );
                    const vy1 = Math.min(
                        data.viewport.y + data.viewport.h,
                        maxY,
                    );
                    return (
                        <rect
                            className="mm-view"
                            x={sx(vx0)}
                            y={sy(vy0)}
                            width={Math.max(0, (vx1 - vx0) * scale)}
                            height={Math.max(0, (vy1 - vy0) * scale)}
                        />
                    );
                })()}
            </svg>
        );
    }
    return (
        <div className="minimap-wrap" ref={wrapRef}>
            {inner}
        </div>
    );
}

/**
 * The zoomed-out overview: one cheap SVG (no per-node React roots) drawing every node as a coloured
 * rect and every edge as a line, straight from graphModel, portalled into rete's transformed content
 * holder so pan/zoom carries it exactly like the nodes it stands in for. Shown only while the graph
 * is in LOD mode (large + zoomed out); zooming past K_DETAIL mounts the real nodes and this returns
 * null. This is what makes opening a large campaign instant - nothing is mounted into rete.
 */
function LodOverview(props: {
    getHandle: () => EditorHandle | null;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const canvasRef = useRef<HTMLCanvasElement>(null);
    // A screen-space canvas sitting behind the nodes (z-index below .canvas). Redrawing a few
    // thousand rects/lines imperatively is ~1-2ms, so pan/zoom stays smooth - unlike an SVG in the
    // transformed holder, which re-rasterised every element on each zoom frame. Always mounted; the
    // draw is a cheap clear when the graph is small (not windowed).
    useEffect(() => {
        let raf = 0;
        const draw = (): void => {
            if (raf) {
                return;
            }
            raf = requestAnimationFrame(() => {
                raf = 0;
                const c = canvasRef.current;
                if (c) {
                    props.getHandle()?.drawLodTo(c);
                }
            });
        };
        draw();
        const unA = session.areaChanged.subscribe(draw);
        const unG = session.geometryChanged.subscribe(draw);
        // The canvas keeps the colours it was drawn in, so a theme switch draws it again.
        const unT = onThemeChange(draw);
        return () => {
            if (raf) {
                cancelAnimationFrame(raf);
            }
            unA();
            unG();
            unT();
        };
    }, [props]);
    return <canvas ref={canvasRef} className="lod-canvas" />;
}

/**
 * The simulation's flow on a screen-space canvas over the LOD overview: the edges the story ran
 * along, as a marching dash that keeps moving. Animates only while there is flow to show and the
 * viewer has not asked for reduced motion; then it is one static paint per change. Hidden by the
 * flow lens. Rete's SVG connections carry the same animation for a small, fully mounted graph, so
 * the handle paints here only when the overview is the thing drawing the edges.
 */
function FlowOverlay(props: {
    getHandle: () => EditorHandle | null;
    hidden: boolean;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const { hidden } = props;
    useEffect(() => {
        let raf = 0;
        const started = performance.now();
        const reduced = prefersReducedMotion();
        const frame = (): void => {
            raf = 0;
            const c = canvasRef.current;
            const handle = props.getHandle();
            if (!c || !handle) {
                return;
            }
            if (hidden) {
                c.getContext("2d")?.clearRect(0, 0, c.width, c.height);
                return;
            }
            const hasFlow = handle.drawFlowTo(
                c,
                reduced ? 0 : performance.now() - started,
            );
            if (hasFlow && !reduced) {
                raf = requestAnimationFrame(frame);
            }
        };
        const kick = (): void => {
            if (!raf) {
                raf = requestAnimationFrame(frame);
            }
        };
        kick();
        const unA = session.areaChanged.subscribe(kick);
        const unG = session.geometryChanged.subscribe(kick);
        const unT = onThemeChange(kick);
        return () => {
            if (raf) {
                cancelAnimationFrame(raf);
            }
            unA();
            unG();
            unT();
        };
    }, [props, hidden]);
    return <canvas ref={canvasRef} className="lod-canvas flow-canvas" />;
}

/**
 * What lies behind the nodes - the dotted grid, then a tinted region per thread or chapter, or with
 * both on the threads as regions and the chapters as dashed outlines - drawn on a screen-space canvas
 * and redrawn on pan/zoom. Like the LOD overview, this avoids the transformed-holder divs the
 * swimlanes used to be, which re-rasterised (and stuttered) on every zoom frame.
 */
function SwimlaneCanvas(props: {
    getHandle: () => EditorHandle | null;
    showThread: boolean;
    showChapter: boolean;
    showGrid: boolean;
}): React.JSX.Element {
    const session = useEditorSession<EditorHandle>();
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const { showThread, showChapter, showGrid } = props;
    useEffect(() => {
        let raf = 0;
        const draw = (): void => {
            if (raf) {
                return;
            }
            raf = requestAnimationFrame(() => {
                raf = 0;
                const c = canvasRef.current;
                if (c) {
                    props
                        .getHandle()
                        ?.drawSwimlanesTo(c, showThread, showChapter, showGrid);
                }
            });
        };
        draw();
        const unA = session.areaChanged.subscribe(draw);
        const unG = session.geometryChanged.subscribe(draw);
        const unT = onThemeChange(draw);
        return () => {
            if (raf) {
                cancelAnimationFrame(raf);
            }
            unA();
            unG();
            unT();
        };
    }, [props, showThread, showChapter, showGrid]);
    return <canvas ref={canvasRef} className="swimlane-canvas" />;
}

/** Wires the palette's Tactical category to `createTacticalAttachment` - no other UI reaches it. */
function TacticalCreateBar(props: {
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

/** A palette step's colour family as a CSS colour; see `stepToken`, which the canvas shares. */
function stepColor(category: string, name: string | null): string {
    // l10n-exempt: a CSS colour value
    return `var(${stepToken(category, name)})`;
}

/** A tile/badge background: its family colour washed into the widget background (matches the palette). */
function fadedBg(color: string): string {
    // l10n-exempt: a CSS colour value
    return `color-mix(in srgb, ${color} ${TILE_WASH}%, var(--colour-panel))`;
}

/**
 * An event's headband: its trigger's family colour washed into the panel more strongly than a tile
 * is, so the band reads as the node's head and the reward strip below it as the lighter part.
 */
function bandBg(color: string): string {
    // l10n-exempt: a CSS colour value
    return `color-mix(in srgb, ${color} ${BAND_WASH}%, var(--colour-panel))`;
}

/**
 * Drag source for node creation. Order matters: "New event" sits on top (set off by a divider),
 * then the Structure (AND/OR) group, then the long, collapsible Event-types and Rewards lists -
 * so the common actions aren't buried under 100+ type entries. Dropping New event / an Event type
 * on the canvas creates the node directly; dropping a Reward attaches it to the event node under
 * the cursor (see `onCanvasDrop`). Rewards default collapsed - you usually attach them onto a node
 * rather than pick one to create.
 */
function NodePalette(props: {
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

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The AND, OR, Portal and tactical plot nodes: nothing on them is editable.

import * as l10n from "@vscode/l10n";
import { Icon } from "../../shared/Icon";
import { NodeBox } from "../styles/nodeBox";
import { branchGlowStyle } from "./nodeLook";
import { RefSocket } from "../edges/StoryConnection";
import { useEditorSession } from "../editor/sessionContext";
import { type EditorHandle } from "../editor/handle";
import { StoryNode, type Schemes } from "../editor/node";
import { Drag, RenderEmit } from "rete-react-plugin";
import { battleKeyOfNode } from "../../../storyBattles";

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

export function VirtualNodeView(props: {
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

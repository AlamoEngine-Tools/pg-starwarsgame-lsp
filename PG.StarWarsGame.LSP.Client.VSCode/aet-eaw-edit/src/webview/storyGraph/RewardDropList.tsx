// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The list a reward's wire opens when it is let go on empty canvas: what the reward can create
// there, the targets it can reach, and one disabled row counting the targets it cannot, with why.
//
// Portalled to the body and placed against the window at the point the wire was let go, as the path
// menu is: a child of the canvas would be scaled by the zoom and clipped by the canvas. Its frame
// and the ways it goes away are the portalled menu's (see PortalMenu); it opens where a context menu
// would (see placeMenu).

import * as l10n from "@vscode/l10n";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createGlobalStyle } from "styled-components";

import { Icon } from "../shared/Icon";
import { type MenuPlacement, placeMenu } from "../shared/menuPlacement";
import { PortalMenuStyles } from "../shared/PortalMenu";
import { useMenuDismiss } from "../shared/useMenuDismiss";
import { refusalText, type RewardOptions } from "./editor/rewardWiring";
import { type NewTarget, type ReachableTarget } from "./rewardReach";

// What this list adds to the portalled menu's look (see PortalMenu).
const ListStyles = createGlobalStyle`
    .reward-drop {
        width: 260px;
        max-height: 360px;
    }

    .reward-drop input {
        margin: var(--space-4) var(--space-8);
        padding: var(--space-4) var(--space-8);
        border: var(--space-1) solid var(--colour-input-line);
        border-radius: var(--radius-3);
        background: var(--colour-input);
        color: var(--colour-input-ink);
        font: inherit;
    }

    .reward-drop .heading {
        padding: var(--space-4) var(--space-12) var(--space-2);
        font-weight: 600;
        color: var(--colour-muted);
    }

    .reward-drop .rows {
        overflow-y: auto;
        min-height: 0;
    }

    .reward-drop button {
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .reward-drop button:disabled {
        cursor: default;
        color: var(--colour-muted);
        white-space: normal;
    }
`;

/** What a new entry is called in the list, and why it is disabled when it is. */
function newLabel(target: NewTarget): { label: string; disabled?: string } {
    switch (target.kind) {
        case "flagReader":
            return target.flag
                ? { label: l10n.t("Flag reader - {0}", target.flag) }
                : {
                      label: l10n.t("Flag reader"),
                      disabled: l10n.t("The reward sets no flag yet"),
                  };
        case "namedEvent":
            return { label: l10n.t("Event - {0}", target.name) };
        case "battle":
            return { label: l10n.t("Battle") };
    }
}

export interface RewardDropListBodyProps {
    options: RewardOptions;
    filter: string;
    onFilter(text: string): void;
    onPick(target: ReachableTarget): void;
    onCreate(target: NewTarget): void;
    style?: React.CSSProperties;
    ref?: React.Ref<HTMLDivElement>;
}

/** The list itself, without the portal, so it renders to a string in a test. */
export function RewardDropListBody({
    options,
    filter,
    onFilter,
    onPick,
    onCreate,
    style,
    ref,
}: RewardDropListBodyProps): React.JSX.Element {
    const needle = filter.trim().toLowerCase();
    const shown = options.summary.reachable.filter((t) =>
        t.node.label.toLowerCase().includes(needle),
    );
    const { outOfReach, refusals } = options.summary;
    return (
        <div
            ref={ref}
            className="portal-menu reward-drop"
            role="dialog"
            aria-label={l10n.t("Link the reward")}
            data-testid="reward-drop-list"
            style={style}
        >
            <input
                type="text"
                autoFocus
                placeholder={l10n.t("Filter targets")}
                value={filter}
                data-testid="reward-drop-filter"
                onChange={(e) => onFilter(e.target.value)}
                onKeyDown={(e) => {
                    // Escape is the portalled menu's own, wherever the focus is.
                    if (e.key === "Enter" && shown[0]) {
                        onPick(shown[0]);
                    }
                }}
            />
            <div className="rows">
                {options.created.length > 0 ? (
                    <>
                        <div className="heading">{l10n.t("New")}</div>
                        {options.created.map((target) => {
                            const { label, disabled } = newLabel(target);
                            return (
                                <button
                                    key={`${target.kind}:${target.position}`}
                                    data-testid="reward-drop-new"
                                    disabled={disabled !== undefined}
                                    title={disabled ?? label}
                                    onClick={() => onCreate(target)}
                                >
                                    <Icon name="add" />
                                    {label}
                                </button>
                            );
                        })}
                    </>
                ) : null}
                <div className="heading">{l10n.t("Existing")}</div>
                {shown.map((target) => (
                    <button
                        key={target.node.id}
                        data-testid="reward-drop-existing"
                        title={target.value}
                        onClick={() => onPick(target)}
                    >
                        <Icon
                            name={
                                target.node.kind === "TacticalPlot"
                                    ? "tactical"
                                    : "trigger"
                            }
                        />
                        {target.node.label}
                    </button>
                ))}
                {shown.length === 0 && outOfReach === 0 ? (
                    <button disabled>{l10n.t("No target")}</button>
                ) : null}
                {outOfReach > 0 ? (
                    <button disabled data-testid="reward-drop-out-of-reach">
                        {l10n.t(
                            "{0} out of reach: {1}",
                            outOfReach,
                            refusals.map(refusalText).join("; "),
                        )}
                    </button>
                ) : null}
            </div>
        </div>
    );
}

export interface RewardDropListProps {
    options: RewardOptions;
    /** Where the wire was let go, in window coordinates. */
    at: { x: number; y: number };
    onPick(target: ReachableTarget): void;
    onCreate(target: NewTarget): void;
    onClose(): void;
}

export function RewardDropList({
    options,
    at,
    onPick,
    onCreate,
    onClose,
}: RewardDropListProps): React.JSX.Element {
    const [filter, setFilter] = useState("");
    const [place, setPlace] = useState<MenuPlacement | null>(null);
    const ref = useRef<HTMLDivElement>(null);

    // At the point the wire was let go, as a context menu opens at the pointer.
    useLayoutEffect(() => {
        const size = ref.current?.getBoundingClientRect();
        if (!size) {
            return;
        }
        setPlace(
            placeMenu(
                at,
                { width: size.width, height: size.height },
                { width: window.innerWidth, height: window.innerHeight },
            ),
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps -- The point's two numbers, not the object.
    }, [at.x, at.y]);

    useMenuDismiss(true, () => [ref.current], onClose);

    return createPortal(
        <>
            <PortalMenuStyles />
            <ListStyles />
            <RewardDropListBody
                ref={ref}
                options={options}
                filter={filter}
                onFilter={setFilter}
                onPick={onPick}
                onCreate={onCreate}
                style={
                    place === null
                        ? { visibility: "hidden", left: 0, top: 0 }
                        : {
                              left: place.left,
                              top: place.top,
                              maxHeight: place.maxHeight ?? undefined,
                          }
                }
            />
        </>,
        document.body,
    );
}

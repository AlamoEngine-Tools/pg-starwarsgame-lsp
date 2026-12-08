// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The list a reward's wire opens when it is let go on empty canvas: what the reward can create
// there, the targets it can reach, and one disabled row counting the targets it cannot, with why.
//
// Portalled to the body and placed against the window at the point the wire was let go, as the path
// menu is: a child of the canvas would be scaled by the zoom and clipped by the canvas.

import * as l10n from "@vscode/l10n";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createGlobalStyle } from "styled-components";

import { Icon } from "../shared/Icon";
import { tokensRootCss } from "../shared/tokens";
import { refusalText, type RewardOptions } from "./editor/rewardWiring";
import { type NewTarget, type ReachableTarget } from "./rewardReach";

const ListStyles = createGlobalStyle`
    /* Portalled to the body, so the tokens interpolated into a panel's Shell do not reach it. */
    ${tokensRootCss}
    .reward-drop {
        position: fixed;
        z-index: 40;
        display: flex;
        flex-direction: column;
        width: 260px;
        max-height: 360px;
        padding: var(--space-4) 0;
        border-radius: var(--radius-6);
        border: var(--space-1) solid var(--colour-hover-widget-line);
        background: var(--colour-hover-widget);
        color: var(--colour-hover-widget-ink);
        box-shadow: 0 3px 10px rgba(0, 0, 0, 0.45);
        font-family: var(--font-family-ui);
        font-size: var(--font-size-12);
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
        display: flex;
        align-items: center;
        gap: var(--space-8);
        box-sizing: border-box;
        width: 100%;
        padding: var(--space-4) var(--space-12);
        border: none;
        border-radius: 0;
        background: transparent;
        color: inherit;
        font: inherit;
        text-align: left;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        cursor: pointer;
    }

    .reward-drop button:hover:not(:disabled) {
        background: var(--colour-toolbar-hover);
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
    onClose(): void;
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
    onClose,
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
            className="reward-drop"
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
                    if (e.key === "Escape") {
                        onClose();
                    } else if (e.key === "Enter" && shown[0]) {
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
    const [place, setPlace] = useState<{ left: number; top: number } | null>(
        null,
    );
    const ref = useRef<HTMLDivElement>(null);

    // At the point it was let go, pushed back inside the window where it would run off an edge.
    useLayoutEffect(() => {
        const size = ref.current?.getBoundingClientRect();
        if (!size) {
            return;
        }
        setPlace({
            left: Math.max(0, Math.min(at.x, window.innerWidth - size.width)),
            top: Math.max(0, Math.min(at.y, window.innerHeight - size.height)),
        });
    }, [at.x, at.y]);

    // A press outside, a resize or a wheel closes it, as the path menu does.
    useEffect(() => {
        const onDown = (event: MouseEvent): void => {
            if (!ref.current?.contains(event.target as Node)) {
                onClose();
            }
        };
        window.addEventListener("mousedown", onDown, true);
        window.addEventListener("resize", onClose);
        window.addEventListener("wheel", onClose, true);
        return () => {
            window.removeEventListener("mousedown", onDown, true);
            window.removeEventListener("resize", onClose);
            window.removeEventListener("wheel", onClose, true);
        };
    }, [onClose]);

    return createPortal(
        <>
            <ListStyles />
            <RewardDropListBody
                ref={ref}
                options={options}
                filter={filter}
                onFilter={setFilter}
                onPick={onPick}
                onCreate={onCreate}
                onClose={onClose}
                style={
                    place === null
                        ? { visibility: "hidden", left: 0, top: 0 }
                        : { left: place.left, top: place.top }
                }
            />
        </>,
        document.body,
    );
}

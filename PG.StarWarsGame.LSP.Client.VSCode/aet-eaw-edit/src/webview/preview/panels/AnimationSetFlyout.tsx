// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The list of animation sets (#164), beside the pill in the Animations title: the two sets the game
// would take the clips from, then every other model that has clips, searched by name.

import * as l10n from "@vscode/l10n";
import { type RefObject, useState } from "react";

import type { PreviewAnimationSets } from "../../../protocol/modelPreview";
import { DetailsFlyout } from "../../shared/DetailsFlyout";
import type { AnchorPlacement } from "../../shared/flyoutAnchor";
import { Icon } from "../../shared/Icon";
import {
    type AnimationSetRow,
    currentSetRows,
    otherSetRows,
    setName,
} from "../animationSets";
import { useAnimationSetList } from "../useAnimationSetList";

export interface AnimationSetFlyoutProps {
    at: AnchorPlacement | null;
    flyoutRef: RefObject<HTMLDivElement | null>;
    sets: PreviewAnimationSets;
    /** Whether an object is on stage: a model opened on its own has none to write an override. */
    hasObject: boolean;
    /** A model to play the animations of, or null for the set the game plays. */
    onPick: (model: string | null) => void;
    onClose: () => void;
}

export function AnimationSetFlyout({
    at,
    flyoutRef,
    sets,
    hasObject,
    onPick,
    onClose,
}: AnimationSetFlyoutProps): React.JSX.Element {
    const listed = useAnimationSetList(true);
    const [query, setQuery] = useState("");
    const others = listed === null ? null : otherSetRows(listed, sets, query);

    const row = (entry: AnimationSetRow): React.JSX.Element => (
        <button
            key={`${entry.set}:${entry.name}`}
            type="button"
            className={"anim-set-row" + (entry.active ? " active" : "")}
            data-set={entry.set}
            data-model={entry.name}
            aria-pressed={entry.active}
            disabled={entry.disabledReason !== null}
            title={entry.title}
            // The set that plays is picked already: pressing it only closes the list.
            onClick={() => (entry.active ? onClose() : onPick(entry.pick))}
        >
            <span className="anim-set-text">
                {entry.label !== null && (
                    <span className="anim-set-label">{entry.label}</span>
                )}
                <span className="anim-set-line">
                    <span className="anim-set-name">{entry.name}</span>
                    {(entry.disabledReason ?? entry.detail) !== null && (
                        <span className="anim-set-detail">
                            {entry.disabledReason ?? entry.detail}
                        </span>
                    )}
                </span>
            </span>
            {entry.count !== null && (
                <span className="anim-set-count">{entry.count}</span>
            )}
        </button>
    );

    return (
        <DetailsFlyout
            title={setName(sets.current)}
            at={at}
            ref={flyoutRef}
            className="anim-set-flyout"
            onClose={onClose}
        >
            <div className="anim-set-group">
                <div className="dock-section-title">
                    {l10n.t("Current animation set")}
                </div>
                {currentSetRows(sets, hasObject).map(row)}
            </div>

            <div className="anim-set-group others">
                <div className="dock-section-title">
                    {l10n.t("Other animations")}
                </div>
                <label className="anim-set-field">
                    <Icon name="search" size={13} />
                    <input
                        className="anim-set-search"
                        type="search"
                        aria-label={l10n.t("Search the animation sets")}
                        placeholder={
                            listed === null
                                ? l10n.t("Loading...")
                                : l10n.t("Search {0} models", listed.length)
                        }
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                    />
                </label>
                {others !== null &&
                    (others.length === 0 ? (
                        <div className="field-note">
                            {l10n.t("Nothing matches")}
                        </div>
                    ) : (
                        <div className="anim-set-list">{others.map(row)}</div>
                    ))}
            </div>
        </DetailsFlyout>
    );
}

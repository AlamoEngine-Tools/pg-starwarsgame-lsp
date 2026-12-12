// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The animation set a preview plays (#164): what the pill in the Animations title says, and the rows
// of the list it opens - the two sets the game would take, then every other model that has clips.

import * as l10n from "@vscode/l10n";

import type {
    PreviewAnimationSet,
    PreviewAnimationSets,
} from "../../protocol/modelPreview";

/** A set as it is shown: the model's file name without folder or extension, in capitals. */
export function setName(model: string): string {
    return model
        .trim()
        .replace(/^.*[\\/]/, "")
        .replace(/\.[^.]*$/, "")
        .toUpperCase();
}

export interface AnimationSetPill {
    name: string;
    /** Another set than the game's is playing. */
    chosen: boolean;
    title: string;
}

export function animationSetPill(sets: PreviewAnimationSets): AnimationSetPill {
    const name = setName(sets.current);

    return {
        name,
        chosen: sets.chosen,
        title: sets.chosen
            ? l10n.t(
                  "Animation set - {0}. The game plays {1}.",
                  name,
                  setName((sets.override ?? sets.own).model),
              )
            : l10n.t("Animation set - {0}", name),
    };
}

export interface AnimationSetRow {
    set: "override" | "own" | "other";
    /** What the row stands for, for the two sets the game takes; a model's row has its name alone. */
    label: string | null;
    /** The set's name, empty where the row has no set to offer. */
    name: string;
    /** The tag that names the override. */
    detail: string | null;
    count: number | null;
    /** The set the scene plays. */
    active: boolean;
    /** Why the row cannot be picked, or null where it can. */
    disabledReason: string | null;
    title: string;
    /** What picking the row asks for: a model, or null for the set the game plays. */
    pick: string | null;
}

/**
 * The two sets the game would take the clips from: the object's animation override, then the
 * model's own. The override's row stays where there is none - it is disabled and says why.
 */
export function currentSetRows(
    sets: PreviewAnimationSets,
    hasObject: boolean,
): [AnimationSetRow, AnimationSetRow] {
    const declared = sets.override ?? null;
    const ownName = setName(sets.own.model);
    const overrideLabel = l10n.t("Animation override");
    const ownLabel = l10n.t("Animations");
    const missing = hasObject
        ? l10n.t("None written")
        : l10n.t("No object on stage");

    const override: AnimationSetRow =
        declared === null
            ? {
                  set: "override",
                  label: overrideLabel,
                  name: "",
                  detail: null,
                  count: null,
                  active: false,
                  disabledReason: missing,
                  title: l10n.t("{0} - {1}", overrideLabel, missing),
                  pick: null,
              }
            : {
                  set: "override",
                  label: overrideLabel,
                  name: setName(declared.model),
                  detail: declared.tag ?? null,
                  count: declared.clips,
                  active: !sets.chosen,
                  disabledReason: null,
                  title: l10n.t(
                      "{0} - {1}",
                      overrideLabel,
                      declared.tag ?? setName(declared.model),
                  ),
                  pick: null,
              };

    return [
        override,
        {
            set: "own",
            label: ownLabel,
            name: ownName,
            detail: null,
            count: sets.own.clips,
            active: sets.chosen
                ? setName(sets.current) === ownName
                : declared === null,
            disabledReason: null,
            title: l10n.t("{0} - {1}", ownLabel, ownName),
            // Where an override stands in for it, the model's own set is not what the game plays.
            pick: declared === null ? null : sets.own.model,
        },
    ];
}

/**
 * Every other model that has clips, narrowed to the names that hold the query. A set is marked
 * only while it is the one picked in place of the game's, and the model's own row does not say so.
 */
export function otherSetRows(
    all: readonly PreviewAnimationSet[],
    sets: PreviewAnimationSets,
    query: string,
): AnimationSetRow[] {
    const wanted = query.trim().toUpperCase();
    const current = setName(sets.current);
    const marked = sets.chosen && current !== setName(sets.own.model);

    return all
        .map((entry) => ({ entry, name: setName(entry.model) }))
        .filter(({ name }) => name.includes(wanted))
        .map(({ entry, name }) => ({
            set: "other" as const,
            label: null,
            name,
            detail: null,
            count: entry.clips,
            active: marked && name === current,
            disabledReason: null,
            title: l10n.t("Animation set - {0}", name),
            pick: entry.model,
        }));
}

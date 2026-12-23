// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The search plate on a list's table: what to match and how, and the kinds, factions and origins
// the rows are narrowed to.

import * as l10n from "@vscode/l10n";
import {
    GetSymbolOutlineResult,
    SymbolFactionCount,
    SymbolKindCount,
} from "../../protocol/modBrowser";
import {
    awayFromRest,
    kindChoices,
    factionChoices,
    samePick,
    originChoices,
    originLabel,
    SearchFilter,
} from "../modBrowserModel";
import { PillMultiSelect } from "../shared/PillMultiSelect";
import { SearchPlate } from "../shared/SearchPlate";
import { compileMatcher } from "../shared/searchPattern";
import { toggled } from "./railModel";

/**
 * A list's search (#387): the plate on the table's lower right corner. The pattern and the two pills
 * are the server's - they limit what the list holds - where a column's filter narrows the rows the
 * table has loaded.
 */
export function ListSearch({
    open,
    onOpen,
    pattern,
    search,
    resting,
    pinReason,
    pinned,
    kindsPinned,
    kinds,
    factionsPinned,
    factions,
    layers,
    onPattern,
    onChange,
    onPin,
    onUnpin,
    onPinKinds,
    onUnpinKinds,
    onPinFactions,
    onUnpinFactions,
    onReset,
}: {
    open: boolean;
    onOpen: (open: boolean) => void;
    /** The pattern as typed, which the search takes once the typing settles. */
    pattern: string;
    search: SearchFilter;
    /** The search the list rests at: nothing, or the pinned origins and kinds (#381). */
    resting: SearchFilter;
    /** Why nothing is pinned on this list: it is beneath an entry. */
    pinReason?: string;
    /** The pinned origins; null while nothing is pinned. */
    pinned: string[] | null;
    /** The pinned kinds; null while nothing is pinned. */
    kindsPinned: string[] | null;
    /** Every kind the server counted over the list; none for a list without game objects. */
    kinds: SymbolKindCount[];
    /** The pinned factions; null while nothing is pinned. */
    factionsPinned: string[] | null;
    /** Every faction the server counted over the list; none for a list without game objects. */
    factions: SymbolFactionCount[];
    layers: GetSymbolOutlineResult["layers"];
    onPattern: (pattern: string) => void;
    onChange: (patch: Partial<SearchFilter>) => void;
    onPin: () => void;
    onUnpin: () => void;
    onPinKinds: () => void;
    onUnpinKinds: () => void;
    onPinFactions: () => void;
    onUnpinFactions: () => void;
    onReset: () => void;
}): React.JSX.Element {
    const picked = (
        values: readonly string[],
        none: string,
        one: (value: string) => string,
        many: string,
    ): string =>
        values.length === 0
            ? none
            : values.length === 1
              ? one(values[0])
              : many;
    const origins = picked(
        search.origins,
        l10n.t("All origins"),
        (origin) => originLabel(origin, null, layers),
        l10n.t("{0} origins", search.origins.length),
    );
    // A list without a game object behaves like no kind: the server narrows it by none, the pinned
    // ones included, so the pill shows none and is disabled. A pick of the reader's own stays, to be
    // taken back.
    const noKinds = kinds.length === 0 && samePick(search.kinds, resting.kinds);
    const kindsShown = noKinds ? [] : search.kinds;
    const behaves = picked(
        kindsShown,
        l10n.t("All kinds"),
        (kind) => kind,
        l10n.t("{0} kinds", kindsShown.length),
    );
    // As the kinds: a list that names no faction - one without a game object, or whose objects
    // have no affiliation - has none to narrow by, so the pill is disabled and shows none, a pick
    // of the reader's own excepted.
    const noFactions =
        factions.length === 0 && samePick(search.factions, resting.factions);
    const factionsShown = noFactions ? [] : search.factions;
    const affiliation = picked(
        factionsShown,
        l10n.t("All factions"),
        (faction) => faction,
        l10n.t("{0} factions", factionsShown.length),
    );
    return (
        <SearchPlate
            open={open}
            pattern={pattern}
            mode={search.mode}
            filtered={awayFromRest({ ...search, query: pattern }, resting)}
            // Compiled here as well as on the server, to say why a regular expression finds nothing.
            error={compileMatcher(pattern, search.mode).error}
            placeholder={l10n.t("Search by name")}
            title={l10n.t("Search the list")}
            resetLabel={l10n.t("Clear the search")}
            memoKey="modBrowser.searchPlate"
            onPattern={onPattern}
            onMode={(mode) => onChange({ mode })}
            onOpen={onOpen}
            onReset={onReset}
            pills={
                <>
                    <PillMultiSelect
                        icon="behaviour"
                        values={kindsShown}
                        shown={behaves}
                        title={l10n.t(
                            "{0} - {1}",
                            l10n.t("Behaves like"),
                            behaves,
                        )}
                        options={kindChoices(kinds, search.kinds).map((k) => ({
                            value: k.kind,
                            label: k.label,
                            disabledReason: k.disabled
                                ? l10n.t("None")
                                : undefined,
                        }))}
                        disabled={noKinds}
                        disabledReason={l10n.t(
                            "Only a game object behaves like a kind",
                        )}
                        clearLabel={l10n.t(
                            "Clear the filter - {0}",
                            l10n.t("Behaves like"),
                        )}
                        pin={{
                            values: kindsPinned,
                            name: l10n.t("Behaves like"),
                            disabledReason: pinReason,
                            onPin: onPinKinds,
                            onUnpin: onUnpinKinds,
                        }}
                        onToggle={(kind) =>
                            onChange({ kinds: toggled(search.kinds, kind) })
                        }
                        onClear={() => onChange({ kinds: kindsPinned ?? [] })}
                    />
                    <PillMultiSelect
                        icon="affiliation"
                        values={factionsShown}
                        shown={affiliation}
                        title={l10n.t(
                            "{0} - {1}",
                            l10n.t("Affiliation"),
                            affiliation,
                        )}
                        options={factionChoices(factions, search.factions).map(
                            (f) => ({
                                value: f.faction,
                                label: f.label,
                                disabledReason: f.disabled
                                    ? l10n.t("None")
                                    : undefined,
                            }),
                        )}
                        disabled={noFactions}
                        disabledReason={
                            kinds.length === 0
                                ? l10n.t(
                                      "Only a game object has an affiliation",
                                  )
                                : l10n.t("No affiliations")
                        }
                        clearLabel={l10n.t(
                            "Clear the filter - {0}",
                            l10n.t("Affiliation"),
                        )}
                        pin={{
                            values: factionsPinned,
                            name: l10n.t("Affiliation"),
                            disabledReason: pinReason,
                            onPin: onPinFactions,
                            onUnpin: onUnpinFactions,
                        }}
                        onToggle={(faction) =>
                            onChange({
                                factions: toggled(search.factions, faction),
                            })
                        }
                        onClear={() =>
                            onChange({ factions: factionsPinned ?? [] })
                        }
                    />
                    <PillMultiSelect
                        icon="origin"
                        values={search.origins}
                        shown={origins}
                        title={l10n.t("{0} - {1}", l10n.t("Origin"), origins)}
                        options={originChoices(layers).map((origin) => ({
                            value: origin,
                            label: originLabel(origin, null, layers),
                        }))}
                        clearLabel={l10n.t(
                            "Clear the filter - {0}",
                            l10n.t("Origin"),
                        )}
                        pin={{
                            values: pinned,
                            name: l10n.t("Origin"),
                            disabledReason: pinReason,
                            onPin,
                            onUnpin,
                        }}
                        onToggle={(origin) =>
                            onChange({
                                origins: toggled(search.origins, origin),
                            })
                        }
                        onClear={() => onChange({ origins: pinned ?? [] })}
                    />
                </>
            }
        />
    );
}

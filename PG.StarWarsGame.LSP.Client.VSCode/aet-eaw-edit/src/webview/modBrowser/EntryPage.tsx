// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What an entry's tab shows - its preview tiles or its card - and the menu an entry opens in the
// rail and the list.

import * as l10n from "@vscode/l10n";
import { useCallback, useEffect, useState } from "react";
import { GET_ENCYCLOPEDIA_ENTRY } from "../../protocol/encyclopedia";
import type { GetEncyclopediaEntryResult } from "../../protocol/encyclopedia";
import {
    GET_SYMBOL_PREVIEW_TILE,
    GetSymbolNodeResult,
    GetSymbolOutlineResult,
    GetSymbolPreviewResult,
    SymbolRow,
} from "../../protocol/modBrowser";
import { pickShipName } from "../../shipNamePick";
import { EncyclopediaCard } from "../encyclopediaCard";
import { factionModes, factionSlotOf } from "../encyclopediaModes";
import { menuAction, RowMenuFrame } from "../shared/RowMenu";
import { ActionChoice, openLocationMessage } from "../modBrowserModel";
import type { Arranging } from "../modBrowserArrange";
import { PreviewPage } from "../modBrowserPreview";
import { Field } from "../shared/Field";
import { ModeSelector } from "../shared/ModeSelector";
import { loadModelDetail, post, readings, request } from "./host";
import { type EntryNode } from "./railModel";

/** The card at twice the game's size: legible, and still small enough to sit beside the header. */
const CARD_ZOOM = 2;

/**
 * The ship name drawn for each object, kept for the panel's life - the encyclopedia panel's rule:
 * the engine picks at random, and re-picking on every open would reshuffle the card.
 */
const shipNames = new Map<string, string | null>();

/** The context menu of an entry or of a campaign set: each item with the key that does the same, a disabled one with why. */
export function EntryMenu({
    x,
    y,
    anchorKey = "",
    choices,
    onAct,
    onClose,
}: {
    x: number;
    y: number;
    /** The table row the menu follows; none for one opened in the rail. */
    anchorKey?: string;
    choices: ActionChoice[][];
    onAct: (action: string) => void;
    onClose: () => void;
}): React.JSX.Element {
    return (
        <RowMenuFrame
            x={x}
            y={y}
            anchorKey={anchorKey}
            onClose={onClose}
            focusFirst
        >
            {choices.map((group, g) => (
                <div key={g} className="menu-group">
                    {g > 0 && <div className="sep" />}
                    {group.map((c) => (
                        <button
                            key={c.action}
                            type="button"
                            role="menuitem"
                            disabled={c.disabled}
                            onClick={menuAction(() => onAct(c.action), onClose)}
                        >
                            {c.label}
                            <span className="keys">
                                {c.disabled ? c.reason : c.keys}
                            </span>
                        </button>
                    ))}
                </div>
            ))}
        </RowMenuFrame>
    );
}

/**
 * An open tab's content: the preview the server's adapter lists. An entry whose preview would be its
 * header alone has none, and is only ever selected; a tab can still meet one when the index changes
 * under it, and then says so.
 */
export function TabContent({
    node,
    preview,
    result,
    layers,
    onOpen,
    onAct,
    onRemoveTile,
    arranging,
}: {
    node: EntryNode;
    preview: GetSymbolPreviewResult | undefined;
    result: GetSymbolNodeResult | null;
    layers: GetSymbolOutlineResult["layers"];
    onOpen: (node: EntryNode) => void;
    onAct: (action: string) => void;
    /** Takes a removed tile out of the page's saved layout. */
    onRemoveTile: (preview: GetSymbolPreviewResult, id: string) => void;
    /** The arrange mode of the entry's page, while it is on (#347). */
    arranging?: Arranging;
}): React.JSX.Element {
    // Reached from this entry, so the way back is this entry.
    const reached = (row: SymbolRow): EntryNode => ({
        kind: "entry",
        key: `${node.key}\n${row.id}`,
        page: row.page ?? node.page,
        row,
        trail: [...node.trail, node],
    });
    // A tile the page left pending, asked for by its id; a new page of the entry asks again.
    const entryPage = node.page;
    const entryId = node.row.id;
    const loadTile = useCallback(
        (tile: string) =>
            request(GET_SYMBOL_PREVIEW_TILE, {
                page: entryPage,
                id: entryId,
                tile,
            }),
        [entryPage, entryId],
    );
    const openBase = (base: string) =>
        onOpen(
            reached({
                id: base,
                name: base,
                kinds: [],
                origin: "",
                overrides: [],
                page: node.page,
            }),
        );

    if (preview === undefined) {
        return <p className="empty">{l10n.t("Loading...")}</p>;
    }
    if (!preview.adapter) {
        return <p className="empty">{l10n.t("No preview for this type")}</p>;
    }
    return (
        <PreviewPage
            tiles={preview.tiles}
            columns={preview.columns ?? 6}
            rows={preview.rows ?? 6}
            actions={result?.actions}
            layers={layers}
            handlers={{
                onOpenRow: (row) => onOpen(reached(row)),
                onOpenBase: openBase,
                onOpenLocation: (location) =>
                    post(openLocationMessage(location)),
                onAct,
                card: (objectId, width) => (
                    <CardSection objectId={objectId} fitWidth={width} />
                ),
                modelDetail: loadModelDetail,
                texture: readings.texture,
                sound: readings.sound,
                onRemoveTile: (id) => onRemoveTile(preview, id),
                tile: loadTile,
            }}
            arranging={arranging}
        />
    );
}

/**
 * The object's encyclopedia card with its faction switch, asked for when the entry opens. In a
 * preview tile it is scaled to the tile's width, never above twice the game's size.
 */
function CardSection({
    objectId,
    fitWidth,
}: {
    objectId: string;
    fitWidth?: number;
}): React.JSX.Element {
    const [card, setCard] = useState<GetEncyclopediaEntryResult | null>(null);
    const [factionSlot, setFactionSlot] = useState(0);

    useEffect(() => {
        let live = true;
        setCard(null);
        void request(GET_ENCYCLOPEDIA_ENTRY, {
            objectId,
        }).then((result) => {
            if (live) {
                setCard(result);
            }
        });
        return () => {
            live = false;
        };
    }, [objectId]);

    if (card === null) {
        return <p className="empty">{l10n.t("Loading...")}</p>;
    }
    if (!card.found) {
        return (
            <p className="empty">
                {l10n.t("No encyclopedia entry for '{0}'.", objectId)}
            </p>
        );
    }

    if (!shipNames.has(objectId)) {
        shipNames.set(objectId, pickShipName(card.shipNames?.names ?? []));
    }
    const shipName = shipNames.get(objectId) ?? null;
    const zoom = fitWidth
        ? Math.min(CARD_ZOOM, fitWidth / card.layout.width)
        : CARD_ZOOM;

    return (
        <div className="card">
            <EncyclopediaCard
                entry={
                    shipName === null ? card : { ...card, unitClass: shipName }
                }
                zoom={zoom}
                factionSlot={factionSlot}
            />
            <Field label={l10n.t("Faction frame")}>
                <ModeSelector
                    label={l10n.t("Faction frame")}
                    value={String(factionSlot)}
                    options={factionModes(card.chrome?.factionFrames ?? [])}
                    onSelect={(id) => setFactionSlot(factionSlotOf(id))}
                />
            </Field>
        </div>
    );
}

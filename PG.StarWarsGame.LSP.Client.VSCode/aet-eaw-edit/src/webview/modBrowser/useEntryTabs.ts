// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The Mod Browser's tabs: the entries open beside the table, each with its preview or its grid, and
// the arranging of an entry's page (#347).

import { useEffect, useRef, useState } from "react";
import {
    GET_SYMBOL_PREVIEW,
    GetSymbolPreviewResult,
    SET_TILE_LAYOUT,
    TileLayout,
} from "../../protocol/modBrowser";
import { newTilesNotice, withoutTile } from "../modBrowserModel";
import type { Arranging } from "../modBrowserArrange";
import { NO_TABS, Tabs } from "../shared/editorTabs";
import { request } from "./host";
import { type EntryNode, tabKey } from "./railModel";

export function useEntryTabs() {
    const [tabs, setTabs] = useState<Tabs<EntryNode>>(NO_TABS);
    /** The language each open grid shows alone (#386): the one its file was opened beneath, or none. */
    const [gridLanguage, setGridLanguage] = useState<
        Record<string, string | null>
    >({});
    /** Each opened entry's preview, by its tab. */
    const [previews, setPreviews] = useState<
        Record<string, GetSymbolPreviewResult>
    >({});
    /** Whether the open entry's page is being arranged (#347); left when another tab opens. */
    const [arranging, setArranging] = useState(false);
    /** The latest layout save: an answer to an older one never overwrites what was changed since. */
    const layoutSaves = useRef(0);
    // Arranging is of the entry on screen: another tab leaves it.
    useEffect(() => setArranging(false), [tabs.active]);

    /** The entry's preview, asked for once per entry, and again when the index has changed (`again`). */
    const fetchPreview = async (
        node: EntryNode,
        again = false,
    ): Promise<void> => {
        const key = tabKey(node);
        if (previews[key] && !again) {
            return;
        }
        const result = await request(GET_SYMBOL_PREVIEW, {
            page: node.page,
            id: node.row.id,
        });
        setPreviews((known) => ({
            ...known,
            [key]: result ?? { adapter: null, tiles: [] },
        }));
    };

    /**
     * Keeps a layout as the page's, or resets the page with none (#347). The open preview takes it
     * at once; the layout is the page's, so every open entry of that page is then asked for again,
     * the one on screen first.
     */
    const saveLayout = async (
        node: EntryNode,
        preview: GetSymbolPreviewResult,
        layout: TileLayout | null,
    ): Promise<void> => {
        if (!preview.page) {
            return;
        }
        const key = tabKey(node);
        const save = ++layoutSaves.current;
        if (layout) {
            setPreviews((known) => ({
                ...known,
                [key]: {
                    ...(known[key] ?? preview),
                    layout,
                    columns: layout.columns,
                    saved: true,
                },
            }));
        }
        await request(SET_TILE_LAYOUT, { page: preview.page, layout });
        if (save !== layoutSaves.current) {
            return;
        }
        setPreviews((known) =>
            Object.fromEntries(
                Object.entries(known).filter(
                    ([k, p]) => k === key || p.page !== preview.page,
                ),
            ),
        );
        await fetchPreview(node, true);
    };

    /** Takes a removed tile out of the page's saved layout (#347). */
    const removeTile = (
        node: EntryNode,
        preview: GetSymbolPreviewResult,
        id: string,
    ): Promise<void> =>
        preview.layout
            ? saveLayout(node, preview, withoutTile(preview.layout, id))
            : Promise.resolve();

    /** The entry on screen; null while the table's tab is. */
    const activeTab =
        tabs.previews.find((t) => t.key === tabs.active)?.item ?? null;
    const activePreview = activeTab ? previews[tabKey(activeTab)] : undefined;
    // The tiles the open entry's page gained since its layout was saved (#347).
    const newTiles = activeTab
        ? newTilesNotice(activePreview?.newTiles ?? [])
        : null;
    /** The arrange mode of the entry on screen, while it is on and its page has a layout. */
    const arrangement: Arranging | undefined =
        arranging && activeTab && activePreview?.layout && activePreview.page
            ? {
                  layout: activePreview.layout,
                  defaults: activePreview.defaultLayout ?? activePreview.layout,
                  newTiles: activePreview.newTiles ?? [],
                  saved: activePreview.saved ?? false,
                  page: activePreview.page,
                  onChange: (layout) =>
                      void saveLayout(activeTab, activePreview, layout),
                  onReset: () =>
                      void saveLayout(activeTab, activePreview, null),
                  onDone: () => setArranging(false),
              }
            : undefined;

    /** Another outline: every tab closes, and the previews go with them. */
    const reset = (): void => {
        setTabs(NO_TABS);
        setPreviews({});
    };

    return {
        tabs,
        setTabs,
        gridLanguage,
        setGridLanguage,
        previews,
        setPreviews,
        arranging,
        setArranging,
        fetchPreview,
        removeTile,
        activeTab,
        activePreview,
        newTiles,
        arrangement,
        reset,
    };
}

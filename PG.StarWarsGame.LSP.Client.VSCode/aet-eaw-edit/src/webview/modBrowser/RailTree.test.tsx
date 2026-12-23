// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import type { SymbolRelation, SymbolRow } from "../../protocol/modBrowser";
import {
    entryOf,
    relationOf,
    type ListNode,
    type RailItem,
    type RailRow,
} from "./railModel";
import { RailTree } from "./RailTree";
import type { BrowserRail } from "./useBrowserRail";

const LIST: ListNode = {
    kind: "list",
    key: "objects",
    page: "GameObjects",
    label: "Game Objects",
    count: 5_000,
    trail: [],
};

/** The rail with one list unfolded, 5,000 entries beneath it, and the keys on the row at `focus`. */
function railAt(focus: number): BrowserRail {
    const entries = Array.from({ length: 5_000 }, (_, i): RailRow => {
        const row: SymbolRow = {
            id: `Unit_${i}`,
            name: `Unit_${i}`,
            kinds: [],
            origin: "Base",
            overrides: [],
            page: "GameObject",
        };
        const node = entryOf(LIST, row);
        return {
            key: node.key,
            node,
            depth: 1,
            open: false,
            inert: false,
            atLimit: false,
        };
    });
    const rows: RailRow[] = [
        {
            key: LIST.key,
            node: LIST,
            depth: 0,
            open: true,
            inert: false,
            atLimit: false,
        },
        ...entries,
    ];
    const none = (): undefined => undefined;
    return {
        rows,
        focused: rows[focus],
        current: null,
        pinned: 3,
        railRef: { current: null },
        railWidth: { handleProps: {} },
        expandable: () => true,
        onRailKey: none,
        setFocusKey: none,
        chooseRow: none,
        unpin: none,
        toggle: none,
    } as unknown as BrowserRail;
}

/** The rail as drawn before it is measured: no row is in view yet. */
const drawn = (focus: number): string =>
    renderToStaticMarkup(
        <RailTree
            rail={railAt(focus)}
            onOpen={() => undefined}
            onMenu={() => undefined}
            onSetMenu={() => undefined}
        />,
    );

/** The opening tag of the row at a place in the rail. */
const rowTag = (html: string, index: number): string =>
    html.match(
        new RegExp(`<div role="treeitem" data-index="${index}"[^>]*>`),
    )?.[0] ?? "";

/** A row of the rail whole, from its opening tag to the next row's. */
const rowHtml = (html: string, index: number): string => {
    const from = html.indexOf(rowTag(html, index));
    const to = html.indexOf('<div role="treeitem"', from + 1);
    return html.slice(from, to < 0 ? undefined : to);
};

/**
 * The rail with one entry of an outline's list unfolded down to an entry of one of its relations, and
 * the row of what is left of the list, with the keys on the row at `focus`.
 */
function railDeep(focus: number): BrowserRail {
    const unit = (id: string): SymbolRow => ({
        id,
        name: id,
        kinds: [],
        origin: "Base",
        overrides: [],
        page: "xml:GameObjectType",
    });
    const entry = entryOf(LIST, unit("Unit_0"));
    const relation = relationOf(entry, {
        relation: "referencedBy",
        count: 1,
    } as SymbolRelation);
    const nodes: RailItem[] = [
        LIST,
        entry,
        relation,
        entryOf(relation, unit("Unit_1")),
    ];
    const rows: RailRow[] = nodes.map((node, depth): RailRow => ({
        key: node.key,
        node,
        depth,
        open: depth < 3,
        inert: false,
        atLimit: false,
    }));
    rows.push({
        key: `${LIST.key}\nmore`,
        node: LIST,
        depth: 1,
        open: false,
        inert: false,
        atLimit: false,
        more: 12,
    });
    return {
        ...railAt(0),
        rows,
        focused: rows[focus],
    } as unknown as BrowserRail;
}

describe("RailTree", () => {
    it("draws the rows in view, not every row of an unfolded list", () => {
        const rows = drawn(4_000).match(/role="treeitem"/g) ?? [];
        assert.ok(rows.length < 100, `${rows.length} rows drawn`);
    });

    it("draws the row the keys are on wherever it is, and the path above it", () => {
        const html = drawn(4_000);
        assert.match(rowTag(html, 4_000), /tabindex="0"/);
        assert.notEqual(rowTag(html, 0), "");
    });

    it("keeps the rail as tall as all of its rows, drawn or not", () => {
        const html = drawn(4_000);
        const room = [
            ...html.matchAll(/class="rail-gap"[^>]*style="height:(\d+)px"/g),
        ].reduce((sum, gap) => sum + Number(gap[1]), 0);
        const rows = (html.match(/role="treeitem"/g) ?? []).length;
        // The list's own row is 32 pixels tall, each of its entries 24.
        assert.equal(room + 32 + (rows - 1) * 24, 32 + 5_000 * 24);
    });

    it("says where a row stands among the rows beside it, drawn or not", () => {
        const tag = rowTag(drawn(4_000), 4_000);
        assert.match(tag, /aria-posinset="4000"/);
        assert.match(tag, /aria-setsize="5000"/);
    });

    // The list's icon covers its own entries; below an entry the rows are of several types, and
    // each says which by its icon.
    it("draws no icon on an entry right under its list, and one on every row below it", () => {
        // Before it is measured the rail draws the row the keys are on and the path above it.
        const withKeysOn = (focus: number): string =>
            renderToStaticMarkup(
                <RailTree
                    rail={railDeep(focus)}
                    onOpen={() => undefined}
                    onMenu={() => undefined}
                    onSetMenu={() => undefined}
                />,
            );
        const deep = withKeysOn(3);
        const left = withKeysOn(4);
        const pictured = [
            [deep, 0],
            [deep, 1],
            [deep, 2],
            [deep, 3],
            [left, 4],
        ].map(([html, index]) => ({
            icon: rowHtml(html as string, index as number).includes(
                'class="node-icon"',
            ),
            bare: /class="[^"]*\bno-icon\b/.test(
                rowTag(html as string, index as number),
            ),
        }));
        assert.deepEqual(pictured, [
            { icon: true, bare: false },
            { icon: false, bare: true },
            { icon: true, bare: false },
            { icon: true, bare: false },
            // What is left of the list stands among its entries, so its words start where theirs do.
            { icon: false, bare: true },
        ]);
    });
});

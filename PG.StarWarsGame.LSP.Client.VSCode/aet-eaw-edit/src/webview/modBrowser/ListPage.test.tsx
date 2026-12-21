// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import type { SymbolRow } from "../../protocol/modBrowser";
import { ListPage } from "./ListPage";

const ROWS: SymbolRow[] = Array.from({ length: 5_000 }, (_, i) => ({
    id: `Unit_${i}`,
    name: `Unit_${i}`,
    kinds: [],
    origin: "Base",
    overrides: [],
    page: "GameObject",
}));

describe("ListPage", () => {
    it("draws the rows in view, not every row of a long list", () => {
        const none = (): undefined => undefined;
        const html = renderToStaticMarkup(
            <ListPage
                label="Game Objects"
                rows={ROWS}
                loaded={ROWS.length}
                total={ROWS.length}
                loading={false}
                layers={[]}
                selectedId={null}
                sightId={null}
                onSighted={none}
                nodeOf={none}
                onHover={none}
                onSelect={none}
                onAct={none}
                onMenu={none}
                onMore={none}
                onAll={none}
                whole
                sort={null}
                onSort={none}
                layout={{ order: ["name"], widths: {} }}
                onResize={none}
                onMove={none}
                filter={none}
                filtered={false}
                onClearFilters={none}
                search={null}
                columnKeys={["name"]}
                valueLabel="Value"
                groupLabel="Campaign set"
                valueOf={(row) => row.value ?? ""}
            />,
        );
        const rows = html.match(/data-row-index=/g) ?? [];
        assert.ok(rows.length < 100, `${rows.length} rows drawn`);
    });
});

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import type { PreviewTile } from "../protocol/modBrowser";
import { PreviewPage, type PreviewHandlers } from "./modBrowserPreview";

/** A reading that never arrives: the page as it is drawn before any answer. */
const never = <T,>(): Promise<T> => new Promise<T>(() => undefined);

const HANDLERS: PreviewHandlers = {
    onOpenRow: () => undefined,
    onOpenBase: () => undefined,
    onOpenLocation: () => undefined,
    onAct: () => undefined,
    card: () => null,
    modelDetail: never,
    texture: never,
    sound: never,
    onRemoveTile: () => undefined,
    tile: never,
};

/** The page drawn with one Problems tile. */
function page(tile: Partial<PreviewTile>): string {
    return renderToStaticMarkup(
        <PreviewPage
            tiles={[
                {
                    kind: "problems",
                    id: "problems",
                    x: 0,
                    y: 0,
                    width: 2,
                    height: 2,
                    ...tile,
                },
            ]}
            columns={6}
            rows={6}
            actions={undefined}
            layers={[]}
            handlers={HANDLERS}
        />,
    );
}

describe("the preview's Problems tile", () => {
    it("stands in its place, busy, while its problems are asked for", () => {
        const html = page({ state: "pending" });
        assert.match(html, /aria-label="Problems"[^>]*aria-busy="true"/);
        assert.match(html, />Loading\.\.\.</);
    });

    it("places a problem at its line and its column", () => {
        const html = page({
            count: 1,
            entries: [
                {
                    name: "<Prv_Col_Unknown_Tag> is not a known SpaceUnit tag.",
                    detail: "aetswg-001-0001",
                    severity: "warning",
                    location: {
                        uri: "file:///c%3A/mod/Data/XML/Units.xml",
                        line: 3,
                        column: 4,
                    },
                },
            ],
        });
        assert.match(html, /\[Ln 4, Col 5\]/);
    });
});

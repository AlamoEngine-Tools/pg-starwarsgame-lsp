// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import { type Enablement } from "./Button";
import { PillSelect } from "./PillSelect";

const LEVELS = [
    { value: 0, label: "0 (12 meshes, 340 tris)" },
    { value: 2, label: "2 (12 meshes, 1,882 tris)" },
];

function pill(props: {
    value?: number;
    disabled?: boolean;
    className?: string;
    clear?: { label: string; resting: number };
    /** The value pinned, null for none; absent on a pill that keeps no pin. */
    pinned?: number | null;
}): string {
    const enablement: Enablement =
        props.disabled === undefined
            ? {}
            : { disabled: props.disabled, disabledReason: "Follows the hull" };

    return renderToStaticMarkup(
        <PillSelect
            icon="detail"
            value={props.value ?? 2}
            options={LEVELS}
            title="LOD 2 (12 meshes, 1,882 tris)"
            className={props.className}
            clear={props.clear}
            pin={
                props.pinned === undefined
                    ? undefined
                    : {
                          value: props.pinned,
                          name: "LOD",
                          onPin: () => undefined,
                          onUnpin: () => undefined,
                      }
            }
            {...enablement}
            onPick={() => undefined}
        />,
    );
}

describe("PillSelect", () => {
    it("shows the value alone in the pill and the long form in the list", () => {
        const html = pill({});

        assert.match(html, /<span class="pill-value">2<\/span>/);
        assert.match(
            html,
            /<option value="0">0 \(12 meshes, 340 tris\)<\/option>/,
        );
        assert.match(
            html,
            /<option value="2" selected="">2 \(12 meshes, 1,882 tris\)<\/option>/,
        );
    });

    it("says what it holds as a tooltip, and names the list by it", () => {
        const html = pill({});

        assert.match(
            html,
            /<div class="pill-select" title="LOD 2 \(12 meshes, 1,882 tris\)"/,
        );
        assert.match(
            html,
            /<select[^>]*aria-label="LOD 2 \(12 meshes, 1,882 tris\)"/,
        );
    });

    it("draws the glyph for what it picks and the mark of a list", () => {
        const html = pill({});

        assert.equal(html.match(/<svg/g)?.length, 2, html);
        assert.match(html, /<span class="pill-mark" aria-hidden="true"><svg/);
    });

    it("takes a class for the host to place it by", () => {
        assert.match(
            pill({ className: "detail" }),
            /class="pill-select detail"/,
        );
    });

    it("stays on screen when it cannot be used, and says why", () => {
        const html = pill({ disabled: true });

        assert.match(
            html,
            /<div class="pill-select disabled" title="Follows the hull"/,
        );
        assert.match(html, /<select[^>]* disabled=""/);
        assert.match(html, /<span class="pill-value">2<\/span>/);
    });

    it("is usable when the reason to disable it does not hold", () => {
        const html = pill({ disabled: false });

        assert.equal(/ disabled=""/.test(html), false, html);
        assert.match(html, /title="LOD 2 \(12 meshes, 1,882 tris\)"/);
    });

    it("shows a value the list does not hold as it is", () => {
        assert.match(pill({ value: 5 }), /<span class="pill-value">5<\/span>/);
    });

    it("has no clear button unless it is a filter with a resting value", () => {
        assert.doesNotMatch(pill({}), /pill-clear/);
    });

    it("carries the accent and a live clear button away from its resting value", () => {
        const html = pill({ clear: { label: "Clear the LOD", resting: 0 } });

        assert.match(html, /class="pill-select set"/);
        assert.match(
            html,
            /<button type="button" class="icon-btn pill-clear" title="Clear the LOD"/,
        );
        assert.doesNotMatch(html, /pill-clear"[^>]*disabled/);
    });

    it("keeps the clear button at its resting value, disabled with the reason", () => {
        const html = pill({
            value: 0,
            clear: { label: "Clear the LOD", resting: 0 },
        });

        assert.match(html, /class="pill-select"/);
        assert.match(
            html,
            /pill-clear" title="Clear the LOD - nothing is set"[^>]*disabled=""/,
        );
    });

    describe("with a pin (#381)", () => {
        const clear = { label: "Clear the LOD", resting: 0 };
        /** The pin's row: the last of the list, behind a separator. */
        const row = (html: string): string =>
            /<hr\/><option[^>]*>[^<]*<\/option><\/select>/.exec(html)?.[0] ??
            "";

        it("has no pin row on a pill that keeps no pin", () => {
            assert.doesNotMatch(pill({ clear }), /<hr/);
        });

        it("offers the pick as the last row of the list, behind a separator", () => {
            const html = row(pill({ clear, pinned: null }));

            assert.match(html, />Pin the selection</);
            assert.doesNotMatch(html, /disabled=""/);
        });

        it("has nothing to pin at the value that narrows nothing, and says so", () => {
            const html = row(pill({ value: 0, clear, pinned: null }));

            assert.match(html, /disabled=""/);
            assert.match(html, />Pin the selection - nothing picked</);
        });

        it("unpins at the pin, and marks the pill", () => {
            const html = pill({ value: 2, clear, pinned: 2 });

            assert.match(row(html), />Unpin</);
            assert.match(
                html,
                /<span class="pill-pinned" aria-hidden="true"><svg/,
            );
            assert.match(
                html,
                /pill-clear" title="LOD - at the pin"[^>]*disabled=""/,
            );
        });

        it("replaces the pin away from it, and its clear button goes back to it", () => {
            const html = pill({ value: 0, clear, pinned: 2 });

            assert.match(row(html), />Replace the pin - nothing picked</);
            assert.match(row(html), /disabled=""/);
            assert.match(html, /pill-clear" title="Back to the pin - LOD"/);
            assert.doesNotMatch(html, /pill-clear"[^>]*disabled/);
        });
    });
});

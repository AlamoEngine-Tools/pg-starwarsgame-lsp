// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import { type Enablement } from "./Button";
import { PillMultiSelect } from "./PillMultiSelect";

const pill = (props: {
    values?: string[];
    open?: boolean;
    disabledReason?: string;
}): string => {
    const enablement: Enablement =
        props.disabledReason === undefined
            ? {}
            : { disabled: true, disabledReason: props.disabledReason };

    return renderToStaticMarkup(
        <PillMultiSelect
            icon="behaviour"
            values={props.values ?? []}
            shown="All kinds"
            options={[
                { value: "Hero", label: "Hero (30)" },
                {
                    value: "Planet",
                    label: "Planet (0)",
                    disabledReason: "None in this list",
                },
            ]}
            title="Behaves like - All kinds"
            startOpen={props.open}
            {...enablement}
            onToggle={() => undefined}
        />,
    );
};

describe("PillMultiSelect", () => {
    it("is one button that says what is picked, with no list while closed", () => {
        const html = pill({});

        assert.match(html, /<span class="pill-value">All kinds<\/span>/);
        assert.match(
            html,
            /<button[^>]*aria-haspopup="true"[^>]*aria-expanded="false"/,
        );
        assert.doesNotMatch(html, /pill-flyout/);
        assert.doesNotMatch(html, /pill-select set/);
    });

    it("carries the accent once a value is picked", () => {
        assert.match(pill({ values: ["Hero"] }), /class="pill-select set"/);
    });

    it("lists every option with its state, one that has no row disabled with the reason", () => {
        const html = pill({ values: ["Hero"], open: true });

        assert.match(
            html,
            /<input type="checkbox" checked="" value="Hero"\/><span>Hero \(30\)/,
        );
        assert.match(
            html,
            /<label class="check-field" title="None in this list"><input type="checkbox" disabled="" value="Planet"\/><span>Planet \(0\)/,
        );
    });

    it("lists the picked values nearest the field, last in a list that opens upward", () => {
        const order = (values: string[]): string[] =>
            [
                ...pill({ values, open: true }).matchAll(
                    /<span>([A-Z][a-z]+) \(/g,
                ),
            ].map((match) => match[1]);

        assert.deepEqual(order([]), ["Hero", "Planet"]);
        assert.deepEqual(order(["Hero"]), ["Planet", "Hero"]);
        assert.deepEqual(order(["Hero", "Planet"]), ["Hero", "Planet"]);

        // A block of its own, which the rest of the list scrolls above.
        assert.match(
            pill({ values: ["Hero"], open: true }),
            /<div class="pill-rest"><label[^>]*>.*Planet.*<\/label><\/div><div class="pill-picked"><label[^>]*>.*Hero/,
        );
    });

    it("says why it is disabled in place of its title", () => {
        const html = pill({
            disabledReason: "Only a game object behaves like a kind",
        });

        assert.match(html, /class="pill-select disabled"/);
        assert.match(html, /<button[^>]*disabled=""/);
        assert.match(html, /title="Only a game object behaves like a kind"/);
    });
});

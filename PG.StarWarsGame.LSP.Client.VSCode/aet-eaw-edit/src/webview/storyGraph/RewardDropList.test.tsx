// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import type { StoryGraphNodeDto } from "../../protocol";
import { type RewardOptions } from "./editor/rewardWiring";
import { RewardDropListBody } from "./RewardDropList";

const noop = (): void => undefined;

const node = (label: string, kind = "Event"): StoryGraphNodeDto => ({
    id: `t#${label.toLowerCase()}`,
    kind,
    label,
    reachable: true,
});

const options: RewardOptions = {
    source: node("Source"),
    summary: {
        reachable: [
            { node: node("Ambush"), position: 0, value: "Ambush" },
            { node: node("Finale"), position: 0, value: "Finale" },
        ],
        outOfReach: 3,
        refusals: ["otherPlotFile", "notAnEvent"],
    },
    created: [
        {
            kind: "flagReader",
            position: 0,
            flag: null,
            eventType: "STORY_FLAG",
        },
        { kind: "namedEvent", position: 1, name: "New_Event" },
    ],
};

const render = (filter: string): string =>
    renderToStaticMarkup(
        <RewardDropListBody
            options={options}
            filter={filter}
            onFilter={noop}
            onPick={noop}
            onCreate={noop}
            onClose={noop}
        />,
    );

describe("RewardDropListBody", () => {
    it("offers New and Existing, and counts what is out of reach on one disabled row", () => {
        const html = render("");
        assert.match(html, />New</);
        assert.match(html, />Existing</);
        assert.equal(
            html.match(/data-testid="reward-drop-existing"/g)?.length,
            2,
        );
        assert.match(
            html,
            /<button disabled="" data-testid="reward-drop-out-of-reach">3 out of reach: In another plot file; Not an event<\/button>/,
        );
    });

    it("disables the flag reader while the reward sets no flag, and says why", () => {
        const html = render("");
        assert.match(
            html,
            /data-testid="reward-drop-new" disabled="" title="The reward sets no flag yet"/,
        );
        assert.match(html, /Event - New_Event/);
    });

    it("narrows the existing targets by the filter", () => {
        const html = render("fin");
        assert.equal(
            html.match(/data-testid="reward-drop-existing"/g)?.length,
            1,
        );
        assert.match(html, />Finale</);
    });
});

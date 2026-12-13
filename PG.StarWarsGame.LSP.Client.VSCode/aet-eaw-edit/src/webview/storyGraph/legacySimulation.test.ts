// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    readLegacySimulation,
    retireLegacySimulation,
} from "./legacySimulation";

/** A storage over a plain map. */
function storage(initial: Record<string, string>) {
    const values = new Map(Object.entries(initial));
    return {
        values,
        open: () => ({
            getItem: (key: string) => values.get(key) ?? null,
            removeItem: (key: string) => void values.delete(key),
        }),
    };
}

describe("the old simulation values in the webview's storage", () => {
    it("are read as they stand, a missing one as null", () => {
        const { open } = storage({ "storyGraph.simPace": "{broken" });
        assert.deepEqual(readLegacySimulation(open), {
            pace: "{broken",
            autoResume: null,
            lenses: null,
        });
    });

    it("are nothing when none is left or the storage is refused", () => {
        assert.equal(readLegacySimulation(storage({}).open), undefined);
        assert.equal(
            readLegacySimulation(() => {
                throw new Error("SecurityError");
            }),
            undefined,
        );
    });

    it("are removed, and nothing beside them", () => {
        const { values, open } = storage({
            "storyGraph.simPace": "a",
            "storyGraph.simAutoResume": "false",
            "storyGraph.simLenses": "b",
            other: "c",
        });
        retireLegacySimulation(open);
        assert.deepEqual([...values.keys()], ["other"]);
    });
});

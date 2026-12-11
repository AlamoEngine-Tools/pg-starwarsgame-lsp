// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { freshName, nameTaken, newEventName } from "./eventNames";

/**
 * A palette drop and a reward's wire each worked out a free name of their own, and disagreed: the
 * drop compared names as written, the wire in lower case.
 */
describe("a name for a new event", () => {
    it("is the plain name while no event carries it", () => {
        assert.equal(newEventName(["Opening", "Finale"]), "New_Event");
    });

    it("counts on from two once it is taken", () => {
        assert.equal(newEventName(["New_Event"]), "New_Event_2");
        assert.equal(newEventName(["New_Event", "New_Event_2"]), "New_Event_3");
    });

    it("is taken by an event that carries it in another case", () => {
        assert.equal(newEventName(["new_event"]), "New_Event_2");
        assert.equal(nameTaken(["Finale"])("FINALE"), true);
    });

    it("is not taken by a name that only starts the same", () => {
        assert.equal(nameTaken(["New_Event_2"])("New_Event"), false);
    });

    it("counts on from any base", () => {
        assert.equal(
            freshName("Ambush", (name) => name === "Ambush"),
            "Ambush_2",
        );
    });
});

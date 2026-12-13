// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import { CanvasNote, NOTE_MS, untilNextAction } from "./CanvasNote";
import { writtenElsewhere } from "../../shared/messageText";
describe("CanvasNote", () => {
    it("is announced, and holds its whole text in the tooltip", () => {
        const html = renderToStaticMarkup(
            <CanvasNote
                note={{
                    text: writtenElsewhere(
                        "Not linked to Plain: Reads no flag",
                    ),
                }}
                onDone={() => undefined}
            />,
        );
        assert.match(html, /role="status"/);
        assert.match(html, /title="Not linked to Plain: Reads no flag"/);
        assert.match(html, />Not linked to Plain: Reads no flag</);
    });
});

describe("untilNextAction", () => {
    for (const action of ["pointerdown", "keydown", "dragstart"]) {
        it(`ends at the next ${action}, once`, () => {
            mock.timers.enable({ apis: ["setTimeout"] });
            try {
                const page = new EventTarget();
                let ended = 0;
                untilNextAction(() => ended++, page);
                page.dispatchEvent(new Event("pointermove"));
                assert.equal(ended, 0);
                page.dispatchEvent(new Event(action));
                page.dispatchEvent(new Event(action));
                mock.timers.tick(NOTE_MS);
                assert.equal(ended, 1);
            } finally {
                mock.timers.reset();
            }
        });
    }

    it("ends by itself after six seconds", () => {
        mock.timers.enable({ apis: ["setTimeout"] });
        try {
            let ended = 0;
            untilNextAction(() => ended++, new EventTarget());
            mock.timers.tick(5_999);
            assert.equal(ended, 0);
            mock.timers.tick(1);
            assert.equal(ended, 1);
        } finally {
            mock.timers.reset();
        }
    });

    it("ends nothing once it is let go", () => {
        mock.timers.enable({ apis: ["setTimeout"] });
        try {
            const page = new EventTarget();
            let ended = 0;
            untilNextAction(() => ended++, page)();
            page.dispatchEvent(new Event("pointerdown"));
            mock.timers.tick(NOTE_MS);
            assert.equal(ended, 0);
        } finally {
            mock.timers.reset();
        }
    });
});

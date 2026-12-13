// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    hoverGround,
    inactiveSelectedGround,
    onSelected,
    onTint,
    onWash,
    selectedGround,
} from "./grounds";

describe("a row's ground", () => {
    it("turns every reading role into the selection's text colour on the active selection", () => {
        for (const role of [
            "--colour-ink",
            "--colour-muted",
            "--colour-heading",
            "--colour-link",
        ]) {
            assert.ok(
                onSelected.includes(`${role}: var(--colour-selected-ink);`),
                role,
            );
        }
        assert.match(onSelected, /(^| )color: var\(--colour-selected-ink\);/);
    });

    it("turns support text into the reading colour on a wash", () => {
        assert.equal(onWash, "--colour-muted: var(--colour-ink);");
    });

    it("turns the reading and the support colour into the strong text colour on a tint", () => {
        assert.equal(
            onTint,
            "--colour-ink: var(--colour-strong); --colour-muted: var(--colour-strong);",
        );
    });

    it("lays each ground down together with its colours", () => {
        assert.equal(
            selectedGround,
            `background: var(--colour-selected); ${onSelected}`,
        );
        assert.equal(
            inactiveSelectedGround,
            `background: var(--colour-selected-inactive); ${onWash}`,
        );
        assert.equal(hoverGround, `background: var(--colour-hover); ${onWash}`);
    });
});

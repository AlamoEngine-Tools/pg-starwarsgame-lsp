// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { onDiskSpelling } from "./onDiskSpelling";

describe("onDiskSpelling", () => {
    it("takes the case the disk spells the directory in", () => {
        const disk = () => "C:\\Mods\\MyMod\\Data";

        assert.equal(
            onDiskSpelling("c:/mods/mymod/data", disk),
            "C:/Mods/MyMod/Data",
        );
    });

    it("keeps a directory reached through a junction or link where it was opened", () => {
        const disk = () => "D:\\elsewhere\\MyMod";

        assert.equal(onDiskSpelling("C:/Mods/MyMod", disk), "C:/Mods/MyMod");
    });

    it("keeps a directory the disk cannot resolve", () => {
        const disk = (): string => {
            throw new Error("ENOENT");
        };

        assert.equal(onDiskSpelling("C:/Mods/Gone", disk), "C:/Mods/Gone");
    });
});

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { REWARD_ICONS, rewardIcon, UNKNOWN_REWARD_ICON } from "./rewardIcons";

/** The reward types the schema declares, or null where the schema repository is not checked out. */
function schemaRewardTypes(): string[] | null {
    const file = path.resolve(
        process.cwd(),
        "../../schema/eaw/enums/StoryRewardType.yaml",
    );
    if (!fs.existsSync(file)) {
        return null;
    }
    return [
        ...fs
            .readFileSync(file, "utf8")
            .matchAll(/^ {2}- name:\s*"?([A-Z][A-Z0-9_]+)"?\s*$/gm),
    ].map((m) => m[1]);
}

describe("rewardIcon", () => {
    // A reward is pictured as the type it plays: a movie as a Bink movie, a sound as an SFX event.
    it("pictures a movie and a sound as their types", () => {
        assert.equal(rewardIcon("START_MOVIE"), "binkMovie");
        assert.equal(rewardIcon("DISABLE_MOVIES"), "binkMovie");
        assert.equal(rewardIcon("SFX"), "sfxEvent");
        assert.equal(rewardIcon("SPEECH"), "speech");
    });

    it("gives a reward type its own glyph", () => {
        assert.equal(rewardIcon("SET_FLAG"), "flag");
        assert.equal(rewardIcon("SPEECH"), "speech");
    });

    it("matches a type whatever its case, as the engine does", () => {
        assert.equal(rewardIcon("Set_Flag"), "flag");
    });

    /** A schema newer than the extension may name a type this build has no glyph for. */
    it("falls back to the reward's own mark for a type it does not know", () => {
        assert.equal(
            rewardIcon("REWARD_FROM_A_NEWER_SCHEMA"),
            UNKNOWN_REWARD_ICON,
        );
    });

    it("covers every reward type the schema declares, and names none it does not", (t) => {
        const declared = schemaRewardTypes();
        if (declared === null) {
            t.skip(
                "the schema repository is not checked out beside the extension",
            );
            return;
        }

        const missing = declared.filter((type) => !(type in REWARD_ICONS));
        const stray = Object.keys(REWARD_ICONS).filter(
            (type) => !declared.includes(type),
        );

        assert.deepEqual(missing, [], "reward types without a glyph");
        assert.deepEqual(
            stray,
            [],
            "glyphs for reward types the schema does not declare",
        );
    });
});

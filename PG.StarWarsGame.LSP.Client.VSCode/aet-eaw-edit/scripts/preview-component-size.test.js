// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The preview's large components stay in parts. Each was too large to change safely, and each was
// cut by what it holds; these hold the cut.

const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const preview = path.join(__dirname, "..", "src", "webview", "preview");

/** The modules over `limit` lines, and the ones missing, by name under the preview folder. */
function over(limit, names) {
    return names
        .map((name) => {
            const file = path.join(preview, name);
            return {
                name,
                lines: fs.existsSync(file)
                    ? fs.readFileSync(file, "utf8").split(/\r?\n/).length
                    : null,
            };
        })
        .filter((module) => module.lines === null || module.lines > limit);
}

describe("the preview's components", () => {
    // The combat lens held the damage log, the attacker bench, the target's pools, hardpoint
    // destruction with the death, and the weapon rows: 1,497 lines.
    it("keep the combat lens and each hook split from it under 600 lines", () => {
        assert.deepEqual(
            over(600, [
                "useCombatLens.ts",
                "useDamageLog.ts",
                "useAttackerBench.ts",
                "useTargetPools.ts",
                "useHardpointDestruction.ts",
                "useWeaponRows.ts",
            ]),
            [],
        );
    });

    // The model preview page held its renderer's lifetime, its asset loader and the load, its
    // selection, the Game renderer's shadow and its stage column: 1,788 lines.
    it("keep the model preview under 1,200 lines and each part split from it under 600", () => {
        const page = path.join(preview, "..", "modelPreview.tsx");
        const lines = fs.readFileSync(page, "utf8").split(/\r?\n/).length;
        assert.ok(lines < 1200, `modelPreview.tsx has ${lines} lines`);
        assert.deepEqual(
            over(600, [
                "useViewportLifetime.ts",
                "usePreviewAssets.ts",
                "usePreviewSelection.ts",
                "useGameShadow.ts",
                "panels/PreviewStage.tsx",
            ]),
            [],
        );
    });
});

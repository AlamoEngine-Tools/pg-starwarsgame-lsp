// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Texts that were once put together from English pieces: each is asked of the catalogue as a whole, so
// a translation reaches all of it.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PREVIEW_WEAPON_SOURCE } from "../protocol/modelPreview";
import type {
    PreviewTargetDefence,
    PreviewWeapon,
} from "../protocol/modelPreview";
import { translated } from "../testing/translated";
import { gridFooterLabel } from "./loc/gridFooter";
import { problemsTitle } from "./loc/LocProblemsBar";
import { notesTitle } from "./encyclopediaNotices";
import { playheadLabel } from "./preview/animationNames";
import { poolRows } from "./preview/attacker";
import { hardpointFacts } from "./preview/hardpointCards";
import { levelLabel } from "./preview/levels";
import { otherModeChips } from "./preview/previewMode";
import { treeFilterSummary } from "./preview/treeSearch";
import { weaponRows } from "./preview/weaponRows";
import { notesTooltip } from "./shared/notesTooltip";

describe("texts with a count", () => {
    it("reads the grid footer from the catalogue", () => {
        const texts = {
            "1 row": "ROW",
            "{0} rows": "ROWS {0}",
            "{0} filtered out": "HIDDEN {0}",
            "1 filter active": "FILTER",
            "{0} filters active": "FILTERS {0}",
        };

        assert.equal(
            translated(texts, () => gridFooterLabel(1, 1, 1)),
            "ROW, FILTER",
        );
        assert.equal(
            translated(texts, () => gridFooterLabel(1200, 200, 2)),
            "ROWS 1,200, HIDDEN 1,000, FILTERS 2",
        );
    });

    it("reads the lens chips from the catalogue", () => {
        const texts = {
            "1 hardpoint destroyed": "ONE GONE",
            "{0} hardpoints destroyed": "GONE {0}",
            "1 ability active": "ONE ON",
            "{0} abilities active": "ON {0}",
        };
        const chips = (destroyed: number, abilities: number): string[] =>
            translated(texts, () =>
                otherModeChips("model", {
                    playing: null,
                    particleSystems: 0,
                    destroyed,
                    abilities,
                }).map((chip) => chip.text),
            );

        assert.deepEqual(chips(1, 1), ["ONE GONE", "ONE ON"]);
        assert.deepEqual(chips(3, 2), ["GONE 3", "ON 2"]);
    });

    it("reads a level's cost and end words from the catalogue", () => {
        const texts = {
            "1 mesh": "MESH",
            "{0} meshes": "MESHES {0}",
            "1 tri": "TRI",
            "{0} tris": "TRIS {0}",
            "{0} (undamaged)": "{0} WHOLE",
            "{0} (distant)": "{0} FAR",
            "{0} (close-up)": "{0} NEAR",
        };
        const label = (...given: Parameters<typeof levelLabel>): string =>
            translated(texts, () => levelLabel(...given));

        assert.equal(
            label("lod", 1, [0, 1], { cost: { meshes: 1, triangles: 1 } }),
            "1 (MESH, TRI)",
        );
        assert.equal(
            label("lod", 2, [0, 2], { cost: { meshes: 4, triangles: 1882 } }),
            "2 (MESHES 4, TRIS 1,882)",
        );
        assert.equal(label("alt", 0, [0, 2]), "0 WHOLE");
        assert.equal(label("lod", 0, [0, 2]), "0 FAR");
        assert.equal(label("lod", 2, [0, 2]), "2 NEAR");
    });

    it("counts problems and notes, with the errors or warnings among them", () => {
        assert.equal(problemsTitle(3, 0), "Problems (3)");
        assert.equal(problemsTitle(3, 3), "Problems (3)");
        assert.equal(problemsTitle(3, 1), "Problems (3, 1 error)");
        assert.equal(problemsTitle(3, 2), "Problems (3, 2 errors)");
        assert.equal(notesTitle(2, 2), "Notes (2)");
        assert.equal(notesTitle(3, 1), "Notes (3, 1 warning)");
        assert.equal(notesTitle(3, 2), "Notes (3, 2 warnings)");
        assert.equal(notesTooltip(1, false), "Read 1 note");
        assert.equal(notesTooltip(2, false), "Read 2 notes");
        assert.equal(notesTooltip(1, true), "Hide 1 note");
        assert.equal(notesTooltip(2, true), "Hide 2 notes");
    });
});

describe("a weapon's readout", () => {
    it("comes from the catalogue", () => {
        const weapon = {
            id: "weapon:A",
            source: PREVIEW_WEAPON_SOURCE.unit,
            fireBones: [],
            fireModes: [],
            pulseCount: 3,
            pulseDelaySeconds: 0.1,
            rechargeSeconds: 2,
            damage: 20,
            damageType: "Damage_Laser",
            range: 2000,
            minRange: 200,
        } as unknown as PreviewWeapon;

        const row = translated(
            {
                "{0} shots": "SHOTS {0}",
                "{0}s apart": "GAP {0}",
                "{0}s recharge": "WAIT {0}",
                "{0} damage, {1}": "{1} HURTS {0}",
                "{0}-{1} units": "FROM {0} TO {1}",
            },
            () =>
                weaponRows({ weapons: [weapon], hardpoints: [] }, new Set())[0],
        );

        assert.equal(row.cadence, "SHOTS 3, GAP 0.1, WAIT 2");
        assert.equal(row.damage, "Damage_Laser HURTS 20");
        assert.equal(row.reach, "FROM 200 TO 2000");
    });

    it("lists a hardpoint's facts from the catalogue", () => {
        const card = {
            isDestroyable: false,
            attachBone: "HP_F-L_BONE",
            turret: { rotateExtentDegrees: 360, elevateExtentDegrees: 45 },
        } as unknown as Parameters<typeof hardpointFacts>[0];

        assert.deepEqual(
            translated(
                {
                    indestructible: "SAFE",
                    "on {0}": "AT {0}",
                    "swings {0} deg": "YAW {0}",
                    "elevates {0} deg": "PITCH {0}",
                },
                () => hardpointFacts(card),
            ),
            ["SAFE", "AT HP_F-L_BONE", "YAW 360", "PITCH 45"],
        );
    });
});

describe("a pool with its armour", () => {
    it("is one text", () => {
        const defence = {
            armorType: "Armor_Star_Destroyer",
            shieldArmorType: "Shield_Capital",
            shieldPoints: 2000,
            isShielded: true,
            tacticalHealth: 1000,
        } as unknown as PreviewTargetDefence;

        const rows = translated(
            { "{0} of {1} - {2}": "{2} HAS {0} FROM {1}" },
            () =>
                poolRows(defence, {
                    subject: "u",
                    shield: 1500,
                    energy: 0,
                    hull: 640,
                }),
        );

        assert.equal(
            rows.find((r) => r.id === "shield")?.detail,
            "Shield_Capital HAS 1500 FROM 2000",
        );
        assert.equal(
            rows.find((r) => r.id === "hull")?.detail,
            "Armor_Star_Destroyer HAS 640 FROM 1000",
        );
    });
});

describe("short readouts", () => {
    it("come from the catalogue", () => {
        assert.equal(
            translated({ "{0} of {1}": "{0} FROM {1}" }, () =>
                treeFilterSummary(3, 40, 3),
            ),
            "3 FROM 40",
        );
        assert.equal(
            translated({ "{0} - random": "ANY {0}" }, () =>
                playheadLabel(
                    { label: "Idle", takes: [] } as unknown as Parameters<
                        typeof playheadLabel
                    >[0],
                    "NV_XWING_IDLE_00.ALA",
                    true,
                ),
            ),
            "ANY Idle",
        );
    });
});

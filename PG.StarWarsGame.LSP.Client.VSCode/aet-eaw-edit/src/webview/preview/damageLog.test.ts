// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    appendShot,
    blastShotLines,
    BY_HAND,
    damageLine,
    type DamageLogEntry,
    handKillLine,
    LOG_LIMIT,
    repairLine,
    type Shot,
    unitShotLines,
} from "./damageLog";

const entry = (over: Partial<DamageLogEntry> = {}): DamageLogEntry => ({
    source: "Damage_Turbolaser",
    amount: 35,
    target: "HP_Weapon_FL",
    armor: "Armor_Star_Destroyer",
    pool: "hull",
    destroyed: false,
    ...over,
});

describe("damageLine", () => {
    /**
     * The user's own shape for it: *"a log that says X did Y amount of damage to Z
     * (Armour_Type)"*, the way an old-school RPG reports a hit.
     */
    it("says who did how much to what, and what armour scaled it", () => {
        assert.equal(
            damageLine(entry()),
            "Damage_Turbolaser did 35 damage to HP_Weapon_FL (Armor_Star_Destroyer)",
        );
    });

    /** A target that declares no armour is not "(null)" - the brackets go with it. */
    it("leaves the brackets off where the target declares no armour", () => {
        assert.equal(
            damageLine(entry({ armor: null })),
            "Damage_Turbolaser did 35 damage to HP_Weapon_FL",
        );
    });

    /**
     * An armor factor of 0.35 leaves a long tail nobody wants to read; the pools round the same way.
     */
    it("rounds the way the pool readout does", () => {
        assert.match(
            damageLine(entry({ amount: 12.250000001 })),
            /did 12\.3 damage/,
        );
    });

    /** The shield stopping a bolt is a different event from the hull taking it. */
    it("says which pool absorbed it when it was not the hull", () => {
        assert.match(damageLine(entry({ pool: "shield" })), /to the shield/i);
    });

    /** A shot that finishes something says so - that is the line a reader is looking for. */
    it("marks the shot that destroyed the target", () => {
        assert.match(damageLine(entry({ destroyed: true })), /destroyed/i);
    });

    /**
     * Destroying a hardpoint by hand, from its own card.
     *
     * The user asked for it as an easter egg: the switch on a card is not a weapon, it just decides
     * the hardpoint is gone - so the log says so with infinite damage. It went unlogged entirely
     * before, which made the log a record of SHOTS rather than of what happened to the unit.
     */
    it("logs a hand-destroyed hardpoint as infinite damage", () => {
        const line = damageLine(
            entry({
                source: BY_HAND,
                amount: Number.POSITIVE_INFINITY,
                destroyed: true,
            }),
        );

        assert.match(line, /did infinite damage/);
        assert.match(line, /destroyed/);
        assert.doesNotMatch(line, /Infinity/);
    });

    /** Nothing got through: worth a line, because "no line at all" reads as a broken button. */
    it("says so when a shot does nothing rather than logging a silent zero", () => {
        assert.match(damageLine(entry({ amount: 0 })), /no damage/i);
    });
});

describe("appendShot", () => {
    it("puts the newest first, so the last shot is the one you read", () => {
        const log = appendShot(
            [entry({ target: "A" })],
            [entry({ target: "B" })],
        );

        assert.deepEqual(
            log.map((e) => e.target),
            ["B", "A"],
        );
    });

    it("keeps every victim of one shot, in the order the blast reached them", () => {
        const log = appendShot(
            [],
            [entry({ target: "A" }), entry({ target: "B" })],
        );

        assert.deepEqual(
            log.map((e) => e.target),
            ["A", "B"],
        );
    });

    /** A reader firing repeatedly must not grow an unbounded array behind the panel. */
    it("keeps the log bounded", () => {
        let log: DamageLogEntry[] = [];

        for (let i = 0; i < LOG_LIMIT + 40; i++) {
            log = appendShot(log, [entry({ target: `HP_${i}` })]);
        }

        assert.equal(log.length, LOG_LIMIT);
        assert.equal(log[0].target, `HP_${LOG_LIMIT + 39}`);
    });

    it("does not mutate the log it is given", () => {
        const before: DamageLogEntry[] = [entry()];
        appendShot(before, [entry({ target: "B" })]);

        assert.equal(before.length, 1);
    });
});

describe("a repair line", () => {
    // The log is a record of what happened to the unit, not of shots - destroying a hardpoint by
    // hand has been logged for a while, and repairing it went unrecorded, so a reader who repaired
    // mid-session read the numbers back with no sign of where they were refilled.
    const repair = {
        kind: "repair" as const,
        source: "The Force",
        amount: 325,
        target: "HP_Star_Destroyer_Weapon_FL",
        armor: null,
        pool: "hull" as const,
        destroyed: false,
    };

    it("says what was repaired and how much came back", () => {
        assert.equal(
            damageLine(repair),
            "The Force repaired HP_Star_Destroyer_Weapon_FL - 325 restored",
        );
    });

    it("leaves the number out where nothing was missing", () => {
        assert.equal(
            damageLine({ ...repair, amount: 0 }),
            "The Force repaired HP_Star_Destroyer_Weapon_FL",
        );
    });

    // A repair is not a shot: nothing was scaled and nothing defended against it, so the armour
    // column and the pool have nothing to say.
    it("names no armour and no pool", () => {
        const line = damageLine({
            ...repair,
            armor: "Armor_Star_Destroyer",
            pool: "shield",
        });

        assert.doesNotMatch(line, /Armor_Star_Destroyer/);
        assert.doesNotMatch(line, /shield/);
    });
});

const shot: Shot = {
    source: "Proton_Torpedo",
    unit: "Star_Destroyer",
    shieldArmor: "Shield_Capital",
    hullArmor: "Armor_Star_Destroyer",
};

describe("unitShotLines", () => {
    it("writes each pool the shot took from and the hull always, the working on the hull alone", () => {
        const lines = unitShotLines(
            shot,
            { shield: 100, energy: 50, hull: 1000 },
            { shield: 60, energy: 50, hull: 1000 },
            ["Armour factor 0.5"],
        );

        assert.deepEqual(lines, [
            {
                source: "Proton_Torpedo",
                amount: 40,
                target: "Star_Destroyer",
                armor: "Shield_Capital",
                pool: "shield",
                destroyed: false,
                workings: undefined,
            },
            {
                source: "Proton_Torpedo",
                amount: 0,
                target: "Star_Destroyer",
                armor: "Armor_Star_Destroyer",
                pool: "hull",
                destroyed: false,
                workings: ["Armour factor 0.5"],
            },
        ]);
    });

    it("marks the shot that empties the hull, and only that one", () => {
        const [emptied] = unitShotLines(
            shot,
            { shield: 0, energy: 0, hull: 10 },
            { shield: 0, energy: 0, hull: 0 },
            [],
        );
        const [again] = unitShotLines(
            shot,
            { shield: 0, energy: 0, hull: 0 },
            { shield: 0, energy: 0, hull: 0 },
            [],
        );

        assert.equal(emptied.destroyed, true);
        assert.equal(again.destroyed, false);
    });
});

describe("blastShotLines", () => {
    const blast = (shield: number) => ({
        pools: { subject: "Star_Destroyer", shield, energy: 0, hull: 1000 },
        hardpointHealth: { HP_A: 0, HP_B: 25 },
        destroyed: new Set(["HP_A"]),
        workings: ["Blast split two ways"],
        perVictim: { HP_A: ["HP_A 50 -> 0"], HP_B: ["HP_B 40 -> 25"] },
    });
    const before = { shield: 100, energy: 0, hull: 1000 };
    const health = { HP_A: 50, HP_B: 40 };
    const victims = [{ id: "HP_A" }, { id: "HP_B" }];

    it("says the shield first, then each victim nearest out with its own arithmetic", () => {
        const lines = blastShotLines(shot, before, blast(70), victims, health);

        assert.deepEqual(
            lines.map((line) => [
                line.target,
                line.pool,
                line.amount,
                line.destroyed,
                line.armor,
                line.workings,
            ]),
            [
                [
                    "Star_Destroyer",
                    "shield",
                    30,
                    false,
                    "Shield_Capital",
                    ["Blast split two ways"],
                ],
                [
                    "HP_A",
                    "hull",
                    50,
                    true,
                    "Armor_Star_Destroyer",
                    ["HP_A 50 -> 0"],
                ],
                [
                    "HP_B",
                    "hull",
                    15,
                    false,
                    "Armor_Star_Destroyer",
                    ["HP_B 40 -> 25"],
                ],
            ],
        );
    });

    it("puts the division on the first victim when the shield took nothing", () => {
        const lines = blastShotLines(shot, before, blast(100), victims, health);

        assert.deepEqual(
            lines.map((line) => line.workings),
            [["Blast split two ways", "HP_A 50 -> 0"], ["HP_B 40 -> 25"]],
        );
    });
});

describe("repairLine and handKillLine", () => {
    it("writes a repair to the hull, by hand, with no armour", () => {
        assert.deepEqual(repairLine("HP_A", 325, ["Health 0 -> 325"]), {
            kind: "repair",
            source: BY_HAND,
            amount: 325,
            target: "HP_A",
            armor: null,
            pool: "hull",
            destroyed: false,
            workings: ["Health 0 -> 325"],
        });
    });

    it("writes a hardpoint switched off by hand as infinite damage that destroyed it", () => {
        assert.deepEqual(handKillLine("HP_A"), {
            source: BY_HAND,
            amount: Number.POSITIVE_INFINITY,
            target: "HP_A",
            armor: null,
            pool: "hull",
            destroyed: true,
        });
    });
});

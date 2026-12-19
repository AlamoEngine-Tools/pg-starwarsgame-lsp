// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import "../../shared/vscodeApiStandIn";

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import type { CombatLens } from "../useCombatLens";
import { AttackerSection, type AttackerSectionProps } from "./AttackerSection";

const noop = (): void => undefined;

/** The attacker section, as rendered with a weapon of this blast and this many projectiles to fill from. */
function attacker(
    blast: { range: number; dropoff: boolean },
    projectiles: number,
): string {
    const combat = {
        attacker: {
            damage: 10,
            damageType: "Damage_Default",
            shield: true,
            energy: false,
            hitpoint: true,
            blastDamage: 0,
            blastRange: blast.range,
            blastDropoff: blast.dropoff,
            blastDropoffTiers: 3,
        },
        attackerPresets: [],
        liveDefence: null,
        poolOptions: undefined,
        presetName: "",
        projectileNote: null,
        projectileSearch: "",
        setAttacker: noop,
        setAttackerPresets: noop,
        setAttackerProjectile: noop,
        setPresetName: noop,
        setProjectileNote: noop,
        setProjectileSearch: noop,
    } as unknown as CombatLens;
    const props = {
        combat,
        defence: {
            damageTypes: ["Damage_Default"],
            hullFactors: {},
            shieldFactors: {},
            isShielded: false,
        },
        scene: {
            projectileCatalog: Array.from(
                { length: projectiles },
                (_, i) => `Proj_${i}`,
            ),
            projectiles: [],
        },
    } as unknown as AttackerSectionProps;
    return renderToStaticMarkup(<AttackerSection {...props} />);
}

/** The label that holds `word`, as rendered. */
function labelOf(html: string, word: string): string {
    const label = new RegExp(
        `<label[^>]*>(?:(?!</label>)[\\s\\S])*${word}(?:(?!</label>)[\\s\\S])*</label>`,
    ).exec(html);
    assert.ok(label, `No label holds ${word}`);
    return label[0];
}

// A control disabled says why.
describe("AttackerSection, the controls a blast disables", () => {
    it("says the blast has no area while its range is zero", () => {
        const html = attacker({ range: 0, dropoff: true }, 1);
        assert.match(
            labelOf(html, "Falls off"),
            /title="Falls off - No blast area"/,
        );
        assert.match(labelOf(html, "Tiers"), /title="Tiers - No blast area"/);
    });

    it("says the blast does not fall off while that is off", () => {
        const html = attacker({ range: 50, dropoff: false }, 1);
        assert.match(
            labelOf(html, "Tiers"),
            /title="Tiers - The blast does not fall off"/,
        );
        assert.doesNotMatch(labelOf(html, "Falls off"), /disabled=""/);
    });

    it("says why there is no projectile to fill from", () => {
        const select = /<select[^>]*size="6"[^>]*>/.exec(
            attacker({ range: 0, dropoff: false }, 0),
        );
        assert.ok(select);
        assert.match(select[0], /disabled=""/);
        assert.match(
            select[0],
            /title="Fill from a projectile - No projectiles listed"/,
        );
    });
});

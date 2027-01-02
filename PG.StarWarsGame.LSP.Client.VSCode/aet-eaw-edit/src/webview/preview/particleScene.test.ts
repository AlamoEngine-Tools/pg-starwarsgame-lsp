// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type {
    PreviewHardpoint,
    PreviewParticle,
} from "../../protocol/modelPreview";
import {
    effectPrefix,
    groupChanges,
    type GroupingContext,
    groupState,
    listedInModelTree,
    particleGroups,
} from "./particleScene";

function particle(over: Partial<PreviewParticle> = {}): PreviewParticle {
    return {
        id: "hull#0",
        systemRef: "p_hp_imperial_damage",
        partId: "hull",
        bone: "p_hp_imperial_damage",
        boneIndex: 2,
        gate: "Always",
        hardpointId: null,
        startsVisible: true,
        ...over,
    };
}

function context(
    particles: readonly PreviewParticle[],
    hardpoints: readonly PreviewHardpoint[] = [],
): GroupingContext {
    return { particles, hardpoints };
}

/** Effects that are always on, one for each name, with the name as the id. */
function named(...names: string[]): GroupingContext {
    return context(
        names.map((name, at) =>
            particle({ id: `${name}#${at}`, systemRef: name, gate: "Always" }),
        ),
    );
}

/** What the grouping makes of a scene: each group's label with the names in it. */
function grouped(scene: GroupingContext): Record<string, string[]> {
    return Object.fromEntries(
        particleGroups(scene).map((group) => [
            group.label,
            group.ids.map((id) => id.slice(0, id.lastIndexOf("#"))),
        ]),
    );
}

describe("effectPrefix", () => {
    it("reads the marker token an effect name starts with", () => {
        // The artist's convention, measured across both shipped trees: 66 `pe_`, 6 `pte_`, 5
        // `pptw_`, 3 each of `prs_`, `pgw_` and `pi_`.
        assert.equal(effectPrefix("pe_homeoneengines_lrg"), "pe");
        assert.equal(effectPrefix("pptw_ptwsa"), "pptw");
        assert.equal(effectPrefix("pi_damage_elec_SD00"), "pi");
    });

    it("keeps the second token when the first is the bare particle marker", () => {
        // `p` alone says only "this is a particle" - 502 of the 1957 shipped assets start with it,
        // so it groups nothing. The token after it is what names the effect.
        assert.equal(effectPrefix("p_hp_stardestroyer_damage"), "p_hp");
        assert.equal(effectPrefix("p_explosion_big00"), "p_explosion");
    });

    it("reads a name however it is cased", () => {
        // The same system arrives as `P_HP_STARDESTROYER_DAMAGE` on the Calamari Cruiser and
        // `p_hp_stardestroyer_damage` on the Nebulon-B.
        assert.equal(effectPrefix("P_HP_STARDESTROYER_DAMAGE"), "p_hp");
        assert.equal(effectPrefix("Pte_tartanengine_sml"), "pte");
    });

    it("takes a name with no underscore whole", () => {
        assert.equal(effectPrefix("pion"), "pion");
        assert.equal(effectPrefix(""), "");
    });
});

describe("particleGroups", () => {
    it("finds the engines by the gate the MODEL declares", () => {
        // `Engine_Particles` on the object is the model's own statement about what these are for.
        const groups = particleGroups(
            context([
                particle({
                    id: "a",
                    systemRef: "pe_homeoneengines_lrg",
                    gate: "HardpointAlive",
                }),
                particle({
                    id: "b",
                    systemRef: "pe_homeoneengines_sml",
                    gate: "HardpointAlive",
                }),
            ]),
        );

        const engines = groups.find((group) => group.label === "Engines");
        assert.notEqual(engines, undefined);
        assert.deepEqual(engines!.ids.sort(), ["a", "b"]);
    });

    it("finds them by PREFIX too, on a ship whose engines are on no hardpoint", () => {
        // The Tartan and the Corvette. Their engine effects carry gate `Always`, because neither
        // declares an engine hardpoint - so a gate-only rule finds no engines at all on them, which
        // is the "there is no toggle group for the engines" the reader reported.
        const groups = particleGroups(
            context([
                particle({
                    id: "a",
                    systemRef: "pe_tartanengine_lrg",
                    gate: "Always",
                }),
                particle({
                    id: "b",
                    systemRef: "pe_tartanengine_sml",
                    gate: "Always",
                }),
            ]),
        );

        const engines = groups.find((group) => group.label === "Engines");
        assert.deepEqual(engines?.ids.sort(), ["a", "b"]);
    });

    it("is ONE group when the gate and the prefix agree, not two", () => {
        // The reported fault, exactly: on the Nebulon-B `p_hp_stardestroyer_damage` and
        // `Hardpoint damage` were two rows over the same six systems, so ticking one moved the
        // other and nothing said why. A meaning is one group however many rules recognise it.
        const groups = particleGroups(
            context(
                Array.from({ length: 6 }, (_, i) =>
                    particle({
                        id: `hull#${i}`,
                        systemRef: "p_hp_stardestroyer_damage",
                        gate: "HardpointDestroyed",
                    }),
                ),
            ),
        );

        assert.deepEqual(
            groups.map((group) => group.label),
            ["Hardpoint damage"],
        );
        assert.equal(groups[0].ids.length, 6);
    });

    it("takes the UNION when the gate and the prefix disagree", () => {
        // Neither rule is the whole answer, so a system either names is in.
        const groups = particleGroups(
            context([
                particle({
                    id: "gated",
                    systemRef: "p_wash",
                    gate: "HardpointAlive",
                }),
                particle({
                    id: "named",
                    systemRef: "pe_engines",
                    gate: "Always",
                }),
            ]),
        );

        assert.deepEqual(
            groups.find((g) => g.label === "Engines")?.ids.sort(),
            ["gated", "named"],
        );
    });

    it("keeps a named family of ONE, which is the engine switch the reader asked for", () => {
        // The Nebulon-B carries a single `pe_nebulonengines`. The old floor of two dropped it, so
        // the one group a reader wanted on that ship was the one group it never showed.
        const groups = particleGroups(
            context([
                particle({
                    id: "a",
                    systemRef: "pe_nebulonengines",
                    gate: "HardpointAlive",
                }),
            ]),
        );

        assert.deepEqual(
            groups.map((group) => group.label),
            ["Engines"],
        );
    });

    it("names the ability families off their own prefixes", () => {
        const groups = particleGroups(
            context([
                particle({
                    id: "a",
                    systemRef: "pte_corvetteengines",
                    gate: "Always",
                }),
                particle({ id: "b", systemRef: "pptw_ptwsa", gate: "Always" }),
                particle({
                    id: "c",
                    systemRef: "prs_at-aa_fx",
                    gate: "Always",
                }),
                particle({
                    id: "d",
                    systemRef: "pgw_grav_well",
                    gate: "Always",
                }),
                particle({
                    id: "e",
                    systemRef: "pi_damage_elec_SD00",
                    gate: "Always",
                }),
            ]),
        );

        assert.deepEqual(
            groups.map((group) => group.label),
            [
                "Turbo engines",
                "Power to weapons",
                "Missile shield",
                "Gravity well",
                "Ion stun",
            ],
        );
    });

    it("never reads pte_ as pe_", () => {
        // The Corvette and the Tartan carry both. Matching on the leading characters rather than
        // the whole marker token would file every turbo effect under Engines.
        const groups = particleGroups(
            context([
                particle({
                    id: "a",
                    systemRef: "PE_Corvetteengines",
                    gate: "Always",
                }),
                particle({
                    id: "b",
                    systemRef: "PTE_Corvetteengines",
                    gate: "Always",
                }),
            ]),
        );

        assert.deepEqual(groups.find((g) => g.label === "Engines")?.ids, ["a"]);
        assert.deepEqual(groups.find((g) => g.label === "Turbo engines")?.ids, [
            "b",
        ]);
    });

    // The reported fault: the AT-AT's 23 effects stood under `P atat`, `P electricalstatic`,
    // `P electricalstatic3`, `P explosion` and `P smoke`, the second word of their file names, and
    // two of them in no group for being the only one of their name. These are its names as its
    // model carries them, level suffixes and all.
    it("groups what no family claims by what it is, not by a word of its file name", () => {
        assert.deepEqual(
            grouped(
                named(
                    "P_fire_med01",
                    "p_electricalstatic_ALT1",
                    "p_electricalstatic_ALT2",
                    "p_smoke_small_sputter_ALT2",
                    "p_smoke_small_thin_ALT1",
                    "p_electricalstatic2_ALT2",
                    "p_smoke_tiny_atat",
                    "p_explosion_chain_atat",
                    "p_electricalstatic3_ALT1",
                    "P_ATAT_Die",
                    "p_explosion_empire_atat00",
                    "p_atat_die",
                ),
            ),
            {
                Death: ["P_ATAT_Die", "p_atat_die"],
                Explosions: [
                    "p_explosion_chain_atat",
                    "p_explosion_empire_atat00",
                ],
                Fire: ["P_fire_med01"],
                "Electrical damage": [
                    "p_electricalstatic_ALT1",
                    "p_electricalstatic_ALT2",
                    "p_electricalstatic2_ALT2",
                    "p_electricalstatic3_ALT1",
                ],
                Smoke: [
                    "p_smoke_small_sputter_ALT2",
                    "p_smoke_small_thin_ALT1",
                    "p_smoke_tiny_atat",
                ],
            },
        );
    });

    // Measured over both shipped trees: 3,340 models, 8,186 effects that no family claims, and the
    // ten kinds hold 7,766 of them. These are names from that count, one kind each.
    it("knows ten kinds by the words in a name", () => {
        assert.deepEqual(
            grouped(
                named(
                    "p_uwstation_death",
                    "p_explosion_med01",
                    "p_fire_small01",
                    "p_girder_sparks00",
                    "p_smoke_tiny01",
                    "p_steam_small01",
                    "p_girder_dust_med00",
                    "p_debris01",
                    "p_rb_station_damage",
                    "p_blink_white",
                ),
            ),
            {
                Death: ["p_uwstation_death"],
                Explosions: ["p_explosion_med01"],
                Fire: ["p_fire_small01"],
                "Electrical damage": ["p_girder_sparks00"],
                Smoke: ["p_smoke_tiny01"],
                Steam: ["p_steam_small01"],
                Dust: ["p_girder_dust_med00"],
                Debris: ["p_debris01"],
                Damage: ["p_rb_station_damage"],
                Lights: ["p_blink_white"],
            },
        );
    });

    // A name can hold the words of two kinds. It is in one group, the first of the fixed order:
    // a smoke that is a death effect is switched with the deaths.
    it("puts an effect in one kind, the first whose word its name holds", () => {
        assert.deepEqual(
            grouped(
                named(
                    "p_rebelsmokedeath",
                    "p_explosion_smoke_small_thin5",
                    "p_explosion_huge01_no_debris",
                    "p_firesmoke00",
                    "p_damage_elec04",
                    "p_ds_chunksmoke00",
                    "p_heat_glow",
                ),
            ),
            {
                Death: ["p_rebelsmokedeath"],
                Explosions: [
                    "p_explosion_smoke_small_thin5",
                    "p_explosion_huge01_no_debris",
                ],
                Fire: ["p_firesmoke00"],
                "Electrical damage": ["p_damage_elec04"],
                Smoke: ["p_ds_chunksmoke00"],
                Lights: ["p_heat_glow"],
            },
        );
    });

    // Four shipped names hold a kind's word and are not of that kind: lightning is no light, the
    // Death Star's laser no death, a blaster's fire no fire and a Star Destroyer nothing destroyed.
    it("does not take a look-alike for a kind", () => {
        assert.deepEqual(
            grouped(
                named(
                    "p_lightning_core",
                    "p_planet_deathstar_laser_small",
                    "p_geno_blasterfire",
                    "p_stardestroyereng_cin",
                ),
            ),
            {},
        );
    });

    // An ability's effect, a map's weather: 377 of the shipped 8,186 are of no kind. A group that
    // could only repeat a word of a file name is the grouping this replaced.
    it("leaves an effect of no kind in no group", () => {
        assert.deepEqual(
            grouped(
                named(
                    "p_stealing02",
                    "p_krayt_roar",
                    "p_krayt_ring2",
                    "Pas_sprint",
                    "p_snowwind",
                ),
            ),
            {},
        );
    });

    // A kind is a meaning, as a family is: one fire on a model is still its fire.
    it("keeps a kind of one", () => {
        assert.deepEqual(grouped(named("p_fire_med01")), {
            Fire: ["p_fire_med01"],
        });
    });

    // A family's gate or marker is the stronger statement: what one claims is in no kind.
    it("leaves what a family claims out of the kinds", () => {
        const groups = grouped(
            context([
                particle({
                    id: "p_smoke_small01#0",
                    systemRef: "p_smoke_small01",
                    gate: "HardpointDestroyed",
                }),
                particle({
                    id: "pi_damage_elec_cap00#1",
                    systemRef: "pi_damage_elec_cap00",
                    gate: "Always",
                }),
                particle({
                    id: "p_hp_stardestroyer_damage#2",
                    systemRef: "p_hp_stardestroyer_damage",
                    gate: "Always",
                }),
            ]),
        );

        assert.deepEqual(groups, {
            "Hardpoint damage": [
                "p_smoke_small01",
                "p_hp_stardestroyer_damage",
            ],
            "Ion stun": ["pi_damage_elec_cap00"],
        });
    });

    // Eight shipped engine effects carry the bare marker and the word, `p_nebulonengines` on two
    // models among them, and the `pe` rule misses every one.
    it("finds the engines by the word too, in a name no family's marker claims", () => {
        assert.deepEqual(
            grouped(
                named(
                    "pe_tartanengine_lrg",
                    "pte_tartanengine_lrg",
                    "p_nebulonengines",
                    "p_mcrowengine",
                ),
            ),
            {
                Engines: [
                    "pe_tartanengine_lrg",
                    "p_nebulonengines",
                    "p_mcrowengine",
                ],
                "Turbo engines": ["pte_tartanengine_lrg"],
            },
        );
    });

    it("lists the kinds after the families, in their own fixed order", () => {
        assert.deepEqual(
            particleGroups(
                named(
                    "p_blink_white",
                    "p_smoke_tiny01",
                    "p_explosion_med01",
                    "pi_damage_elec_SD00",
                    "pe_victoryengines",
                ),
            ).map((group) => `${group.source} ${group.label}`),
            [
                "family Engines",
                "family Ion stun",
                "kind Explosions",
                "kind Smoke",
                "kind Lights",
            ],
        );
    });

    it("offers no catch-all for the effects that are simply always on", () => {
        // `Ambient` was every ungated system on the model under one heading - which on the Tartan
        // was all seven of them, engines and ability effects together. A group that means "the
        // rest" is not a bulk switch anyone reaches for.
        const groups = particleGroups(
            context([
                particle({ id: "a", systemRef: "pe_x", gate: "Always" }),
                particle({ id: "b", systemRef: "pptw_y", gate: "Always" }),
            ]),
        );

        assert.equal(
            groups.some((group) => /ambient/i.test(group.label)),
            false,
        );
    });

    it("keeps the families in a fixed order, so the list never shuffles", () => {
        const groups = particleGroups(
            context([
                particle({
                    id: "a",
                    systemRef: "pi_damage_elec_SD00",
                    gate: "Always",
                }),
                particle({
                    id: "b",
                    systemRef: "pe_victoryengines",
                    gate: "HardpointAlive",
                }),
                particle({
                    id: "c",
                    systemRef: "p_hp_imperial_damage",
                    gate: "HardpointDestroyed",
                }),
            ]),
        );

        assert.deepEqual(
            groups.map((group) => group.label),
            ["Engines", "Hardpoint damage", "Ion stun"],
        );
    });

    it("says nothing about an empty scene", () => {
        assert.deepEqual(particleGroups(context([])), []);
    });

    it("keys groups stably, so a reload does not reset the panel", () => {
        const particles = [
            particle({ id: "a", gate: "HardpointDestroyed" }),
            particle({ id: "b", gate: "HardpointDestroyed" }),
        ];

        assert.deepEqual(
            particleGroups(context(particles)).map((group) => group.id),
            particleGroups(context(particles)).map((group) => group.id),
        );
    });
});

describe("groupState", () => {
    // A press used to write "shown" or "hidden" on every member, also where the model already did
    // that. Such a word outranks every switch of the model for good: MEASURED on a mod's capital
    // ship, one press on and off left 193 rows set by hand, and a hardpoint destroyed afterwards
    // lit no fire.
    it("writes the reader's word on a group's rows only where it disagrees with the model", () => {
        const authored = new Map([
            ["particle:blink", true],
            ["bone:3", false],
        ]);
        const rows = [...authored.keys()];
        const drawn = (row: string): boolean => authored.get(row) ?? true;

        assert.deepEqual(groupChanges(rows, true, drawn), [
            { row: "particle:blink", override: null },
            { row: "bone:3", override: "shown" },
        ]);
        assert.deepEqual(groupChanges(rows, false, drawn), [
            { row: "particle:blink", override: "hidden" },
            { row: "bone:3", override: null },
        ]);
    });

    const group = {
        id: "family:engines",
        label: "Engines",
        source: "family" as const,
        ids: ["a", "b"],
    };

    it("reads all when every system in it is shown", () => {
        assert.equal(groupState(group, new Set(["a", "b"])), "all");
    });

    it("reads none when not one is", () => {
        assert.equal(groupState(group, new Set()), "none");
    });

    it("reads some when the group is split", () => {
        // The state that makes the panel a VIEW of the tree rather than a second source of truth:
        // switching one system off in the tree has to show up here as a mixed group.
        assert.equal(groupState(group, new Set(["a"])), "some");
    });

    it("reads none for a group with nothing in it", () => {
        assert.equal(groupState({ ...group, ids: [] }, new Set(["a"])), "none");
    });
});

describe("listedInModelTree", () => {
    it("lists an effect the model itself declares", () => {
        // A proxy on a bone. It is part of the asset, so it is part of the tree of the asset.
        assert.equal(listedInModelTree("model"), true);
    });

    it("keeps a gameplay effect out of it", () => {
        // The reported fault: `p_explosion_big00` appeared under Root on a Nebulon-B, and ticking it
        // did nothing. A death explosion and a wreck's trailing fire are asked for BY NAME at the
        // moment they are needed, so they are in no proxy list and hang off no bone - `ownerOf`
        // falls back to the root bone and files them there. They are what the game DOES to the
        // model, not what the model is made of.
        assert.equal(listedInModelTree("gameplay"), false);
    });
});

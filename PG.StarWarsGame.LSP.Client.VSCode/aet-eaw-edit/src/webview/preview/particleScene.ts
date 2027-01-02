// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Bulk switches over a scene's particle systems.
//
// There are three levels of "is this effect drawn?", and each has exactly one home. The MASTER - draw
// effects at all - is a scene control and lives on the viewport beside the grid. A SYSTEM is one
// proxy and lives as its own row in the model tree, under the bone it is attached to. This module is the
// level between: a GROUP, which is a named set of systems switched together.
//
// A group holds no state of its own. It names systems and reads their visibility back to work out
// whether it is on, off or split - so the tree stays the single source of truth and the panel can
// never disagree with it. An earlier version kept a `hiddenGroups` set beside the tree's own state,
// and the two drifted apart exactly as often as you would expect.
//
// A group is a MEANING - the engines, the hardpoint damage, the power-to-weapons effects - and each
// meaning appears exactly once. Two rules find the families, because neither alone can: the GATE the
// model assigns, and the marker PREFIX the artist writes into the name. See `FAMILIES`. What no
// family claims is grouped by the KIND of effect it is - an explosion, smoke, a light - read off
// the words in its name. See `KINDS`.
//
// A system can belong to two families at once - one by its gate, another by its marker - and is then
// switched by either. Of the kinds it is in one.

import * as l10n from "@vscode/l10n";
import {
    PREVIEW_PARTICLE_GATE,
    type PreviewHardpoint,
    type PreviewParticle,
} from "../../protocol/modelPreview";
import { type OverrideChange, setRow } from "./visibility";

/**
 * Where a loaded particle system came from.
 *
 * `model` is a proxy the subject itself declares - it is in the scene's particle list, it names a
 * bone, and it is part of what the asset IS. `gameplay` is everything the Gameplay lens asks for by
 * NAME at the moment it needs it: a hardpoint's death explosion, a wreck's trailing fire, an
 * object-level effect. Those are in no proxy list and hang off no bone.
 *
 * Stated by the caller rather than inferred. The two arrive through the same `addParticleSystem`,
 * and every attempt to tell them apart afterwards has to guess from the anchor - which is exactly
 * what put `p_explosion_big00` under Root in the model tree with a checkbox that did nothing.
 */
export type ParticleOrigin = "model" | "gameplay";

/**
 * Whether a loaded effect belongs in the MODEL tree.
 *
 * The tree is a list of what the asset is made of. A gameplay effect is not part of it: it has no
 * place in the hierarchy, so `ownerOf` files it under the root bone by fallback, and its visibility
 * is driven by the event that fired it rather than by the row chain - which is why its tick looked
 * dead. It stays visible to the Gameplay lens, which is what owns it.
 */
export function listedInModelTree(origin: ParticleOrigin): boolean {
    return origin === "model";
}

/** Whether a group is a family, found by its gate or its marker, or a kind of effect, found by a word. */
export type ParticleGroupSource = "family" | "kind";

/** One bulk-switchable set of particle systems. */
export interface ParticleGroup {
    /** Stable across loads, so React keys and the panel's ordering survive a reload. */
    id: string;
    label: string;
    source: ParticleGroupSource;
    /** The scene ids of the systems in it. Ids, not indices - a system's id survives a reload. */
    ids: string[];
}

/**
 * Everything the grouping is allowed to look at.
 *
 * A record rather than a bare particle array on purpose. A future family may need the object's own
 * data - one weapon's whole signature, say - and passing a context means it can be added without
 * touching the ones already here or the panel that draws them.
 */
export interface GroupingContext {
    particles: readonly PreviewParticle[];
    hardpoints: readonly PreviewHardpoint[];
}

/**
 * The marker token an effect name starts with.
 *
 * Measured over both shipped trees, 1957 assets: the leading token is the artist's statement of
 * what KIND of effect this is - 66 `pe_` engine glows, 6 `pte_` turbo engines, 5 `pptw_`, 3 each of
 * `prs_`, `pgw_` and `pi_`.
 *
 * The bare `p` is the exception, and it is not a small one: 502 of the 1957 start with it, so on its
 * own it says nothing beyond "this is a particle" and would put every generic effect on the model
 * under one heading. There the token AFTER it is the name - `p_hp` is the hardpoint damage family,
 * `p_explosion` the blasts.
 *
 * The whole TOKEN, never the leading characters: `pte_` starts with `pt`, not with `pe`, and the
 * Corvette and the Tartan both carry `pe_` and `pte_` effects that must not merge.
 */
export function effectPrefix(systemRef: string): string {
    const parts = systemRef.toLowerCase().split("_");

    return parts[0] === "p" && parts.length > 1 ? `p_${parts[1]}` : parts[0];
}

/**
 * A named kind of effect, and the two ways one can be recognised.
 *
 * `gates` is what the MODEL says - the server assigns them from `Engine_Particles` and
 * `Damage_Particles`, so a gate is the object's own statement about what an effect is for.
 * `prefixes` is what the ARTIST says, in the name. Both are evidence for the same question and a
 * family takes the union of what they find.
 *
 * One family per meaning is the whole point of the rewrite. There used to be two groupers - one
 * over gates, one over whole system names - listing the same systems twice: a Nebulon-B showed
 * `Hardpoint damage` and `p_hp_stardestroyer_damage` as separate rows over the same six proxies, so
 * ticking either moved the other and nothing on screen said why.
 *
 * Neither rule alone is enough, which is why both are here. The Tartan and the Corvette carry their
 * engine effects on gate `Always`, because neither declares an engine hardpoint - a gate-only rule
 * finds no engines at all on them, which is the missing engine switch that was reported. And a
 * name-only rule splits Home One's `pe_homeoneengines_lrg/_med/_sml` into three groups of one.
 *
 * Only meanings that can be defended are named. `pas_` (`Pas_sprint`) and `pem_`
 * (`Pem_invulnerability`) are ability markers whose expansion is a guess, so they get no label
 * this file cannot stand behind, and no group.
 */
interface EffectFamily {
    id: string;
    label: string;
    /** Gates the model assigns, if any. */
    gates?: readonly string[];
    /** Marker prefixes, as {@link effectPrefix} reads them. */
    prefixes?: readonly string[];
    /**
     * Words that make an effect this family's where no family's gate or marker claims it.
     *
     * The weakest of the three, so it never moves an effect out of a family that named it: both of
     * the Tartan's `pte_tartanengine` glows hold the word `engine` and are its turbo engines.
     */
    words?: readonly string[];
}

/** The families, in the order the panel lists them. Fixed, so the list never shuffles. */
const FAMILIES: readonly EffectFamily[] = [
    {
        id: "engines",
        label: l10n.t("Engines"),
        gates: [PREVIEW_PARTICLE_GATE.hardpointAlive],
        prefixes: ["pe"],
        // Eight shipped engine effects carry the bare marker: `p_nebulonengines` on two models,
        // `p_mcrowengine`, `p_rz52boardingengines` and five more.
        words: ["engine"],
    },
    {
        id: "hardpointDamage",
        label: l10n.t("Hardpoint damage"),
        gates: [PREVIEW_PARTICLE_GATE.hardpointDestroyed],
        prefixes: ["p_hp"],
    },
    {
        id: "turbo",
        label: l10n.t("Turbo engines"),
        prefixes: ["pte"],
    },
    {
        id: "powerToWeapons",
        label: l10n.t("Power to weapons"),
        prefixes: ["pptw"],
    },
    { id: "missileShield", label: l10n.t("Missile shield"), prefixes: ["prs"] },
    { id: "gravityWell", label: l10n.t("Gravity well"), prefixes: ["pgw"] },
    // ION STUN, not "internal damage" - the user's correction, and the name was a guess from the
    // start. An ion-stunned ship is what this draws: the tag is `Projectile_Ion_Stun_On_Detonation`,
    // carried by exactly TWO shipped projectiles (`Proj_Ion_Cannon_Planetary` and
    // `Proj_Ion_Cannon_Medium_Laser_Blue`), each alongside a stun duration, a speed reduction, a
    // shot-rate reduction and `Projectile_Disable_Engines_Duration`.
    //
    // The three assets agree: `Pi_damage_elec_cap00`, `_sd00` and `_small00` - electrical damage in
    // capital, Star Destroyer and small sizes, which is what a stunned hull crackles with.
    { id: "ionStun", label: l10n.t("Ion stun"), prefixes: ["pi"] },
];

/**
 * A kind of effect, read off the words in a name.
 *
 * What no family claims is still something - an explosion, smoke, a blinking light - and the artist
 * says which in the name, somewhere in it and in no fixed place: `p_explosion_med01`,
 * `p_imperial_midshipsmoke`, `p_rb_stationblink`. Measured over both shipped trees: 3,340 models carry
 * 8,186 effects that no family claims, under 323 names, and these ten kinds hold 7,766 of them. The
 * 377 left are ability effects, weather and map dressing, of no kind.
 *
 * It replaces a grouping by the second word of the file name, which put the AT-AT's effects under
 * `P atat` and split its electrical damage into `P electricalstatic` and `P electricalstatic3`.
 */
interface EffectKind {
    id: string;
    label: string;
    /** Found anywhere in the name. */
    words: readonly string[];
    /**
     * Found only as a whole part of the name, between two underscores: for a word too short to look
     * for inside other words.
     */
    parts?: readonly string[];
}

/**
 * The kinds, in the order they are tried and the panel lists them.
 *
 * The order decides for a name that holds the words of two kinds, and an effect is in ONE of them: a
 * death's smoke (`p_rebelsmokedeath`) is switched with the deaths, an explosion's
 * (`p_explosion_smoke_small_thin5`) with the explosions, electrical damage (`p_damage_elec04`) is not
 * plain damage, and smoking chunks (`p_ds_chunksmoke00`) are smoke.
 */
const KINDS: readonly EffectKind[] = [
    {
        id: "death",
        label: l10n.t("Death"),
        words: ["death", "destroy"],
        parts: ["die"],
    },
    {
        id: "explosions",
        label: l10n.t("Explosions"),
        words: ["explo", "detonat"],
    },
    { id: "fire", label: l10n.t("Fire"), words: ["fire", "flame"] },
    {
        id: "electricalDamage",
        label: l10n.t("Electrical damage"),
        words: ["elec", "static", "spark"],
    },
    { id: "smoke", label: l10n.t("Smoke"), words: ["smoke", "smog"] },
    { id: "steam", label: l10n.t("Steam"), words: ["steam"] },
    { id: "dust", label: l10n.t("Dust"), words: ["dust", "puff", "dirt"] },
    {
        id: "debris",
        label: l10n.t("Debris"),
        words: ["debris", "debre", "junk", "chunks"],
    },
    { id: "damage", label: l10n.t("Damage"), words: ["damage"] },
    {
        id: "lights",
        label: l10n.t("Lights"),
        words: ["blink", "glow", "light", "lensflare", "throb"],
    },
];

/**
 * Names that hold a kind's word and are not of that kind, taken out of a name before its words are
 * looked for: lightning is no light, the Death Star's laser no death, a blaster's fire no fire, and a
 * Star Destroyer nothing destroyed. All four are in the shipped trees.
 */
const LOOK_ALIKES = /lightning|deathstar|blasterfire|destroyer/g;

/** Whether a name holds one of the words: anywhere in it, or as one of its parts. */
function holds(
    name: string,
    words: readonly string[],
    parts: readonly string[] = [],
): boolean {
    return (
        words.some((word) => name.includes(word)) ||
        (parts.length > 0 &&
            name.split("_").some((part) => parts.includes(part)))
    );
}

/** Whether a family recognises this system, by either kind of evidence the model and the artist give. */
function claims(family: EffectFamily, particle: PreviewParticle): boolean {
    return (
        (family.gates?.includes(particle.gate) ?? false) ||
        (family.prefixes?.includes(effectPrefix(particle.systemRef)) ?? false)
    );
}

/**
 * Every bulk switch this scene offers.
 *
 * A system is first what a family's gate or marker says it is, and can be of two families at once.
 * One that no family claims that way is read by the words in its name: a family's word first, then
 * the first kind whose word it holds. One that holds none is in no group.
 *
 * A group is kept at ONE member. That is deliberate and it was a reported fault: the Nebulon-B
 * carries a single `pe_nebulonengines`, a floor of two dropped it, and the one group a reader wanted
 * on that ship was the one it never showed. A group of one is still a meaning - it says "these are
 * the engines" where the row only says a name.
 *
 * There is no catch-all for what is left. `Ambient` used to be every ungated system on the model
 * under one heading, which on the Tartan was all seven of them - engines, turbo engines and ability
 * effects together. A group meaning "the rest" is not a bulk switch anyone reaches for, and neither
 * is one that can only repeat a word of a file name: `Pas_sprint` is one system and one row.
 */
export function particleGroups(context: GroupingContext): ParticleGroup[] {
    const { particles } = context;
    const members = new Map<string, string[]>();
    const add = (group: string, id: string): void => {
        const ids = members.get(group);

        if (ids === undefined) {
            members.set(group, [id]);
        } else {
            ids.push(id);
        }
    };

    // In the scene's order, so a group lists its systems as the model declares them.
    for (const particle of particles) {
        const families = FAMILIES.filter((family) => claims(family, particle));

        if (families.length > 0) {
            for (const family of families) {
                add(`family:${family.id}`, particle.id);
            }

            continue;
        }

        const name = particle.systemRef.toLowerCase().replace(LOOK_ALIKES, "");
        const family = FAMILIES.find((one) => holds(name, one.words ?? []));

        if (family !== undefined) {
            add(`family:${family.id}`, particle.id);

            continue;
        }

        const kind = KINDS.find((one) => holds(name, one.words, one.parts));

        if (kind !== undefined) {
            add(`kind:${kind.id}`, particle.id);
        }
    }

    const listed = (
        source: ParticleGroupSource,
        named: readonly { id: string; label: string }[],
    ): ParticleGroup[] =>
        named.flatMap(({ id, label }) => {
            const ids = members.get(`${source}:${id}`);

            return ids === undefined
                ? []
                : [{ id: `${source}:${id}`, label, source, ids }];
        });

    return [...listed("family", FAMILIES), ...listed("kind", KINDS)];
}

/** Whether a group is fully on, fully off, or split. */
export type GroupState = "all" | "some" | "none";

/**
 * What a group's switch should read, given which systems are actually drawn.
 *
 * Derived rather than stored - that is the whole point. Switching one system off in the tree makes
 * its groups read `some` without anything having to tell them.
 */
export function groupState(
    group: ParticleGroup,
    shown: ReadonlySet<string>,
): GroupState {
    const on = group.ids.filter((id) => shown.has(id)).length;

    if (on === 0) {
        return "none";
    }

    return on === group.ids.length ? "all" : "some";
}

/**
 * What a press on a group writes: the reader's word on each member's row, as a press on that row
 * would write it - only where it disagrees with what the model does there. See `setRow`.
 *
 * `authored` says what a row does when the reader has said nothing about it.
 */
export function groupChanges(
    rows: readonly string[],
    visible: boolean,
    authored: (row: string) => boolean,
): OverrideChange[] {
    return rows.flatMap((row) => setRow(row, [], visible, authored(row)));
}

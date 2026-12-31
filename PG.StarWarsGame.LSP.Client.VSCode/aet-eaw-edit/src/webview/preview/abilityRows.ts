// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What a unit can DO, and what switching it on shows.
//
// An ability is a row to activate: its bound particle proxies come on, the clips it plays in the
// game play, and the effect its own record names starts where the game puts it. Which clips and
// which effect is the ability's TYPE's to say, never the record's alone - see `abilityEffects.ts`
// and the server's table of the clips each ability plays.
//
// Holding a proxy off is the same mechanism as any other hidden effect, deliberately - the emission
// gate resolves `emitting && root.visible` at one point of use, so a held burst does NOT burn its
// life away unseen and then come back exhausted. That defect cost a whole session to find once; see
// `project_preview_effect_rows`. Nothing here needs to know about it beyond routing visibility
// through the same call every other effect uses.

import * as l10n from "@vscode/l10n";
import type {
    PreviewAbility,
    PreviewParticle,
} from "../../protocol/modelPreview";
import {
    type AbilityEffect,
    abilityEffect,
    countdownSeconds,
    effectOnTarget,
} from "./abilityEffects";
import { groupsSwitchedBy, inGroup } from "./effectGroups";
import { blastTouches, isBlast } from "./blastStages";
import { isCloak } from "./cloakWrites";

/** One row in the Gameplay dock's Abilities section. */
export interface AbilityRow {
    /** The `Type`, which is what binds a proxy and what a modder searches for. */
    type: string;
    /**
     * What the row is called: the command bar's own words when they resolve, the type otherwise.
     *
     * NOT `guiName` - that names a `SpecialAbility` block and is an identifier, not display text.
     * Labelling with it put `Corvette_Turbo_Ability` where the reader expects "Turbo Boost", and
     * since 39% of shipped abilities carry the tag, that was the common case rather than the edge.
     */
    label: string;
    /** The tooltip the game shows, when the project ships the text. */
    description: string | null;
    /**
     * The command-bar icon, ready to draw. Null means nothing could be asserted about it - draw no
     * slot rather than a placeholder, since the server already sends the placeholder (and a
     * problem) for an icon that IS named and missing.
     */
    iconDataUri: string | null;
    /**
     * The `SpecialAbility` this ability names, for a jump to where it is defined. Null when it
     * names none, which is most of them - the row simply offers nothing to click then.
     */
    definition: string | null;
    detail: string;
    proxyCount: number;
    /**
     * The `SpecialAbility` block this names - an IDENTIFIER, never display text.
     *
     * Carried so the info flyout can show it. It is on 39% of shipped abilities and it is what a
     * jump resolves; putting it where a name belongs is what once wrote `Corvette_Turbo_Ability`
     * over a button the reader expected to say "Turbo Boost".
     */
    guiName: string | null;
    rechargeSeconds: number | null;
    expirationSeconds: number | null;
    particleEffect: string | null;
    ownerAttachmentBone: string | null;
    modifiers: readonly { stat: string; factor: number }[];
    deployClip: string | null;
    undeployClip: string | null;
    /** The clips it plays one after another when it is used: a troop deployment's. */
    sequenceClips: readonly string[];
    /** The effect using it shows on the unit, or null where it shows none there. */
    effect: AbilityEffect | null;
    /**
     * Whether activating this would change anything VISIBLE, and so whether it gets a switch.
     *
     * A row without one is not a lesser row. DEFEND changes weapon delay, shield regen, energy
     * regen and speed and shows nothing at all - so it gets its modifiers spelled out instead of a
     * dead control. A disabled switch was worse than useless there: it implied the ability was
     * broken rather than invisible.
     */
    drivesSomething: boolean;
    title: string;
}

/**
 * Which particle ids each ability drives.
 *
 * Keyed by ability TYPE and valued by particle ID, because the server binds by proxy BONE NAME and
 * a bone name is not an identity - a Star Destroyer carries twenty proxies of one name. Resolving
 * to ids here is what stops nineteen of twenty engines staying dark.
 */
export function abilityProxies(
    abilities: readonly PreviewAbility[],
    particles: readonly PreviewParticle[],
): Map<string, string[]> {
    const byAbility = new Map<string, string[]>();

    for (const ability of abilities) {
        if (ability.proxyNames.length === 0) {
            continue;
        }

        const wanted = new Set(
            ability.proxyNames.map((name) => name.toLowerCase()),
        );
        const ids = particles
            .filter((particle) => wanted.has(particle.bone.toLowerCase()))
            .map((particle) => particle.id);

        if (ids.length > 0) {
            byAbility.set(ability.type, ids);
        }
    }

    return byAbility;
}

/**
 * Ability types that reveal the model's SHIELD MESH.
 *
 * A table rather than a name test, deliberately: `MISSILE_SHIELD` and `SHIELD_FLARE` carry the word
 * and are different abilities, so guessing from it would light the mesh for the wrong ones.
 *
 * The mesh itself ships hidden - `MeshShield.fx` on `Ev_stardestroyer.alo` carries
 * `alamoHidden: true` - which is why the shield is invisible until something asks for it. Missing
 * this channel is what made DEFEND look like a dead switch: it declares no proxy, no bone, no
 * particle and no clip, and revealing the shield is the whole of what it shows.
 */
const SHIELD_ABILITIES = new Set(["DEFEND"]);

/** Whether this ability type reveals the shield mesh. */
export function revealsShield(abilityType: string): boolean {
    return SHIELD_ABILITIES.has(abilityType.trim().toUpperCase());
}

/**
 * Whether this ability type CLOAKS the unit - what it hides and shows is `cloakWrites.ts`'s.
 *
 * A table rather than a name test, and the two members do not share a word - which is the whole
 * argument for the table. `TIE_Phantom`, `Vengeance_Frigate`, `Tyber_Zann` and `Urai_Fen` declare
 * STEALTH; `Luke_Skywalker_Jedi` declares FORCE_CLOAK and carries the same `stealth` mesh. Reading
 * the mesh's own name for the ability would have left Luke's shell dead.
 */
export function revealsStealth(abilityType: string): boolean {
    return isCloak(abilityType);
}

/**
 * How long this ability's blast builds up, or null for any other ability and for one whose type has no
 * block that says: the game has nothing to apply then.
 */
export function blastCharge(ability: PreviewAbility): number | null {
    return isBlast(ability.type) ? (ability.chargeUpSeconds ?? null) : null;
}

/** Whether any active ability is currently holding the shield mesh visible. */
export function shieldRevealed(active: ReadonlySet<string>): boolean {
    for (const type of active) {
        if (revealsShield(type)) {
            return true;
        }
    }

    return false;
}

/**
 * The rows one ability speaks for.
 *
 * Every channel an ability drives is a write of the part's STATE switch: a proxy's state and the
 * shield and shell meshes' state. The reader's own word sits above every switch. So a single tick on
 * one of these rows outranks the ability permanently - the switch still fires, the chain still
 * ignores it, and there is no way back short of resetting the whole model. That is the defect this
 * exists to fix.
 *
 * The answer is the same one a clip already gets: switching an ability TAKES ITS OWN ROWS BACK, the
 * way starting a clip takes the whole model back (`clearRowOverrides`). A clip may be global
 * because it resets the pose; an ability may not, because it is one statement about a handful of
 * rows and the reader's word on everything else still stands.
 */
export interface AbilityOwnership {
    /** The particle systems this ability switches: every effect in the name groups it writes. */
    systemIds: readonly string[];
    /** Whether it speaks for the model's shield mesh. */
    shieldMesh: boolean;
    /**
     * The cloak it is, or null: a cloak speaks for every part it writes - its BASEMESH and STEALTH
     * parts and the attached models, see `cloakWrites.ts`.
     */
    cloak: string | null;
    /** Whether it is the blast, which speaks for its `buildup` and `charged` parts. */
    blast: boolean;
}

/** What switching one ability takes back from the reader. */
export function abilityOwnership(
    type: string,
    particles: readonly PreviewParticle[],
): AbilityOwnership {
    const groups = groupsSwitchedBy(type);
    const blast = isBlast(type);

    return {
        systemIds: particles
            .filter(
                (particle) =>
                    groups.some((group) =>
                        inGroup(particle.systemRef, group),
                    ) ||
                    (blast && blastTouches(particle.systemRef)),
            )
            .map((particle) => particle.id),
        shieldMesh: revealsShield(type),
        cloak: revealsStealth(type) ? type : null,
        blast,
    };
}

/** The clip to play for a change of state, or null when the model ships none for that direction. */
export function clipFor(
    ability: PreviewAbility,
    activating: boolean,
): string | null {
    const declared =
        (activating ? ability.deployClip : ability.undeployClip) ?? "";

    // The XML names a FILE; the mixer holds the clip under its STEM. Measured on the X-Wing: the
    // ability declares `rv_xwing_deploy_00.ala` and the loaded glTF animation is called
    // `rv_xwing_deploy_00`, so `Viewport.play` looked the clip up by a name no clip has and found
    // nothing - silently, which is why the panel went on reporting one as playing.
    //
    // Only an `.ala` comes off, rather than everything after the last dot: nothing guarantees a mod
    // writes the extension at all, and a name that merely contains a dot must survive intact.
    const stem = clipStem(declared);

    return stem === "" ? null : stem;
}

/** A clip's name without the extension its file has: what the mixer holds it under. */
function clipStem(named: string): string {
    return named.replace(/\.ala$/i, "").trim();
}

/**
 * The loaded clip a named one is.
 *
 * The server names a FILE, as its catalogue lists it. The model's clips are held under their stems
 * as the conversion wrote them, and the player takes a clip by exactly that name: asked for by its
 * file name, a clip of a run was refused and the run ended on the spot. Two writers spell the two
 * names, so the letter case is not compared either.
 *
 * A name no loaded clip answers to stays its stem - also while no clip is loaded yet, so a model
 * still arriving plays it when its clips do.
 */
export function loadedClip(named: string, loaded: readonly string[]): string {
    const stem = clipStem(named);
    const wanted = stem.toLowerCase();

    return loaded.find((clip) => clip.toLowerCase() === wanted) ?? stem;
}

/** A row per declared ability, in document order. */
export function abilityRows(
    abilities: readonly PreviewAbility[],
    proxies: ReadonlyMap<string, string[]>,
): AbilityRow[] {
    return abilities.map((ability) => {
        const proxyCount = proxies.get(ability.type)?.length ?? 0;
        const deployClip = ability.deployClip ?? null;
        const undeployClip = ability.undeployClip ?? null;
        const sequenceClips = ability.sequenceClips ?? [];
        const effect = abilityEffect(ability);

        // What a press SHOWS on this model. A bone or an effect in the record is not that: the
        // record of a troop deployment lists the bones its troopers hang on, and concentrate
        // fire names an effect the game puts on the target. A self-destruct that counts down
        // shows its light and the unit's death, whether or not it names an effect.
        const drivesSomething =
            proxyCount > 0 ||
            deployClip !== null ||
            sequenceClips.length > 0 ||
            revealsShield(ability.type) ||
            revealsStealth(ability.type) ||
            blastCharge(ability) !== null ||
            countdownSeconds(ability) !== null ||
            effect !== null;

        const definition = (ability.guiName ?? "").trim();

        return {
            type: ability.type,
            label:
                (ability.name ?? "").trim() === ""
                    ? ability.type
                    : ability.name!.trim(),
            description:
                (ability.description ?? "").trim() === ""
                    ? null
                    : ability.description!,
            iconDataUri:
                (ability.iconDataUri ?? "") === ""
                    ? null
                    : ability.iconDataUri!,
            definition: definition === "" ? null : definition,
            detail: detailOf(
                ability,
                proxyCount,
                deployClip,
                undeployClip,
                sequenceClips.length,
            ),
            guiName: (ability.guiName ?? "") === "" ? null : ability.guiName!,
            rechargeSeconds: ability.rechargeSeconds ?? null,
            expirationSeconds: ability.expirationSeconds ?? null,
            particleEffect:
                (ability.particleEffect ?? "") === ""
                    ? null
                    : ability.particleEffect!,
            ownerAttachmentBone:
                (ability.ownerAttachmentBone ?? "") === ""
                    ? null
                    : ability.ownerAttachmentBone!,
            modifiers: ability.modifiers ?? [],
            proxyCount,
            deployClip,
            undeployClip,
            sequenceClips,
            effect,
            drivesSomething,
            title: drivesSomething
                ? l10n.t("Show what {0} drives on this model", ability.type)
                : effectOnTarget(ability)
                  ? l10n.t("{0} - the effect is on the target", ability.type)
                  : l10n.t("{0} - no effect on this model", ability.type),
        };
    });
}

function detailOf(
    ability: PreviewAbility,
    proxyCount: number,
    deployClip: string | null,
    undeployClip: string | null,
    sequenceLength: number,
): string {
    const parts: string[] = [];

    if (proxyCount > 0) {
        parts.push(
            proxyCount === 1
                ? l10n.t("1 effect")
                : l10n.t("{0} effects", proxyCount),
        );
    }

    if ((ability.particleEffect ?? "") !== "") {
        parts.push(ability.particleEffect!);
    }

    if ((ability.ownerAttachmentBone ?? "") !== "") {
        parts.push(l10n.t("on {0}", ability.ownerAttachmentBone!));
    }

    if (revealsShield(ability.type)) {
        parts.push(l10n.t("shows the shield mesh"));
    }

    // Said on the row because the ability declares nothing else: `TIE_Phantom`'s STEALTH is a type
    // and an icon, so without this the row read "no effects, bones or animations" beside a key
    // that cloaks the ship.
    if (revealsStealth(ability.type)) {
        parts.push(l10n.t("hides the base mesh, shows the stealth mesh"));
    }

    if (deployClip !== null) {
        // Named rather than counted: which clip plays is the thing a reader is checking.
        parts.push(
            undeployClip === null
                ? l10n.t("deploy only")
                : l10n.t("deploy and undeploy"),
        );
    }

    if (sequenceLength > 0) {
        parts.push(l10n.t("{0} animations in a row", sequenceLength));
    }

    // What a stat-only ability actually does. Written as the game writes it - `speed x0.8` - so a
    // reader can match it against the XML without translating.
    for (const modifier of ability.modifiers ?? []) {
        parts.push(`${statLabel(modifier.stat)} x${num(modifier.factor)}`);
    }

    if (
        ability.rechargeSeconds !== null &&
        ability.rechargeSeconds !== undefined
    ) {
        parts.push(l10n.t("{0}s recharge", num(ability.rechargeSeconds)));
    }

    if (
        ability.expirationSeconds !== null &&
        ability.expirationSeconds !== undefined
    ) {
        parts.push(l10n.t("lasts {0}s", num(ability.expirationSeconds)));
    }

    return parts.length === 0
        ? l10n.t("no effects, bones or animations")
        : parts.join(" - ");
}

/**
 * `SPEED_MULTIPLIER` as a person reads it.
 *
 * The suffix carries no information once the value is written as `x0.8`, and dropping it is what
 * lets four modifiers fit on a row instead of two.
 */
function statLabel(stat: string): string {
    return stat
        .replace(/_MULTIPLIER$/i, "")
        .toLowerCase()
        .replaceAll("_", " ");
}

/** A number as a person writes it: the XML's `60.0000` is `60`. */
function num(value: number): string {
    return Number.parseFloat(value.toFixed(4)).toString();
}

/**
 * What the row's Definition button promises, in both of its states.
 *
 * The button stays on every row and goes disabled where the ability names nothing, so the title is
 * the whole of the explanation for why it will not act. Naming the TYPE in that case matters: the
 * reader is looking at a list of twenty rows and needs to know which one is being talked about.
 */
export function gotoDefinitionTitle(row: AbilityRow): string {
    return row.definition === null
        ? l10n.t("{0} - no ability block", row.type)
        : l10n.t("Open where {0} is defined", row.definition);
}

/**
 * The whole of what an ability key on the command bar can say about itself.
 *
 * The bar draws an ICON and nothing else - that is what makes it a command bar rather than a list -
 * so the tooltip is the only place the name, the tooltip text and the effect tally appear. It is
 * three lines rather than a sentence because they answer three different questions: what is this,
 * what does the game say it does, and what will pressing it show me.
 *
 * A key that drives nothing is DISABLED and gets a fourth line saying why: {@link AbilityRow.title}
 * carries "no effect on this model". A dead control that
 * cannot explain itself is worse than no control. A key that does drive something needs no such
 * line: its detail already says what, and pressing it shows you.
 */
export function abilityBarTitle(row: AbilityRow): string {
    const head =
        row.label === row.type ? row.type : `${row.label} (${row.type})`;
    const lines = [head];

    if (row.description !== null) {
        lines.push(row.description);
    }

    // The TALLY, not the action wording - `title` says "Show what X drives", which the icon being
    // pressable already says, while `detail` is the answer: "2 effects, 60s recharge".
    lines.push(row.detail);

    if (!row.drivesSomething) {
        lines.push(row.title);
    }

    return lines.join("\n");
}

/**
 * What the FILE says about an ability, as labelled rows for its info flyout.
 *
 * The card's face carries what the GAME tells a player - the icon, the localised name and its
 * description. Everything here is the other half: the numbers and the names a modder checks against
 * their own XML. They used to run together into one paragraph under the description, so the
 * reader's own prose and the measurements had no seam between them.
 *
 * Pairs, so the order is part of it, and nothing the file does not declare.
 */
export function abilityFacts(row: AbilityRow): [string, string][] {
    const seconds = (value: number | null): string | null =>
        value === null ? null : `${value}s`;

    const rows: [string, string | null][] = [
        [l10n.t("Recharge"), seconds(row.rechargeSeconds)],
        [l10n.t("Lasts"), seconds(row.expirationSeconds)],
        [l10n.t("Defined by"), row.guiName],
        [l10n.t("Effect"), row.particleEffect],
        [l10n.t("On bone"), row.ownerAttachmentBone],
        [
            l10n.t("Effects driven"),
            row.proxyCount === 0 ? null : String(row.proxyCount),
        ],
        [l10n.t("Deploy animation"), row.deployClip],
        [l10n.t("Undeploy animation"), row.undeployClip],
        // Named, each one: which clips play, and in which order, is what a reader checks.
        [
            l10n.t("Animations"),
            row.sequenceClips.length === 0
                ? null
                : row.sequenceClips.join(", "),
        ],
        // As the game writes them - `speed x0.8` - so a reader can match the line against the XML
        // without translating it first.
        [
            l10n.t("Modifiers"),
            row.modifiers.length === 0
                ? null
                : row.modifiers
                      .map((m) => `${m.stat.toLowerCase()} x${m.factor}`)
                      .join(", "),
        ],
    ];

    return rows.filter(
        (entry): entry is [string, string] =>
            entry[1] !== null && entry[1] !== undefined && entry[1] !== "",
    );
}

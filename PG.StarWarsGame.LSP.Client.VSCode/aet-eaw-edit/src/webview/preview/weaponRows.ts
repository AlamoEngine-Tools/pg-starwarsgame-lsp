// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// One weapon, as the Gameplay dock shows it and as the viewport draws it.
//
// The scene sends measurements; a row is what a reader can act on. Keeping the two apart is what
// lets the whole thing be tested without three.js: the dock renders these rows and the viewport
// takes `visibleArcs`, and neither has to know how a nullable `Pulse_Delay` becomes a sentence.
//
// Arcs are controlled at THREE levels, the same shape the particle systems settled into: the pill
// on the stage is the master, each row is one weapon, and a fire bone is the individual thing you can
// point at in the tree. The master holds no opinion about which weapons are on - switch it off and
// back on and your picks are still there.

import * as l10n from "@vscode/l10n";

import type {
    PreviewHardpoint,
    PreviewTurret,
    PreviewWeapon,
} from "../../protocol/modelPreview";
import { PREVIEW_WEAPON_SOURCE } from "../../protocol/modelPreview";
import type { TreeItem } from "./previewTree";
import { axisRange, turretEnvelopes } from "./turretHandles";

/**
 * Which frame an arc is measured in, because the two firing paths genuinely disagree.
 *
 * - `bone` - the arc is measured in the FIRE BONE's own space, so rotating the bone rotates the
 *   arc. the weapon-aim test builds its frame from
 *   the hardpoint coordinate-system lookup, which is the hardpoint's own.
 * - `hull` - the arc takes its POSITION from the bone and its ORIENTATION from the object.
 *   the cone-of-fire test reads the muzzle matrix for its translation and then
 *   discards its rotation, rebuilding the frame from `owner->Get_Facing()`. A rotated `MuzzleA`
 *   bone therefore moves where the shot STARTS and not which way the unit may shoot.
 */
export type WeaponArcFrame = "bone" | "hull";

/**
 * Which envelope an arc is, because a turret hardpoint keeps two that are not the same shape.
 *
 * - `fire` - where the weapon may SHOOT. the weapon-aim test.
 * - `rotation` - where the BARREL may point. the turret-angle calculation.
 *
 * They differ in pitch and only in pitch: the turret branch of the firing gate tests the yaw extent
 * and has no elevation test at all, while the motion clamp applies both. So the barrel is
 * elevation-limited and the shot is not - the opposite way round from what the tag names suggest,
 * and invisible unless the two are drawn apart.
 */
export type WeaponArcKind = "fire" | "rotation";

/** One cone the viewport draws, tagged with the weapon it belongs to. */
export interface WeaponArc {
    /** The `PreviewWeapon.id` this came from, so a weapon can be switched without a rebuild. */
    weaponId: string;
    partId: string;
    bone: string;
    /** See {@link WeaponArcFrame}. The bone supplies the position either way. */
    frame: WeaponArcFrame;
    /** See {@link WeaponArcKind}. Everything that is not a turret hardpoint is `fire` only. */
    kind: WeaponArcKind;
    widthDegrees: number;
    heightDegrees: number;
    range: number;
}

/** One row in the Gameplay dock's Weapons section. */
export interface WeaponRow {
    id: string;
    /**
     * What the row is CALLED - the hardpoint's id, or the weapon's name.
     *
     * Not the type. Six laser hardpoints on one hull all declare `HARD_POINT_WEAPON_LASER`, so naming
     * rows by type gave six identical ones; the id is what separates them, and it is what the
     * Hardpoints list beside this one already shows.
     */
    name: string;
    /** The hardpoint's `Type`, which is what picks its reticle. Kept for the detail line. */
    label: string;
    /** `Hardpoint` or `Unit`, verbatim from the wire. */
    source: string;
    hardpointId: string | null;
    /** The part its fire bones live on: the attached model, or the hull. */
    partId: string;
    fireBones: string[];
    /** Empty when the weapon declares no reach, so there is nothing to draw. */
    arcs: WeaponArc[];
    cadence: string | null;
    damage: string | null;
    reach: string | null;
    cone: string | null;
    /**
     * How far a shot strays, per target category - or that none of it is applied.
     *
     * See {@link inaccuracyText}: `Fires_Forward` replaces the figures rather than joining them,
     * because the engine returns before it reaches the spread at all.
     */
    inaccuracy: string | null;
    projectileId: string | null;
    fireModes: string[];
    /** The turret this weapon sits on, when it declares one. Read by the sweep. */
    turret: PreviewTurret | null;
    /** Its hardpoint has been shot away, so the game would no longer fire it. */
    destroyed: boolean;
}

/** What `weaponRows` needs off the scene. */
export interface WeaponScene {
    weapons: readonly PreviewWeapon[];
    hardpoints: readonly PreviewHardpoint[];
}

/**
 * Builds a row per weapon.
 *
 * `destroyed` is the set of hardpoint ids the reader has blown off, exactly as `damage.ts` holds
 * it - the row reads that state rather than keeping a second copy of it.
 */
export function weaponRows(
    scene: WeaponScene,
    destroyed: ReadonlySet<string>,
): WeaponRow[] {
    // A hardpoint with no `Model_To_Attach` contributes no part - 137 of them do not - but it still
    // names fire bones, and those belong to the hull.
    const partOf = new Map(
        scene.hardpoints.map((h) => [h.id, h.partId ?? "hull"] as const),
    );

    return scene.weapons.map((weapon) => {
        const hardpointId = weapon.hardpointId ?? null;
        const partId =
            hardpointId === null ? "hull" : (partOf.get(hardpointId) ?? "hull");

        return {
            id: weapon.id,
            name: hardpointId ?? weapon.label,
            label: weapon.label,
            source: weapon.source,
            hardpointId,
            partId,
            fireBones: [...weapon.fireBones],
            arcs: arcsOf(weapon, partId),
            cadence: cadenceText(weapon),
            damage: damageText(weapon),
            reach: reachText(weapon),
            cone: coneText(weapon),
            inaccuracy: inaccuracyText(weapon),
            projectileId: weapon.projectileType ?? null,
            fireModes: [...weapon.fireModes],
            turret: weapon.turret ?? null,
            // A unit weapon belongs to the hull, which is the subject itself and is never in the
            // destroyed set - guarding on the source keeps it that way if a hardpoint is ever named
            // after the hull part.
            destroyed:
                weapon.source === PREVIEW_WEAPON_SOURCE.hardpoint &&
                hardpointId !== null &&
                destroyed.has(hardpointId),
        };
    });
}

/**
 * The arcs the viewport should be showing right now.
 *
 * `master` is the stage pill and `hiddenWeapons` the rows switched off; a destroyed hardpoint drops out
 * regardless, because its model is hidden and a cone hanging in the gap would claim the wreck still
 * shoots.
 */
export function visibleArcs(
    rows: readonly WeaponRow[],
    master: boolean,
    hiddenWeapons: ReadonlySet<string>,
): WeaponArc[] {
    if (!master) {
        return [];
    }

    return rows
        .filter((row) => !row.destroyed && !hiddenWeapons.has(row.id))
        .flatMap((row) => row.arcs);
}

/**
 * Why a weapon's tick is on offer, or why it is not.
 *
 * A disabled control has to say what would make it available - greying it out and leaving the
 * reader to guess is the failure the disable-don't-hide rule exists to avoid.
 */
export function weaponTitle(row: WeaponRow): string {
    if (row.destroyed) {
        return l10n.t(
            "This hardpoint has been shot away, so it no longer fires",
        );
    }

    return row.arcs.length > 0
        ? l10n.t("Draw this weapon's cone")
        : l10n.t("No range");
}

/** Same, for the fire-bone buttons: a bone off the hardpoint's model is not in the hull's tree. */
export function fireBoneTitle(bone: string, inTree: boolean): string {
    return inTree
        ? l10n.t("Select {0} on the model", bone)
        : l10n.t(
              "{0} is a bone of this hardpoint's own model, not of the hull",
              bone,
          );
}

/**
 * Which tree row a fire bone by that name is, so a row can point at one.
 *
 * The ONE place a weapon's bone name meets the model tree's identity, for the reason `boneIds.ts`
 * gives: every consumer that derived this for itself keyed one map by name and another by id, and
 * the lookup across them quietly matched nothing.
 *
 * A weapon names bones the way the XML writes them and the tree carries them the way the exporter
 * did, so the match is case-insensitive. A name the hull does not carry is simply absent - a
 * hardpoint's `FP_*` bone lives on the MOUNTED model, which is not in this tree, and the row's
 * button is disabled rather than selecting some other bone that happens to share the name.
 */
export function boneRowIndex(items: readonly TreeItem[]): Map<string, string> {
    const index = new Map<string, string>();

    for (const item of items) {
        // Skeleton order, first one wins. Two bones may share a name, and the reader clicking the
        // same button twice must land on the same one both times.
        if (item.kind === "bone" && !index.has(item.name.toLowerCase())) {
            index.set(item.name.toLowerCase(), item.id);
        }
    }

    return index;
}

/**
 * One cone per fire bone, or none at all.
 *
 * Reach is the gate rather than the cone tags: without a range there is no length to draw and the
 * gizmo would be a point at the muzzle.
 *
 * The angles arrive RESOLVED. The server applies the engine's defaults and normalises the two
 * conventions - a unit weapon's `Turret_*_Extent_Degrees` are plus-or-minus bounds while a
 * hardpoint's `Fire_Cone_*` are full angles - so there is no policy left to apply here. Three
 * distinct states reach us and each means something different:
 *
 * - a number: the arc, as a full angle;
 * - `null` on a `Fires_Forward` weapon: it HAS no arc, because the engine returns the hull's facing
 *   before the check is reached. A ray is the honest picture, and it is the only reading of null
 *   that is not an invention;
 * - `null` on a hardpoint that authored no cone: the engine's default is 0.0, which it then asserts
 *   against, so the hardpoint can point nowhere. A ray again, for a different reason.
 *
 * Both null cases collapse to the same zero-width ray, which is why one fallback serves both - but
 * they are not the same fact, and a future change that makes them differ has to split this.
 */
function arcsOf(weapon: PreviewWeapon, partId: string): WeaponArc[] {
    const range = weapon.range ?? 0;
    if (range <= 0) {
        return [];
    }

    const frame: WeaponArcFrame =
        weapon.source === PREVIEW_WEAPON_SOURCE.hardpoint ? "bone" : "hull";

    const fire = weapon.fireBones.map((bone): WeaponArc => ({
        weaponId: weapon.id,
        partId,
        bone,
        frame,
        kind: "fire",
        widthDegrees: weapon.coneWidthDegrees ?? 0,
        heightDegrees: weapon.coneHeightDegrees ?? 0,
        range,
    }));

    return [...fire, ...rotationArcsOf(weapon, fire)];
}

/**
 * The second envelope, where the engine keeps one.
 *
 * A HARDPOINT turret only. On the `WEAPON` path the same two numbers bound both the shot and the
 * motion, so there is nothing to differentiate and one arc stays correct - and drawing a second
 * identical outline over the first is not a comparison. That is also why this drops out when the
 * elevation is unbounded: same shape, no second envelope.
 */
function rotationArcsOf(
    weapon: PreviewWeapon,
    fire: readonly WeaponArc[],
): WeaponArc[] {
    const turret = weapon.turret;

    if (
        weapon.source !== PREVIEW_WEAPON_SOURCE.hardpoint ||
        turret === null ||
        turret === undefined
    ) {
        return [];
    }

    const { rotation } = turretEnvelopes({
        yaw: axisRange("yaw", turret.rotateExtentDegrees),
        pitch: axisRange("pitch", turret.elevateExtentDegrees),
    });

    if (rotation.pitchDegrees >= FULL_TURN_DEGREES) {
        return [];
    }

    return fire.map((arc) => ({
        ...arc,
        kind: "rotation" as const,
        widthDegrees: rotation.yawDegrees,
        heightDegrees: rotation.pitchDegrees,
    }));
}

/** A full angle covers everything at 360, which is the same as having no bound. */
const FULL_TURN_DEGREES = 360;

function cadenceText(weapon: PreviewWeapon): string | null {
    const parts: string[] = [];
    const shots = weapon.pulseCount ?? null;
    const delay = weapon.pulseDelaySeconds ?? null;
    const recharge = weapon.rechargeSeconds ?? null;

    if (shots !== null) {
        parts.push(
            shots === 1 ? l10n.t("1 shot") : l10n.t("{0} shots", num(shots)),
        );
    }

    // The gap between shots of one volley. With a single shot there is no gap, so a delay the data
    // happens to carry is not something to read out.
    if (delay !== null && (shots === null || shots > 1)) {
        parts.push(l10n.t("{0}s apart", num(delay)));
    }

    if (recharge !== null) {
        parts.push(l10n.t("{0}s recharge", num(recharge)));
    }

    return parts.length === 0 ? null : parts.join(", ");
}

function damageText(weapon: PreviewWeapon): string | null {
    const damage = weapon.damage ?? null;
    const type = weapon.damageType ?? null;

    if (damage === null) {
        return type;
    }

    return type === null
        ? l10n.t("{0} damage", num(damage))
        : l10n.t("{0} damage, {1}", num(damage), type);
}

function reachText(weapon: PreviewWeapon): string | null {
    const range = weapon.range ?? null;
    if (range === null) {
        return null;
    }

    // A minimum of zero is the default rather than a band - saying "0-2000" would invent a near
    // limit the weapon does not have.
    const min = weapon.minRange ?? 0;

    return min > 0
        ? l10n.t("{0}-{1} units", num(min), num(range))
        : l10n.t("{0} units", num(range));
}

function coneText(weapon: PreviewWeapon): string | null {
    const width = weapon.coneWidthDegrees ?? null;
    const height = weapon.coneHeightDegrees ?? null;

    if (width === null && height === null) {
        return null;
    }

    return l10n.t("{0} x {1} deg", num(width ?? 0), num(height ?? 0));
}

/**
 * What the shot's spread actually is, which for one kind of weapon is nothing.
 *
 * the projectile-facing calculation returns the OBJECT's own heading the moment
 * `Fires_Forward` is set, and that return sits above both `Intercept` (which leads a moving target)
 * and the fire-inaccuracy scatter (which is this figure). So the engine reads
 * neither, and printing the authored number would claim a behaviour that never runs. Saying "none"
 * and saying WHY is the disable-don't-hide rule applied to a fact instead of to a control.
 *
 * The tag is unit-only: `Fires_Forward` lives on `GameObjectType` and a hardpoint never carries
 * one, which the server already settles - a hardpoint weapon arrives with it false.
 */
function inaccuracyText(weapon: PreviewWeapon): string | null {
    if (weapon.firesForward) {
        return l10n.t("None - Fires_Forward skips spread and target leading");
    }

    // Defended rather than trusted, though the type says it is always there: a scene from an older
    // server predates the field, and reading `.length` off the gap threw before anything rendered.
    // Found by a probe running against a stored fixture, which is exactly the shape a stale cache
    // or a version-skewed server would have.
    const rows = weapon.inaccuracy ?? [];

    if (rows.length === 0) {
        return null;
    }

    return rows.map((row) => `${row.category} ${num(row.distance)}`).join(", ");
}

/** A number as a person writes it: the XML's `2.0000` is `2`, and `0.10` is `0.1`. */
function num(value: number): string {
    return Number.parseFloat(value.toFixed(4)).toString();
}

/**
 * Every weapon that has a cone to draw.
 *
 * The subject opens with all of them OFF and the stage pill switches the lot on or off together -
 * the user's call, and the reason is measured: the Nebulon B's four hardpoints each declare 175 by 160
 * degrees, very nearly omnidirectional, so drawing them together fills the viewport however correct
 * the geometry is. Starting dark means the reader turns on exactly what they want to look at.
 *
 * Only the DRAWABLE ones. A weapon with no reach has no cone, so there is nothing to switch either
 * way, and listing it would make the pill's "n of m weapons" count lie.
 */
export function allWeaponIds(rows: readonly WeaponRow[]): ReadonlySet<string> {
    return new Set(
        rows.filter((row) => row.arcs.length > 0).map((row) => row.id),
    );
}

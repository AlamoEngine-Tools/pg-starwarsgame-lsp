// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Localisation;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Preview.Abilities;
using PG.StarWarsGame.LSP.Xml.Abilities;
using PG.StarWarsGame.LSP.Xml.Validation;
using PG.StarWarsGame.LSP.Core.Assets;

namespace PG.StarWarsGame.LSP.Preview.Sections;

/// <summary>
///     The abilities a unit declares in <c>Unit_Abilities_Data</c>: each row with its timing, its
///     stat modifiers, the particle effects bound to it by proxy prefix, the deploy clips, and the
///     localised text and icon the text convention resolves (#314).
/// </summary>
public sealed class AbilitySectionBuilder(IMessageCatalog messages)
{
    private const string BlastType = "BLAST";
    private const string SelfDestructType = "SELF_DESTRUCT";

    /// <summary>
    ///     The abilities the subject declares, with whatever each one drives on the model.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         Every ability, not only the ones that DO something visible. 68 types exist over the
    ///         two trees and most drive nothing - SPREAD_OUT and HUNT are orders - so filtering to
    ///         the ones with a bone or a particle would hide most of what a unit can do.
    ///     </para>
    ///     <para>
    ///         A proxy whose prefix names an ability the object does not declare is reported as an
    ///         UNBOUND effect at <c>info</c>, never as a warning: it is normal authoring.
    ///         <c>Ev_mdu_fieldgen</c> carries <c>prs_at-aa_fx</c> and declares no ability at all.
    ///     </para>
    /// </remarks>
    public List<PreviewAbility> Abilities(
        EffectiveObject effective,
        IReadOnlyList<PreviewParticle> particles,
        IReadOnlyList<string> animations,
        List<PreviewProblem> problems,
        IIconLookup? icons = null,
        ILocalisationIndex? localisation = null,
        AbilitySpawnSource? spawn = null)
    {
        var declared = UnitAbilityReader.Read(effective.FragmentOf(EncyclopediaTags.UnitAbilitiesData));

        // Deliberately NOT gated on `declared.Count > 0`. An object with proxies and no abilities at
        // all is exactly where an unbound effect is most likely to be a real mistake - and returning
        // early there is a hole a live server found.
        var bound = AbilityProxyPrefix.Bind(
            particles.Select(particle => particle.Bone), declared.Select(a => a.Type));

        foreach (var (ability, names) in bound.Unbound)
            problems.Add(PreviewProblem.Of(DiagnosticIds.PreviewUnboundAbilityEffect,
                messages.Format("PreviewScene_UnboundAbilityEffect", string.Join(", ", names), ability)));

        var abilities = new List<PreviewAbility>();

        // ReSharper disable once LoopCanBeConvertedToQuery - the row is built in two steps and the
        // second reports problems as it goes; a query would hide that.
        foreach (var ability in declared)
        {
            var row = new PreviewAbility(
                ability.Type,
                ability.Tag("GUI_Activated_Ability_Name"),
                ability.Tag("Owner_Attachment_Bone"),
                ability.Tag("Particle_Effect"),
                EngineNumber.ReadFloat(ability.Tag("Recharge_Seconds")),
                EngineNumber.ReadFloat(ability.Tag("Expiration_Seconds")),
                bound.For(ability.Type),
                AbilityClips.DeployOf(ability.Type, animations),
                AbilityClips.UndeployOf(ability.Type, animations),
                Modifiers(ability),
                ChargeUpSeconds: ability.Type.Equals(BlastType, StringComparison.OrdinalIgnoreCase)
                    ? BlastCharge(effective)
                    : null)
            {
                SequenceClips = AbilityClips.SequenceOf(ability.Type, animations, TroopDrops(ability, spawn)),
                CountdownClip = AbilityClips.CountdownOf(ability.Type,
                    EngineNumber.ReadFloat(ability.Tag("Expiration_Seconds")), animations),
                BlastEffect = SelfDestructBlast(ability, spawn)
            };

            // The Alternate_* trio is read here and not carried on the DTO: they are localisation
            // KEYS and an icon NAME, none of which the client can do anything with. What it wants is
            // the resolved text and the pixels.
            abilities.Add(PreviewAbilityText.Fill(
                row,
                ability.Tag("Alternate_Name_Text"),
                ability.Tag("Alternate_Icon_Name"),
                icons,
                localisation,
                problems,
                ability.Tag("Alternate_Description_Text"),
                messages));
        }

        return abilities;
    }

    /// <summary>
    ///     How often the ability's troop deployment drops: the units of its <c>Spawned_Object_Type</c>
    ///     over the bones of its <c>Owner_Attachment_Bone</c> list the model has. See
    ///     <see cref="AbilityClips.TroopDrops" />.
    /// </summary>
    private static int TroopDrops(UnitAbility ability, AbilitySpawnSource? spawn)
    {
        if (spawn is null)
            return 1;

        var spawned = ability.Tag("Spawned_Object_Type")?.Trim();
        var units = string.IsNullOrEmpty(spawned) ? 0 : spawn.UnitsOf(spawned);
        var bones = (ability.Tag("Owner_Attachment_Bone") ?? string.Empty)
            .Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
            .Count(spawn.HasBone);

        return AbilityClips.TroopDrops(units, bones);
    }

    /// <summary>
    ///     The particle a self-destruct's blast goes off with: what its <c>Spawned_Object_Type</c> ends
    ///     with where it is created. Null for every other ability.
    /// </summary>
    /// <remarks>
    ///     Measured in the game: when a self-destruct's countdown is over, the ability's spawned object
    ///     is created where the unit is, and the unit is killed after it. A self-destruct without a time
    ///     to count does nothing. See <see cref="ProjectileSectionBuilder.BlastParticle" />.
    /// </remarks>
    private static string? SelfDestructBlast(UnitAbility ability, AbilitySpawnSource? spawn)
    {
        if (spawn is null
            || !ability.Type.Trim().Equals(SelfDestructType, StringComparison.OrdinalIgnoreCase)
            || EngineNumber.ReadFloat(ability.Tag("Expiration_Seconds")) is not > 0)
            return null;

        return ability.Tag("Spawned_Object_Type")?.Trim() is { Length: > 0 } spawned
            ? spawn.BlastOf(spawned)
            : null;
    }

    /// <summary>
    ///     The stats an ability multiplies while it is active.
    /// </summary>
    /// <remarks>
    ///     The whole of what a STAT-ONLY ability does, and there are many: DEFEND declares no proxy,
    ///     no bone, no particle and no clip, so without these its row is a switch with nothing
    ///     behind it. The shipped values carry an `f` suffix - `0.8f` - which the parse has to cope
    ///     with; a row that is not a number at all names no modifier and is dropped.
    /// </remarks>
    private static List<PreviewAbilityModifier> Modifiers(UnitAbility ability)
    {
        var modifiers = new List<PreviewAbilityModifier>();

        foreach (var row in ability.Tags("Mod_Multiplier"))
        {
            var parts = row.Split(',', StringSplitOptions.TrimEntries);
            if (parts.Length < 2 || parts[0].Length == 0)
                continue;

            if (EngineNumber.ReadFloat(parts[1]) is { } factor)
                modifiers.Add(new PreviewAbilityModifier(parts[0], factor));
        }

        return modifiers;
    }

    /// <summary>
    ///     How long the type's blast builds up, off the first <c>Blast_Ability</c> block of its
    ///     <c>Abilities</c> list, or null where the list has none.
    /// </summary>
    /// <remarks>
    ///     Measured in the game: a time not above 0 is taken as 1. That an unwritten one is 0, and so 1
    ///     as well, is inferred.
    /// </remarks>
    private static float? BlastCharge(EffectiveObject effective)
    {
        var fragment = effective.FragmentOf("Abilities");
        if (string.IsNullOrWhiteSpace(fragment)
            || UnitAbilityReader.ReadBlocks(fragment, "Blast_Ability").FirstOrDefault() is not { } block)
            return null;

        return EngineNumber.ReadFloat(block.Tag("Charge_Up_Seconds")) is > 0 and var seconds ? seconds : 1f;
    }

    /// <summary>
    ///     The look of one cloak, off the first <paramref name="element" /> block in the type's
    ///     <c>Abilities</c> list, or null where the list has none. Read through
    ///     <see cref="UnitCloaks" />, the reading the cloak diagnostics share.
    /// </summary>
    public static PreviewCloak? Cloak(EffectiveObject effective, string element)
    {
        return UnitCloaks.Of(effective, element) is { } cloak
            ? new PreviewCloak(PreviewTagReader.Colour(cloak.Colour), cloak.TransitionSeconds)
            : null;
    }
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Schema.Providers;

namespace PG.StarWarsGame.LSP.Schema.Tests;

/// <summary>
///     The names compiled into the engine that a tag reads - behaviour modules, ability types,
///     ability classes and combat modifiers - are schema-fixed enums like every other engine-fixed
///     list (#503, #568). Until
///     schema 3.0.0 they were a construct of their own, a hardcoded set, with a file format identical
///     to an enum's and a reference kind, completion path and validation path of its own.
/// </summary>
public sealed class EawSchemaEngineEnumsTest
{
    private static readonly Lazy<LocalFileSchemaProvider> Provider = new(() =>
        new LocalFileSchemaProvider(EawSchemaRepo.Root, new FileSystem(),
            NullLogger<LocalFileSchemaProvider>.Instance));

    public static TheoryData<string, int> EngineEnums => new()
    {
        { "BehaviorModule", 109 },
        { "AbilityType", 77 },
        { "AbilityClass", 84 },
        // The 11 names the projectile parser looks a combat modifier up in (#568).
        { "CombatModType", 11 }
    };

    public static TheoryData<string, string, string> EnumTags => new()
    {
        { "GameObjectType", "Behavior", "BehaviorModule" },
        { "GameObjectType", "GalacticBehavior", "BehaviorModule" },
        { "GameObjectType", "LandBehavior", "BehaviorModule" },
        { "GameObjectType", "SpaceBehavior", "BehaviorModule" },
        { "GameObjectType", "DeployedBehavior", "BehaviorModule" },
        { "GameObjectType", "Primary_Locomotor_Name", "BehaviorModule" },
        { "GameObjectType", "Secondary_Locomotor_Name", "BehaviorModule" },
        { "SpecialAbilityData", "Type", "AbilityType" },
        { "UnitAbility", "Type", "AbilityType" },
        { "GameObjectType", "Projectile_Combat_Mod", "CombatModType" }
    };

    /// <summary>
    ///     <c>COMBAT_MOD_NONE</c> is the modifier a projectile has when it names none, not a name the
    ///     parser accepts: written out, it leaves the projectile without a modifier like a misspelling.
    /// </summary>
    [Fact]
    public void TheCombatModifiersHoldNoNone()
    {
        var values = Provider.Value.GetEnum("CombatModType")!.Values;

        Assert.DoesNotContain(values, v => v.Name == "COMBAT_MOD_NONE");
        Assert.Contains(values, v => v.Name == "COMBAT_MOD_SPEED");
    }

    [Theory]
    [MemberData(nameof(EngineEnums))]
    public void TheSetIsASchemaFixedEnumWithAllItsValues(string name, int count)
    {
        var definition = Provider.Value.GetEnum(name);

        Assert.NotNull(definition);
        Assert.Equal(EnumKind.SchemaFixed, definition.Kind);
        Assert.Equal(count, definition.Values.Count);
    }

    [Theory]
    [MemberData(nameof(EnumTags))]
    public void TheTagReferencesTheEnum(string typeName, string tagName, string enumName)
    {
        var tag = Provider.Value.GetTagsForType(typeName)
            .Single(t => string.Equals(t.Tag, tagName, StringComparison.OrdinalIgnoreCase));

        Assert.Equal(ReferenceKind.Enum, tag.ReferenceKind);
        Assert.Equal(enumName, tag.Enum?.Name);
    }

    [Theory]
    [InlineData("Primary_Locomotor_Name")]
    [InlineData("Secondary_Locomotor_Name")]
    public void TheLocomotorTagsKeepTheirValueGroup(string tagName)
    {
        var tag = Provider.Value.GetTagsForType("GameObjectType")
            .Single(t => string.Equals(t.Tag, tagName, StringComparison.OrdinalIgnoreCase));

        Assert.Equal(["Locomotor"], tag.ValueGroups);
    }

    [Fact]
    public void TheBehaviorModuleValuesKeepTheirGroups()
    {
        var values = Provider.Value.GetEnum("BehaviorModule")!.Values;

        Assert.Contains("Locomotor", values.Single(v => v.Name == "WALK_LOCOMOTOR").Groups);
        Assert.Contains("Locomotor", values.Single(v => v.Name == "JETPACK_LOCOMOTOR").Groups);
        Assert.DoesNotContain("Locomotor", values.Single(v => v.Name == "ABILITY_COUNTDOWN").Groups);
    }

    /// <summary>Git keeps no empty directory, so an emptied <c>hardcoded/</c> may linger in a checkout.</summary>
    [Fact]
    public void TheSchemaHasNoHardcodedSetFiles()
    {
        Assert.Empty(EawSchemaRepo.YamlFiles("hardcoded"));
    }
}
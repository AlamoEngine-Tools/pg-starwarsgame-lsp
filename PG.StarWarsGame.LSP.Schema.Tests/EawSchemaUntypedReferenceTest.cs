// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Schema.Providers;

namespace PG.StarWarsGame.LSP.Schema.Tests;

/// <summary>
///     An object reference that names no type is checked against every object there is, and one that finds
///     none is an error. That is wrong wherever the type is one the server does not read yet: the name may
///     well exist, and only the type lets the check say so. <c>Basic_AI</c> reported
///     <c>BasicEmpire</c> as missing that way, and <c>Damaged_Smoke_Asset_Name</c> a model file.
/// </summary>
public sealed class EawSchemaUntypedReferenceTest
{
    // Every object reference without a type, by the type that declares it. A tag joins this list only
    // with its names found among the objects the server reads, whatever their type.
    private static readonly string[] Untyped =
    [
        "AIGoalType/Global_Exclusions", "AIGoalType/Is_Like", // read by no check: the AI tree is not indexed
        "BlackMarketItem/Ability_Names", // abilities, searched across their owners
        "Campaign/Trade_Routes",
        "DrainLifeAbility/Drain_Effect_Name",
        "ForceLightningAbility/Lightning_Effect_Name",
        "GameConstants/Activated_Black_Market_Ability_Names",
        "GameConstants/Activated_Corrupt_Planet_Ability_Names",
        "GameConstants/Activated_Destroy_Planet_Ability_Names",
        "GameConstants/Activated_Hack_Super_Weapon_Ability_Names",
        "GameConstants/Activated_Neutralize_Hero_Ability_Names",
        "GameConstants/Activated_Remove_Corruption_Ability_Names",
        "GameConstants/Activated_Sabotage_Ability_Names",
        "GameConstants/Activated_Siphon_Credits_Ability_Names",
        "GameConstants/Activated_Slice_Ability_Names",
        "GameConstants/Activated_System_Spy_Ability_Names",
        "GameConstants/Hack_Super_Weapon_Particle_Effect",
        "GameConstants/Sabotage_Particle_Effect",
        "GameObjectType/Capture_Point_Reward_Type",
        "GraphicDetailHardwareProfile/GraphicDetailSettingName",
        "HackAbility/Lightning_Effect_Name",
        "HardPoint/Special_Ability_Name",
        "LaserDefenseAbility/Lightning_Effect_Name",
        "LeechShieldsAbility/Beam_Effect_Name",
        "RadioactiveContaminateAbility/Emitter_Name",
        "RepairAbility/Lightning_Effect_Name",
        "TradeRoute/Visible_Line_Name"
    ];

    [Fact]
    public void Shipped_EveryObjectReferenceWithoutAType_IsAKnownOne()
    {
        using var provider = Shipped();

        var untyped = provider.AllObjectTypes
            .SelectMany(type => provider.GetTagsForType(type.TypeName)
                .Where(tag => tag is
                {
                    ReferenceKind: ReferenceKind.XmlObject, ReferenceTypeName: null,
                    SemanticType: not (TagSemanticType.VariantParent or TagSemanticType.ReferenceGroup)
                })
                .Select(tag => $"{type.TypeName}/{tag.Tag}"))
            .Distinct(StringComparer.Ordinal)
            .Order(StringComparer.Ordinal);

        Assert.Equal(Untyped.Order(StringComparer.Ordinal), untyped);
    }

    [Fact]
    public void Shipped_BasicAi_NamesAnAiPlayer()
    {
        using var provider = Shipped();

        var tag = Tag(provider, "Faction", "Basic_AI");

        Assert.Equal(ReferenceKind.XmlObject, tag.ReferenceKind);
        Assert.Equal("AIPlayerType", tag.ObjectType?.TypeName);
    }

    [Fact]
    public void Shipped_DamagedSmokeAssetName_NamesAModelFile()
    {
        using var provider = Shipped();

        Assert.Equal(ReferenceKind.ModelFile,
            Tag(provider, "GameObjectType", "Damaged_Smoke_Asset_Name").ReferenceKind);
    }

    private static XmlTagDefinition Tag(LocalFileSchemaProvider provider, string type, string tag)
    {
        return provider.GetTagsForType(type).Single(t => t.Tag.Equals(tag, StringComparison.OrdinalIgnoreCase));
    }

    private static LocalFileSchemaProvider Shipped()
    {
        return new LocalFileSchemaProvider(EawSchemaRepo.Root, new FileSystem(),
            NullLogger<LocalFileSchemaProvider>.Instance);
    }
}

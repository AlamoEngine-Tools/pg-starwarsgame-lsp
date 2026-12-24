// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Xml.Completion.Providers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Completion.Providers;

/// <summary>
///     Completion for a tag that names schema-fixed enum members by name (#503): the enum's values,
///     narrowed to the tag's value groups and ranked by them. It replaced the hardcoded-set provider
///     when the sets became enums, and covers every such tag rather than the three sets alone.
/// </summary>
public sealed class EnumTokenCompletionProviderTest
{
    private static readonly EnumTokenCompletionProvider Provider = new();

    private static EnumDefinition Enum(params (string name, string[] groups)[] entries)
    {
        return new EnumDefinition
        {
            Name = "TestEnum",
            Kind = EnumKind.SchemaFixed,
            Values = entries.Select(e => new EnumValueDefinition { Name = e.name, Groups = e.groups }).ToList()
        };
    }

    private static XmlTagDefinition EnumTag(EnumDefinition? enumDef, params string[] valueGroups)
    {
        return new XmlTagDefinition
        {
            Tag = "T",
            ValueType = XmlValueType.NameReference,
            ReferenceKind = ReferenceKind.Enum,
            Enum = enumDef,
            ValueGroups = valueGroups
        };
    }

    // ── CanHandle ────────────────────────────────────────────────────────────

    [Fact]
    public void CanHandle_SchemaFixedEnum_OnANameOrAList_True()
    {
        var enumDef = Enum(("A", []));

        Assert.True(Provider.CanHandle(EnumTag(enumDef)));
        Assert.True(Provider.CanHandle(EnumTag(enumDef) with { ValueType = XmlValueType.TypeReferenceList }));
        Assert.True(Provider.CanHandle(EnumTag(enumDef) with { ValueType = XmlValueType.NameReferenceList }));
    }

    /// <summary><c>Projectile_Combat_Mod</c> names one member of <c>CombatModType</c> (#568).</summary>
    [Fact]
    public void CanHandle_CombatModType_True()
    {
        Assert.True(Provider.CanHandle(EnumTag(Enum(("COMBAT_MOD_SPEED", []))) with
        {
            ValueType = XmlValueType.CombatModType
        }));
    }

    [Fact]
    public void CanHandle_NoEnum_False()
    {
        Assert.False(Provider.CanHandle(EnumTag(null)));
    }

    [Fact]
    public void CanHandle_DynamicEnum_OrAValueTypeWithItsOwnProposals_False()
    {
        var dynamicEnum = new EnumDefinition { Name = "D", Kind = EnumKind.DynamicXml, Values = [] };

        Assert.False(Provider.CanHandle(EnumTag(dynamicEnum)));
        Assert.False(Provider.CanHandle(EnumTag(Enum(("A", []))) with { ValueType = XmlValueType.DynamicEnumValue }));
    }

    [Fact]
    public void CanHandle_XmlObject_False()
    {
        var tag = new XmlTagDefinition
            { Tag = "T", ValueType = XmlValueType.NameReference, ReferenceKind = ReferenceKind.XmlObject };
        Assert.False(Provider.CanHandle(tag));
    }

    // ── GetProposals - no ValueGroup ──────────────────────────────────────────

    [Fact]
    public void GetProposals_NoValueGroup_ReturnsAllValues()
    {
        var result = Provider.GetProposals(EnumTag(Enum(("A", []), ("B", []), ("C", []))), "", GameIndex.Empty);

        Assert.Equal(["A", "B", "C"], result.Select(p => p.Label));
    }

    // ── GetProposals - ValueGroup filtering ───────────────────────────────────

    [Fact]
    public void GetProposals_ValueGroup_FiltersToGroup()
    {
        var tag = EnumTag(Enum(("SpaceFighter", ["space"]), ("InfantryUnit", ["land"])), "space");

        Assert.Equal(["SpaceFighter"], Provider.GetProposals(tag, "", GameIndex.Empty).Select(p => p.Label));
    }

    [Fact]
    public void GetProposals_ValueGroup_NoGroupsOnValue_AlwaysIncluded()
    {
        var tag = EnumTag(Enum(("GenericTransport", []), ("InfantryUnit", ["land"])), "space");

        Assert.Equal(["GenericTransport"], Provider.GetProposals(tag, "", GameIndex.Empty).Select(p => p.Label));
    }

    [Fact]
    public void GetProposals_ValueGroup_MatchIsCaseInsensitive()
    {
        var tag = EnumTag(Enum(("SpaceFighter", ["Space"])), "space");

        Assert.Single(Provider.GetProposals(tag, "", GameIndex.Empty));
    }

    // ── GetProposals - multiple ValueGroups ──────────────────────────────────

    [Fact]
    public void GetProposals_MultipleValueGroups_MatchesValuesInAnyGroup()
    {
        var tag = EnumTag(Enum(("LandUnit", ["land"]), ("SpaceUnit", ["space"]), ("AirUnit", ["air"])),
            "land", "space");

        Assert.Equal(["LandUnit", "SpaceUnit"],
            Provider.GetProposals(tag, "", GameIndex.Empty).Select(p => p.Label).Order());
    }

    [Fact]
    public void GetProposals_MultipleValueGroups_FirstGroupMatchesRankFirst_TheUngroupedLast()
    {
        var tag = EnumTag(Enum(("SpaceUnit", ["space"]), ("Universal", []), ("LandUnit", ["land"])),
            "land", "space");

        Assert.Equal(["LandUnit", "SpaceUnit", "Universal"],
            Provider.GetProposals(tag, "", GameIndex.Empty).Select(p => p.Label));
    }

    // ── GetProposals - partialValue filtering ─────────────────────────────────

    [Fact]
    public void GetProposals_FiltersByPartialValue_IgnoringCase()
    {
        var tag = EnumTag(Enum(("GenericTransport", []), ("B", [])));

        Assert.Equal(["GenericTransport"],
            Provider.GetProposals(tag, "generic", GameIndex.Empty).Select(p => p.Label));
    }

    [Fact]
    public void GetProposals_CarryTheValuesDescription()
    {
        var enumDef = new EnumDefinition
        {
            Name = "E", Kind = EnumKind.SchemaFixed,
            Values =
            [
                new EnumValueDefinition
                    { Name = "A", Description = new Dictionary<string, string> { ["en"] = "Does A" } }
            ]
        };

        Assert.Equal("Does A", Assert.Single(Provider.GetProposals(EnumTag(enumDef), "", GameIndex.Empty)).Detail);
    }
}
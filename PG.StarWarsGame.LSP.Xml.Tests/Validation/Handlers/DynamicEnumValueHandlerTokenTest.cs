// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Xml.Validation;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;

/// <summary>
///     A tag whose value names members of a schema-fixed enum by name - one name, or a list of them -
///     is checked token by token against the enum, by the handler that checks enum values (#503). Until
///     schema 3.0.0 only the hardcoded sets were, under ids of their own; the sets are enums now, and
///     the check reports the enum ids.
/// </summary>
public sealed class DynamicEnumValueHandlerTokenTest
{
    private static readonly IXmlDiagnosticsHandler Handler = new DynamicEnumValueHandler();

    private static EnumValueDefinition Value(string name, params string[] groups)
    {
        return new EnumValueDefinition { Name = name, Groups = groups };
    }

    private static EnumValueDefinition DeprecatedValue(string name)
    {
        return new EnumValueDefinition
        {
            Name = name,
            Notes = [new SchemaNote(SchemaNoteKind.Deprecated, new Dictionary<string, string>())]
        };
    }

    private static EnumDefinition BehaviorModule(params EnumValueDefinition[] values)
    {
        return new EnumDefinition { Name = "BehaviorModule", Kind = EnumKind.SchemaFixed, Values = values };
    }

    private static XmlTagDefinition Tag(string name, XmlValueType type, EnumDefinition enumDef,
        params string[] valueGroups)
    {
        return new XmlTagDefinition
        {
            Tag = name, ValueType = type, ReferenceKind = ReferenceKind.Enum, Enum = enumDef,
            ValueGroups = valueGroups
        };
    }

    private static List<XmlDiagnosticResult> Handle(XmlTagDefinition tag, string raw, int line = 4, int column = 10)
    {
        return Handler.Handle(new XmlTagValueFact("file:///units.xml", line, column, raw.Length, tag, raw),
            XmlHandlerTestFixtures.EmptyCtx).ToList();
    }

    [Fact]
    public void AListOfKnownTokens_IsSilent_WhateverTheirCase()
    {
        var tag = Tag("Behavior", XmlValueType.TypeReferenceList,
            BehaviorModule(Value("SELECTABLE"), Value("HIDE_WHEN_FOGGED")));

        Assert.Empty(Handle(tag, "Selectable, HIDE_WHEN_FOGGED"));
    }

    [Fact]
    public void AnUnknownToken_IsAnErrorUnderTheEnumValueId_OnTheTokenItself()
    {
        var tag = Tag("Behavior", XmlValueType.TypeReferenceList, BehaviorModule(Value("SELECTABLE")));

        var result = Assert.Single(Handle(tag, "SELECTABLE, TYPO_MODULE", 4, 10));

        Assert.Equal(XmlDiagnosticSeverity.Error, result.Severity);
        Assert.Equal(DiagnosticIds.DynamicEnumValue, result.Id);
        Assert.Contains("TYPO_MODULE", result.Message);
        Assert.Contains("BehaviorModule", result.Message);
        Assert.Equal((4, 22, 11), (result.OverrideLine, result.OverrideColumn, result.OverrideLength));
    }

    /// <summary>The behaviour tags take commas and white space alike between their tokens, line breaks included.</summary>
    [Fact]
    public void TheListSeparatorsAreCommasAndWhiteSpace_AndATokenOnALaterLineIsPlacedThere()
    {
        var tag = Tag("Behavior", XmlValueType.TypeReferenceList, BehaviorModule(Value("SELECTABLE")));

        var result = Assert.Single(Handle(tag, "SELECTABLE SELECTABLE,\n\t TYPO", 4, 10));

        Assert.Equal((5, 2, 4), (result.OverrideLine, result.OverrideColumn, result.OverrideLength));
    }

    [Fact]
    public void EveryUnknownTokenIsReported()
    {
        var tag = Tag("Behavior", XmlValueType.TypeReferenceList, BehaviorModule(Value("SELECTABLE")));

        Assert.Equal(2, Handle(tag, "ONE, SELECTABLE, TWO").Count);
    }

    [Fact]
    public void ADeprecatedToken_IsAWarningUnderTheEnumValueDeprecatedId()
    {
        var tag = Tag("Behavior", XmlValueType.TypeReferenceList,
            BehaviorModule(Value("SELECTABLE"), DeprecatedValue("OLD_MODULE")));

        var result = Assert.Single(Handle(tag, "SELECTABLE, OLD_MODULE"));

        Assert.Equal(XmlDiagnosticSeverity.Warning, result.Severity);
        Assert.Equal(DiagnosticIds.EnumValueDeprecated, result.Id);
        Assert.Contains("OLD_MODULE", result.Message);
    }

    [Fact]
    public void AValueGroupAcceptsItsMembersAndTheUngrouped_AndRejectsTheRest()
    {
        var tag = Tag("Primary_Locomotor_Name", XmlValueType.NameReference,
            BehaviorModule(Value("WALK_LOCOMOTOR", "Locomotor"), Value("SELECTABLE", "Other"), Value("ANY")),
            "Locomotor");

        Assert.Empty(Handle(tag, "Walk_Locomotor"));
        Assert.Empty(Handle(tag, "ANY"));
        var result = Assert.Single(Handle(tag, "SELECTABLE"));
        Assert.Equal(DiagnosticIds.DynamicEnumValue, result.Id);
    }

    /// <summary>A single name is the whole trimmed value, not a list.</summary>
    [Fact]
    public void ANameReferenceIsOneToken()
    {
        var tag = Tag("Type", XmlValueType.NameReference, BehaviorModule(Value("SELECTABLE")));

        var result = Assert.Single(Handle(tag, "  SELECTABLE HUNT ", 2, 0));

        Assert.Contains("SELECTABLE HUNT", result.Message);
        Assert.Equal((2, 2, 15), (result.OverrideLine, result.OverrideColumn, result.OverrideLength));
    }

    [Fact]
    public void AnEmptyNameIsLeftToTheNameReferenceCheck()
    {
        var tag = Tag("Type", XmlValueType.NameReference, BehaviorModule(Value("SELECTABLE")));

        Assert.Empty(Handle(tag, "   "));
    }

    [Fact]
    public void ADynamicEnum_OrAValueTypeWithAnEnumCheckOfItsOwn_IsNotCheckedByToken()
    {
        var dynamicEnum = new EnumDefinition { Name = "ArmorType", Kind = EnumKind.DynamicXml, Values = [] };
        var fixedEnum = BehaviorModule(Value("SELECTABLE"));

        Assert.Empty(Handle(Tag("Armor_Type", XmlValueType.NameReference, dynamicEnum), "ANYTHING"));
        Assert.Empty(Handle(Tag("Victory", XmlValueType.EnumValueList, fixedEnum), "ANYTHING"));
    }

    [Fact]
    public void TheFloorIsTheEnumValueId()
    {
        Assert.Equal(DiagnosticIds.DynamicEnumValue, Handler.DefaultId);
    }
}
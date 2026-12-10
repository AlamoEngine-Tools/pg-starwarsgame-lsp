// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Tests;

public sealed class ValueTypeHintTest
{
    private static XmlTagDefinition Tag(
        XmlValueType type,
        ReferenceKind referenceKind = ReferenceKind.None,
        string? referenceType = null,
        string? enumName = null)
    {
        return new XmlTagDefinition
        {
            Tag = "Test",
            ValueType = type,
            ReferenceKind = referenceKind,
            ObjectType = referenceType is not null
                ? new GameObjectTypeDefinition { TypeName = referenceType }
                : null,
            Enum = enumName is not null
                ? new EnumDefinition { Name = enumName, Kind = EnumKind.DynamicXml, Values = [] }
                : null
        };
    }

    // ── tuple lists ─────────────────────────────────────────────────────────

    /// <summary>
    ///     The hint was "MusicEventName, weight pairs" for every TupleList - on a list of terrain and
    ///     model pairs too. What the items are belongs to the tag's slots, not to the type.
    /// </summary>
    [Fact]
    public void TupleList_NamesTheTagsOwnSlots()
    {
        var tag = Tag(XmlValueType.TupleList) with
        {
            Slots =
            [
                new TupleSlotDefinition { Label = "Terrain" },
                new TupleSlotDefinition { Label = "Model" }
            ]
        };

        Assert.Equal("**Format:** `Terrain, Model` pairs", ValueTypeHint.Build(tag, TestCatalogues.English));
    }

    [Fact]
    public void TupleList_WithoutSlots_ClaimsNothingAboutTheItems()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.TupleList), TestCatalogues.English);

        Assert.Equal("**Format:** comma-separated pairs", hint);
    }

    [Fact]
    public void ListMap_SaysKeyThenItems_InTheSlotsWords()
    {
        // The type was "per-faction object list" while one of its tags maps animation states.
        var tag = Tag(XmlValueType.ListMap) with
        {
            Slots = [new TupleSlotDefinition { Label = "Animation" }, new TupleSlotDefinition { Label = "Unit" }]
        };

        Assert.Equal("**Format:** `Animation` keys, each followed by `Unit` items",
            ValueTypeHint.Build(tag, TestCatalogues.English));
    }

    // ── scalar types ────────────────────────────────────────────────────────

    [Fact]
    public void Float_ContainsSuffixExample()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.Float), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("1.0f", hint);
    }

    // Measured: the game reads a Double with atof, as it reads a Float, so the format is the same.
    [Fact]
    public void Double_HasTheFloatsFormat()
    {
        Assert.Equal(ValueTypeHint.Build(Tag(XmlValueType.Float), TestCatalogues.English),
            ValueTypeHint.Build(Tag(XmlValueType.Double), TestCatalogues.English));
    }

    [Fact]
    public void NormalizedFloat_HintContainsRange()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.NormalizedFloat), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("0.0", hint);
        Assert.Contains("1.0", hint);
    }

    [Fact]
    public void Boolean_ContainsTrueAndZero()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.Boolean), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("True", hint);
        Assert.Contains("0", hint);
    }

    [Fact]
    public void SfxCount_ContainsUnlimited()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.SfxCount), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("-1", hint);
        Assert.Contains("unlimited", hint, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void SfxPercentage_ContainsRange()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.SfxPercentage), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("0", hint);
        Assert.Contains("100", hint);
    }

    [Fact]
    public void UvSlotIndex_ContainsRange()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.UvSlotIndex), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("0", hint);
        Assert.Contains("3", hint);
    }

    [Fact]
    public void ShaderVersionHex_ContainsExample()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.ShaderVersionHex), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("0x0200", hint);
    }

    [Fact]
    public void VendorIdHex_ContainsExample()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.VendorIdHex), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("0x10DE", hint);
    }

    // ── vector types ─────────────────────────────────────────────────────────

    [Fact]
    public void FloatVector2_ContainsXY()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.FloatVector2), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("X, Y", hint);
    }

    [Fact]
    public void FloatVector3_ContainsXYZ()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.FloatVector3), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("X, Y, Z", hint);
    }

    [Fact]
    public void FloatVector4_ContainsXYZW()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.FloatVector4), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("X, Y, Z, W", hint);
    }

    [Fact]
    public void RGBA_ContainsByteRange()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.RGBA), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("255", hint);
    }

    // ── list types ───────────────────────────────────────────────────────────

    [Fact]
    public void IntList_MentionsSeparators()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.IntList), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("comma or space", hint, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void FloatList_MentionsSuffixAndSeparators()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.FloatList), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("1.0f", hint);
    }

    // ── reference types - NameReference ─────────────────────────────────────

    [Fact]
    public void NameReference_XmlObject_WithReferenceType_ContainsTypeName()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.NameReference,
            ReferenceKind.XmlObject, "Faction"), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("Faction", hint);
        Assert.DoesNotContain("space-separated", hint);
    }

    [Fact]
    public void NameReference_XmlObject_NoReferenceType_Generic()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.NameReference, ReferenceKind.XmlObject),
            TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("XML object", hint, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void NameReference_ModelFile_ContainsAlo()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.NameReference, ReferenceKind.ModelFile),
            TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains(".alo", hint);
    }

    [Fact]
    public void NameReference_TextureFile_ContainsTga()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.NameReference, ReferenceKind.TextureFile),
            TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains(".tga", hint);
    }

    [Fact]
    public void NameReference_AudioFile_MentionsAudio()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.NameReference, ReferenceKind.AudioFile),
            TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("audio", hint, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void NameReference_BoneName_MentionsBone()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.NameReference, ReferenceKind.BoneName), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("bone", hint, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void NameReference_LocalisationKey_ContainsTEXT()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.NameReference, ReferenceKind.LocalisationKey),
            TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("TEXT_xxx", hint);
    }

    [Fact]
    public void NameReference_Enum_WithEnumName_ContainsEnumName()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.NameReference,
            ReferenceKind.Enum, enumName: "ArmorType"), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("ArmorType", hint);
    }

    [Fact]
    public void NameReference_None_ReturnsNull()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.NameReference), TestCatalogues.English);
        Assert.Null(hint);
    }

    [Fact]
    public void NameReference_Unknown_ReturnsNull()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.NameReference, ReferenceKind.Unknown), TestCatalogues.English);
        Assert.Null(hint);
    }

    // ── reference types - NameReferenceList ──────────────────────────────────

    [Fact]
    public void NameReferenceList_XmlObject_WithReferenceType_ContainsSpaceSeparatedAndTypeName()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.NameReferenceList,
            ReferenceKind.XmlObject, "SFXEvent"), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("space-separated", hint, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("SFXEvent", hint);
    }

    [Fact]
    public void NameReferenceList_ModelFile_MentionsList()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.NameReferenceList, ReferenceKind.ModelFile),
            TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains(".alo", hint);
        Assert.Contains("space-separated", hint, StringComparison.OrdinalIgnoreCase);
    }

    // ── unambiguous reference types ───────────────────────────────────────────

    [Fact]
    public void SFXEventReference_MentionsSFXEvent()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.SFXEventReference), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("SFXEvent", hint);
    }

    [Fact]
    public void SpeechEventReference_MentionsSpeechEvent()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.SpeechEventReference), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("SpeechEvent", hint);
    }

    [Fact]
    public void MusicEventReference_MentionsMusicEvent()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.MusicEventReference), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("MusicEvent", hint);
    }

    [Fact]
    public void TypeReference_MentionsGameObjectType()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.TypeReference), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("game object type", hint, StringComparison.OrdinalIgnoreCase);
    }

    // ── enum types ────────────────────────────────────────────────────────────

    [Fact]
    public void DynamicEnumValue_WithEnumName_ContainsEnumName()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.DynamicEnumValue,
            enumName: "GameObjectCategoryType"), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("GameObjectCategoryType", hint);
    }

    [Fact]
    public void DynamicEnumValue_NoEnumName_ReturnsFallback()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.DynamicEnumValue), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("enum", hint, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void ShipClassType_MentionsShipClasses()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.ShipClassType), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("Corvette", hint);
    }

    // ── tuple / map types ────────────────────────────────────────────────────

    [Fact]
    public void UnitSpawnTable_ContainsUnlimited()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.UnitSpawnTable), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("-1", hint);
        Assert.Contains("unlimited", hint, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void HardPointSfxMap_MentionsEmptyName()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.HardPointSfxMap), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("empty", hint, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void AbilityModFlag_MentionsBooleanValues()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.AbilityModFlag), TestCatalogues.English);
        Assert.NotNull(hint);
        Assert.Contains("True", hint);
        Assert.Contains("False", hint);
    }

    // ── unknown / unnamed types ───────────────────────────────────────────────

    [Fact]
    public void FloatVector3List_ReturnsNull()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.FloatVector3List), TestCatalogues.English);
        Assert.Null(hint);
    }

    [Fact]
    public void AudioParamInt_ReturnsNull()
    {
        var hint = ValueTypeHint.Build(Tag(XmlValueType.AudioParamInt), TestCatalogues.English);
        Assert.Null(hint);
    }
}
// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Server.Encyclopedia;

namespace PG.StarWarsGame.LSP.Server.Tests.Encyclopedia;

/// <summary>
///     The popup's geometry, fonts and colours, read from the <c>encyclopedia_*</c>
///     CommandBarComponents. The base game's values are the floor; a mod that ships its own
///     Commandbarcomponents.xml overrides them.
/// </summary>
public sealed class EncyclopediaLayoutResolverTest
{
    private static GameSymbol Component(string id)
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, "CommandBarComponent",
            new FileOrigin("file:///Commandbarcomponents.xml", 0, 0), null);
    }

    private static GameIndex IndexWith(params string[] componentIds)
    {
        var defs = componentIds
            .Select(Component)
            .ToImmutableDictionary(s => s.Id, s => ImmutableArray.Create(s), StringComparer.OrdinalIgnoreCase);
        return GameIndex.Empty with { WorkspaceDefinitions = defs };
    }

    private static VariantTag Tag(string name, string value)
    {
        return new VariantTag(name, value, $"<{name}>{value}</{name}>", 0);
    }

    private static EncyclopediaLayout Resolve(GameIndex index, FakeVariantTagSource source)
    {
        return new EncyclopediaLayoutResolver(
            new EffectiveObjectResolver(index, new SchemaProviderBuilder().Build(), source)).Resolve();
    }

    // ── the base-game floor ──────────────────────────────────────────────────

    [Fact]
    public void Resolve_NothingIndexed_UsesBaseGameDefaults()
    {
        // No workspace and no baseline: the preview still has to draw something, and the shipped
        // values are the honest answer.
        var layout = Resolve(GameIndex.Empty, new FakeVariantTagSource());

        Assert.Equal(262d, layout.Width);
        Assert.Equal(14d, layout.RowHeight);
        Assert.Equal("Arial", layout.Body.FontName);
        Assert.Equal(7d, layout.Body.FontPointSize);
        Assert.Equal("Arial Bold", layout.Header.FontName);
        Assert.Equal(new EncyclopediaRgba(192, 192, 192, 200), layout.Body.TextColor);
        Assert.Equal(new EncyclopediaRgba(255, 255, 255, 255), layout.Header.TextColor);
    }

    // ── the wrap budget ──────────────────────────────────────────────────────

    /// <summary>
    ///     A text component's <c>Size</c> X is the CHARACTER budget its lines wrap at - not a width
    ///     in any spatial unit, and nothing to do with the card's own width.
    /// </summary>
    [Fact]
    public void Resolve_NothingIndexed_UsesBaseGameWrapBudgets()
    {
        var layout = Resolve(GameIndex.Empty, new FakeVariantTagSource());

        // The shipped file says 41 and carries a stale "42 14" comment beside it. 41 is the value
        // that reproduces the shipped wrap of Luke Skywalker's biography; the comment does not.
        Assert.Equal(41, layout.Body.WrapChars);
        Assert.Equal(23, layout.Header.WrapChars);
        Assert.Equal(42, layout.RightText.WrapChars);
        Assert.Equal(42, layout.CenterText.WrapChars);
        Assert.Equal(42, layout.CostText.WrapChars);
    }

    /// <summary>
    ///     Widening the card and widening the text budget are two separate edits, and EaWX makes
    ///     both. Reading the budget off the backdrop would break every divider a mod tuned.
    /// </summary>
    [Fact]
    public void Resolve_ModWidensBodyText_TakesBudgetFromTheTextComponentNotTheCard()
    {
        var index = IndexWith("encyclopedia_back", "encyclopedia_text");
        var source = new FakeVariantTagSource()
            .With("encyclopedia_back", Tag("Size", "340 14"))
            .With("encyclopedia_text", Tag("Size", "56 14"));

        var layout = Resolve(index, source);

        Assert.Equal(340d, layout.Width);
        Assert.Equal(56, layout.Body.WrapChars);
    }

    /// <summary>
    ///     A budget is a count of characters, so a fractional value is truncated rather than
    ///     rounded - the engine reads it as an integer.
    /// </summary>
    [Fact]
    public void Resolve_FractionalBudget_Truncates()
    {
        var source = new FakeVariantTagSource().With("encyclopedia_text", Tag("Size", "56.9 14"));

        Assert.Equal(56, Resolve(IndexWith("encyclopedia_text"), source).Body.WrapChars);
    }

    /// <summary>
    ///     Junk must not collapse the budget to zero, which would put one character on every line.
    /// </summary>
    [Fact]
    public void Resolve_UnparsableBudget_KeepsBaseGameValue()
    {
        var source = new FakeVariantTagSource().With("encyclopedia_text", Tag("Size", "wide"));

        Assert.Equal(41, Resolve(IndexWith("encyclopedia_text"), source).Body.WrapChars);
    }

    // ── mod overrides ────────────────────────────────────────────────────────

    [Fact]
    public void Resolve_ModWidensBackComponent_AdoptsModWidth()
    {
        var index = IndexWith("encyclopedia_back");
        var source = new FakeVariantTagSource()
            .With("encyclopedia_back", Tag("Size", "400 20"));

        var layout = Resolve(index, source);

        Assert.Equal(400d, layout.Width);
        Assert.Equal(20d, layout.RowHeight);
    }

    [Fact]
    public void Resolve_ModComponentOmitsFont_KeepsBaseGameFontForThatTag()
    {
        // A mod that only re-colours the body must not lose the font: the fallback is per-tag, so
        // an incomplete component inherits the shipped value rather than rendering with nothing.
        var index = IndexWith("encyclopedia_text");
        var source = new FakeVariantTagSource()
            .With("encyclopedia_text", Tag("Text_Color", "1 2 3 4"));

        var layout = Resolve(index, source);

        Assert.Equal(new EncyclopediaRgba(1, 2, 3, 4), layout.Body.TextColor);
        Assert.Equal("Arial", layout.Body.FontName);
        Assert.Equal(7d, layout.Body.FontPointSize);
    }

    [Fact]
    public void Resolve_ModChangesFontAndScale_AdoptsBoth()
    {
        var index = IndexWith("encyclopedia_text");
        var source = new FakeVariantTagSource()
            .With("encyclopedia_text",
                Tag("Font_Name", "Verdana"), Tag("Font_Point_Size", "9"), Tag("Scale", "1.5"));

        var layout = Resolve(index, source);

        Assert.Equal("Verdana", layout.Body.FontName);
        Assert.Equal(9d, layout.Body.FontPointSize);
        Assert.Equal(1.5d, layout.Body.Scale);
    }

    // ── the portrait's draw scale ────────────────────────────────────────────

    [Fact]
    public void Resolve_NothingIndexed_UsesBaseGameIconScale()
    {
        // encyclopedia_icon's Size is "0.75 0.66", and the shipped comment says X is the scale of
        // the icon in the unit header.
        Assert.Equal(0.75d, Resolve(GameIndex.Empty, new FakeVariantTagSource()).IconScale);
    }

    [Fact]
    public void Resolve_NothingIndexed_UsesBaseGameAbilityIconScale()
    {
        // The SAME tag's Y, which the shipped file comments as "Y is the scale of the ability
        // icon". Both halves are real values; reading only X threw the ability scale away.
        Assert.Equal(0.66d, Resolve(GameIndex.Empty, new FakeVariantTagSource()).AbilityIconScale);
    }

    [Fact]
    public void Resolve_ModRescalesIcon_AdoptsModScale()
    {
        var index = IndexWith("encyclopedia_icon");
        var source = new FakeVariantTagSource()
            .With("encyclopedia_icon", Tag("Size", "1.0 0.5"));

        var layout = Resolve(index, source);

        Assert.Equal(1.0d, layout.IconScale);
        Assert.Equal(0.5d, layout.AbilityIconScale);
    }

    [Fact]
    public void Resolve_IconSizeUnparsable_KeepsBaseGameScale()
    {
        var index = IndexWith("encyclopedia_icon");
        var source = new FakeVariantTagSource().With("encyclopedia_icon", Tag("Size", "big"));

        var layout = Resolve(index, source);

        Assert.Equal(0.75d, layout.IconScale);
        // Falls back as a unit: a half-read pair would silently pair a stock X with a junk Y.
        Assert.Equal(0.66d, layout.AbilityIconScale);
    }

    // ── the card's own texture names are data, not constants ─────────────────

    [Fact]
    public void Resolve_NothingIndexed_UsesBaseGameBackdropTexture()
    {
        // encyclopedia_back names its own backdrop, so the card must read the name rather than
        // assume the shipped one - a mod that reskins the popup renames this tag.
        Assert.Equal("e_background.tga",
            Resolve(GameIndex.Empty, new FakeVariantTagSource()).BackdropTextureName);
    }

    [Fact]
    public void Resolve_ModRenamesBackdrop_AdoptsModTexture()
    {
        var index = IndexWith("encyclopedia_back");
        var source = new FakeVariantTagSource()
            .With("encyclopedia_back", Tag("Blank_Texture_Name", "my_backdrop.tga"));

        Assert.Equal("my_backdrop.tga", Resolve(index, source).BackdropTextureName);
    }

    // ── the faction switch ───────────────────────────────────────────────────

    [Fact]
    public void Resolve_NothingIndexed_UsesBaseGameFactionFrames()
    {
        // Icon_Alternate_Texture_Name is an indexed-alternates list, and on this component the
        // index is the faction slot. The base game ships exactly two - there is no third entry and
        // no Underworld frame in the atlas, so a two-way switch is the complete stock behaviour.
        Assert.Equal(
            ["i_tooltip_rebel_frame.tga", "i_tooltip_empire_frame.tga"],
            Resolve(GameIndex.Empty, new FakeVariantTagSource()).FactionFrameTextureNames);
    }

    [Fact]
    public void Resolve_ModShipsThreeFrames_AdoptsAllOfThem()
    {
        // Nothing caps the list at the base game's two. A mod adding a third faction adds a third
        // entry, and the preview has to offer it.
        var index = IndexWith("encyclopedia_back");
        var source = new FakeVariantTagSource()
            .With("encyclopedia_back", Tag("Icon_Alternate_Texture_Name", "a.tga b.tga c.tga"));

        Assert.Equal(["a.tga", "b.tga", "c.tga"], Resolve(index, source).FactionFrameTextureNames);
    }

    [Fact]
    public void Resolve_ModComponentOmitsFrames_KeepsBaseGamePair()
    {
        // Per-tag fallback, as everywhere else here: restating Size must not silently drop the
        // faction frames the game would still draw.
        var index = IndexWith("encyclopedia_back");
        var source = new FakeVariantTagSource().With("encyclopedia_back", Tag("Size", "400 20"));

        Assert.Equal(
            ["i_tooltip_rebel_frame.tga", "i_tooltip_empire_frame.tga"],
            Resolve(index, source).FactionFrameTextureNames);
    }

    [Fact]
    public void Resolve_ModShipsOneFrame_DropsToSingleEntry()
    {
        // A one-entry list is a real authoring choice - one faction, one skin - and must not be
        // padded back up to the shipped pair.
        var index = IndexWith("encyclopedia_back");
        var source = new FakeVariantTagSource()
            .With("encyclopedia_back", Tag("Icon_Alternate_Texture_Name", "only.tga"));

        Assert.Equal(["only.tga"], Resolve(index, source).FactionFrameTextureNames);
    }

    // ── alignment is encoded as presence ─────────────────────────────────────

    [Fact]
    public void Resolve_JustifyTagsAbsent_MeansCentered()
    {
        // encyclopedia_center_text carries neither justify tag in the shipped file - that absence
        // is the whole encoding, so it must not be read as "defaults to left".
        var layout = Resolve(GameIndex.Empty, new FakeVariantTagSource());

        Assert.Equal(EncyclopediaTextAlignment.Center, layout.CenterText.Alignment);
        Assert.Equal(EncyclopediaTextAlignment.Left, layout.Body.Alignment);
        Assert.Equal(EncyclopediaTextAlignment.Right, layout.RightText.Alignment);
    }

    [Fact]
    public void Resolve_ModSetsRightJustified_OverridesLeftDefault()
    {
        var index = IndexWith("encyclopedia_text");
        var source = new FakeVariantTagSource()
            .With("encyclopedia_text", Tag("Right_Justified", "True"));

        var layout = Resolve(index, source);

        Assert.Equal(EncyclopediaTextAlignment.Right, layout.Body.Alignment);
    }

    [Fact]
    public void Resolve_ModTurnsLeftJustifiedOff_FallsBackToCentered()
    {
        var index = IndexWith("encyclopedia_text");
        var source = new FakeVariantTagSource()
            .With("encyclopedia_text", Tag("Left_Justified", "False"));

        var layout = Resolve(index, source);

        Assert.Equal(EncyclopediaTextAlignment.Center, layout.Body.Alignment);
    }

    /// <summary>The game takes Yes and No for a switch as it takes True and False.</summary>
    [Theory]
    [InlineData("Right_Justified", "Yes", EncyclopediaTextAlignment.Right)]
    [InlineData("Left_Justified", "No", EncyclopediaTextAlignment.Center)]
    public void Resolve_JustifiedWrittenYesOrNo_ReadsAsTheGame(
        string tag, string value, string expected)
    {
        var source = new FakeVariantTagSource().With("encyclopedia_text", Tag(tag, value));

        Assert.Equal(expected, Resolve(IndexWith("encyclopedia_text"), source).Body.Alignment);
    }

    /// <summary>A number with a suffix is the number the game reads, on a machine in any language.</summary>
    [Fact]
    public void Resolve_NumbersWithASuffix_ReadAsTheGame()
    {
        using var culture = MachineCulture.Use("de-DE");
        var source = new FakeVariantTagSource()
            .With("encyclopedia_text", Tag("Font_Point_Size", "8.5f"), Tag("Size", "56.0f 14"));

        var layout = Resolve(IndexWith("encyclopedia_text"), source);

        Assert.Equal(8.5d, layout.Body.FontPointSize);
        Assert.Equal(56, layout.Body.WrapChars);
    }

    // ── malformed values ─────────────────────────────────────────────────────

    [Fact]
    public void Resolve_UnparsableSize_KeepsBaseGameWidth()
    {
        // Width drives the wrap points, so a junk value must not collapse the card to zero.
        var index = IndexWith("encyclopedia_back");
        var source = new FakeVariantTagSource().With("encyclopedia_back", Tag("Size", "wide"));

        var layout = Resolve(index, source);

        Assert.Equal(262d, layout.Width);
    }

    [Fact]
    public void Resolve_ColourWithTooFewChannels_KeepsBaseGameColour()
    {
        var index = IndexWith("encyclopedia_text");
        var source = new FakeVariantTagSource().With("encyclopedia_text", Tag("Text_Color", "1 2"));

        var layout = Resolve(index, source);

        Assert.Equal(new EncyclopediaRgba(192, 192, 192, 200), layout.Body.TextColor);
    }
}
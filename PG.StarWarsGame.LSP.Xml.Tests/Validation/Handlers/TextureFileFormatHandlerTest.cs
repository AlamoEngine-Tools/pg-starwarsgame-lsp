// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;

public sealed class TextureFileFormatHandlerTest
{
    private static readonly TextureFileFormatHandler Sut = new();

    private static readonly XmlTagDefinition TextureTag =
        XmlHandlerTestFixtures.MakeTag("GUI_Model_Name", XmlValueType.NameReference,
            referenceKind: ReferenceKind.TextureFile);

    [Theory]
    [InlineData("ART/Units/Foo.tga")]
    [InlineData("ART/Units/Foo.TGA")]
    [InlineData("ART/Units/Foo.dds")]
    [InlineData("ART/Units/Foo.DDS")]
    [InlineData("icon.tga")]
    [InlineData("icon.dds")]
    [InlineData("icon.png")]
    [InlineData("ART/Units/Foo.PNG")]
    public void Valid_texture_extensions_return_no_diagnostics(string value)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(TextureTag, value), XmlHandlerTestFixtures.EmptyCtx)
            .ToList();
        Assert.Empty(results);
    }

    [Theory]
    [InlineData("icon.bmp")]
    [InlineData("icon.jpg")]
    [InlineData("icon.alo")]
    [InlineData("icon")]
    [InlineData("no_extension")]
    public void Invalid_texture_extensions_return_error(string value)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(TextureTag, value), XmlHandlerTestFixtures.EmptyCtx)
            .ToList();
        var d = Assert.Single(results);
        Assert.Equal(DiagnosticLevel.Error, d.Severity);
    }

    private static readonly XmlTagDefinition TextureListTag =
        XmlHandlerTestFixtures.MakeTag("Icon_Alternate_Texture_Name", XmlValueType.NameReferenceList,
            referenceKind: ReferenceKind.TextureFile);

    // NOT_USED fills an ability slot with no icon, as the shipped command bar writes it.
    [Fact]
    public void Texture_list_with_the_unused_slot_filler_returns_no_diagnostics()
    {
        var results = Sut.Handle(
            XmlHandlerTestFixtures.MakeFact(TextureListTag, "i_button_a.tga\n  NOT_USED"),
            XmlHandlerTestFixtures.EmptyCtx).ToList();
        Assert.Empty(results);
    }

    [Fact]
    public void Texture_list_reports_the_one_item_that_is_no_texture_at_its_position()
    {
        const string raw = "i_button_a.tga, icon.bmp";
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(TextureListTag, raw), XmlHandlerTestFixtures.EmptyCtx)
            .ToList();
        var d = Assert.Single(results);
        Assert.Contains("'icon.bmp'", d.Message);
        Assert.Equal(raw.IndexOf("icon.bmp", StringComparison.Ordinal), d.OverrideColumn);
    }

    // A space is part of a single name, never a separator.
    [Fact]
    public void Single_texture_name_with_a_space_returns_no_diagnostics()
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(TextureTag, "I_BUTTON_EV_MDU_GRENADE MORTAR.TGA"),
            XmlHandlerTestFixtures.EmptyCtx).ToList();
        Assert.Empty(results);
    }

    [Fact]
    public void Non_texture_tag_returns_no_diagnostics()
    {
        var otherTag = XmlHandlerTestFixtures.MakeTag("Speed", XmlValueType.Float);
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(otherTag, "icon.png"), XmlHandlerTestFixtures.EmptyCtx)
            .ToList();
        Assert.Empty(results);
    }
}
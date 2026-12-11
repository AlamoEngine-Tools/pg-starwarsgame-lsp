// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;

public sealed class MapFileFormatHandlerTest
{
    private static readonly MapFileFormatHandler Sut = new();

    private static readonly XmlTagDefinition MapTag =
        XmlHandlerTestFixtures.MakeTag("Space_Tactical_Map", XmlValueType.NameReference,
            referenceKind: ReferenceKind.MapFile);

    [Theory]
    [InlineData("Maps/space_coruscant.ted")]
    [InlineData("Maps/space_coruscant.TED")]
    [InlineData("battle.ted")]
    public void Valid_map_extension_returns_no_diagnostics(string value)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(MapTag, value), XmlHandlerTestFixtures.EmptyCtx)
            .ToList();
        Assert.Empty(results);
    }

    [Theory]
    [InlineData("battle.xml")]
    [InlineData("battle.tga")]
    [InlineData("battle")]
    [InlineData("no_extension")]
    public void Invalid_map_extension_returns_error(string value)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(MapTag, value), XmlHandlerTestFixtures.EmptyCtx)
            .ToList();
        var d = Assert.Single(results);
        Assert.Equal(DiagnosticLevel.Error, d.Severity);
    }

    private static readonly XmlTagDefinition MapListTag =
        XmlHandlerTestFixtures.MakeTag("Quickmatch_Map_Exclusion_List", XmlValueType.TypeReferenceList,
            referenceKind: ReferenceKind.MapFile);

    // The shipped Quickmatch_Map_Exclusion_List ends in a comma; each name is a .ted.
    [Fact]
    public void Map_list_with_a_trailing_comma_returns_no_diagnostics()
    {
        var results = Sut.Handle(
            XmlHandlerTestFixtures.MakeFact(MapListTag, "_MP_Land_Kessel.ted,\n\t_MP_Space_Hoth.ted,"),
            XmlHandlerTestFixtures.EmptyCtx).ToList();
        Assert.Empty(results);
    }

    [Fact]
    public void Map_list_reports_the_one_item_that_is_no_map_at_its_position()
    {
        const string raw = "_MP_Land_Kessel.ted, battle.xml, _MP_Space_Hoth.ted";
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(MapListTag, raw), XmlHandlerTestFixtures.EmptyCtx)
            .ToList();
        var d = Assert.Single(results);
        Assert.Contains("'battle.xml'", d.Message);
        Assert.Equal(raw.IndexOf("battle.xml", StringComparison.Ordinal), d.OverrideColumn);
        Assert.Equal("battle.xml".Length, d.OverrideLength);
    }

    [Fact]
    public void Non_map_tag_returns_no_diagnostics()
    {
        var otherTag = XmlHandlerTestFixtures.MakeTag("Speed", XmlValueType.Float);
        var results = Sut
            .Handle(XmlHandlerTestFixtures.MakeFact(otherTag, "battle.xml"), XmlHandlerTestFixtures.EmptyCtx).ToList();
        Assert.Empty(results);
    }
}
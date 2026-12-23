// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Core.Tests.Schema;

/// <summary>Where a dynamic enum's values come from, read off its source in one place.</summary>
public sealed class EnumDefinitionTest
{
    private static EnumDefinition Source(string? sourceFile)
    {
        return new EnumDefinition { Name = "E", Kind = EnumKind.DynamicXml, SourceFile = sourceFile, Values = [] };
    }

    /// <summary>A list inside an element: the file, the element, and the file name whichever slash it is written with.</summary>
    [Theory]
    [InlineData("data/xml/gameconstants.xml$Armor_Types", "data/xml/gameconstants.xml")]
    [InlineData(@"data\xml\gameconstants.xml$Armor_Types", @"data\xml\gameconstants.xml")]
    public void AnAnchoredSource_NamesItsFileAndElement(string sourceFile, string path)
    {
        var definition = Source(sourceFile);

        Assert.Equal(path, definition.SourcePath);
        Assert.Equal("Armor_Types", definition.SourceAnchor);
        Assert.Equal("gameconstants.xml", definition.SourceFileName);
    }

    /// <summary>A file whose elements are the values has no anchor.</summary>
    [Fact]
    public void AFileSource_HasNoAnchor()
    {
        var definition = Source("data/xml/enum/gameobjectcategorytype.xml");

        Assert.Equal("data/xml/enum/gameobjectcategorytype.xml", definition.SourcePath);
        Assert.Null(definition.SourceAnchor);
        Assert.Equal("gameobjectcategorytype.xml", definition.SourceFileName);
    }

    [Fact]
    public void NoSource_IsNothing()
    {
        var definition = Source(null);

        Assert.Null(definition.SourcePath);
        Assert.Null(definition.SourceAnchor);
        Assert.Null(definition.SourceFileName);
    }
}
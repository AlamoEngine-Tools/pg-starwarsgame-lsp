// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;

public sealed class ShipClassTypeHandlerTest
{
    private static readonly ShipClassTypeHandler Sut = new();

    private static readonly XmlTagDefinition Tag =
        XmlHandlerTestFixtures.MakeTag("Ship_Class", XmlValueType.ShipClassType);

    [Theory]
    [InlineData("Frigate")]
    [InlineData("Capital")]
    public void Non_empty_values_return_no_diagnostics(string value)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx).ToList();
        Assert.Empty(results);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void Empty_values_return_error(string value)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx).ToList();
        var d = Assert.Single(results);
        Assert.Equal(DiagnosticLevel.Error, d.Severity);
    }

    // The schema fixes the classes; every shipped Ship_Class is one of them, in some letter case.
    private static XmlTagDefinition TagWithEnum(params string[] values)
    {
        var enumDef = new EnumDefinition
        {
            Name = "ShipClassType",
            Kind = EnumKind.SchemaFixed,
            Values = values.Select(v => new EnumValueDefinition { Name = v }).ToList()
        };
        return XmlHandlerTestFixtures.MakeTag("Ship_Class", XmlValueType.ShipClassType, enumDef: enumDef,
            referenceKind: ReferenceKind.Enum);
    }

    [Theory]
    [InlineData("FRIGATE")]
    [InlineData("capital_ship")]
    public void Member_of_the_enum_returns_no_diagnostics(string value)
    {
        var tag = TagWithEnum("FRIGATE", "CAPITAL_SHIP");
        Assert.Empty(Sut.Handle(XmlHandlerTestFixtures.MakeFact(tag, value), XmlHandlerTestFixtures.EmptyCtx));
    }

    [Fact]
    public void Name_that_is_no_member_returns_error()
    {
        var tag = TagWithEnum("FRIGATE", "CAPITAL_SHIP");

        var d = Assert.Single(Sut.Handle(XmlHandlerTestFixtures.MakeFact(tag, "Frigat"),
            XmlHandlerTestFixtures.EmptyCtx));

        Assert.Equal(DiagnosticLevel.Error, d.Severity);
        Assert.Contains("Frigat", d.Message);
    }

    [Fact]
    public void Non_ship_class_type_tag_returns_no_diagnostics()
    {
        var floatTag = XmlHandlerTestFixtures.MakeTag("Speed", XmlValueType.Float);
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(floatTag, ""), XmlHandlerTestFixtures.EmptyCtx)
            .ToList();
        Assert.Empty(results);
    }
}
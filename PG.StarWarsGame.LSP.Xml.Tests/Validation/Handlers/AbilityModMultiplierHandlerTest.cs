// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;

public sealed class AbilityModMultiplierHandlerTest
{
    private static readonly AbilityModMultiplierHandler Sut = new();

    private static readonly XmlTagDefinition Tag =
        XmlHandlerTestFixtures.MakeTag("Ability_Multiplier", XmlValueType.AbilityModMultiplier);

    [Theory]
    [InlineData("SPEED_MULTIPLIER, 1.5")]
    [InlineData("DAMAGE_MULTIPLIER,2.0")]
    [InlineData("RATE_MOD, -0.5")]
    public void Valid_pair_returns_no_diagnostics(string value)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx).ToList();
        Assert.Empty(results);
    }

    [Theory]
    [InlineData("")]
    [InlineData("SPEED_MULTIPLIER")]
    [InlineData(",1.5")]
    [InlineData("SPEED_MULTIPLIER, not_a_float")]
    [InlineData("SPEED_MULTIPLIER,")]
    public void Invalid_values_return_error(string value)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx).ToList();
        var d = Assert.Single(results);
        Assert.Equal(DiagnosticLevel.Error, d.Severity);
    }

    // ── AbilityMultiplierType first-field validation ────────────────────────

    private static DiagnosticsContext CtxWithMultiplierTypes(params string[] names)
    {
        var multiplierTypes = new EnumDefinition
        {
            Name = AbilityModMultiplierHandler.MultiplierTypeEnum,
            Kind = EnumKind.SchemaFixed,
            Values = names.Select(n => new EnumValueDefinition { Name = n }).ToList()
        };
        return new DiagnosticsContext(new SchemaProviderBuilder().WithEnum(multiplierTypes).Build(), GameIndex.Empty,
            "file:///test.xml", "en") { Messages = TestCatalogues.English };
    }

    [Theory]
    [InlineData("SPEED_MULTIPLIER, 1.5")]
    [InlineData("damage_multiplier, 2.0")]
    public void Known_multiplier_returns_no_diagnostics(string value)
    {
        var ctx = CtxWithMultiplierTypes("SPEED_MULTIPLIER", "DAMAGE_MULTIPLIER");
        Assert.Empty(Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), ctx));
    }

    // Its own id, as an ability SFX map's ability type has: the name and the shape are suppressed apart.
    [Fact]
    public void Unknown_multiplier_returns_error_of_its_own_on_the_name()
    {
        var ctx = CtxWithMultiplierTypes("SPEED_MULTIPLIER", "DAMAGE_MULTIPLIER");

        var d = Assert.Single(Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, "SPEED_MULTIPLER, 1.5"), ctx));

        Assert.Equal(DiagnosticIds.AbilityModMultiplierUnknownType, d.Id);
        Assert.Equal(DiagnosticLevel.Error, d.Severity);
        Assert.Contains("SPEED_MULTIPLER", d.Message);
        Assert.Equal("SPEED_MULTIPLER".Length, d.OverrideLength);
    }

    [Fact]
    public void Wrong_type_returns_no_diagnostics()
    {
        var floatTag = XmlHandlerTestFixtures.MakeTag("Speed", XmlValueType.Float);
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(floatTag, ""), XmlHandlerTestFixtures.EmptyCtx)
            .ToList();
        Assert.Empty(results);
    }
}
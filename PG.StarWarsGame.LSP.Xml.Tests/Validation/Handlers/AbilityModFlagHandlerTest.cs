// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;

public sealed class AbilityModFlagHandlerTest
{
    private static readonly AbilityModFlagHandler Sut = new();

    private static readonly XmlTagDefinition Tag =
        XmlHandlerTestFixtures.MakeTag("Ability_Flag", XmlValueType.AbilityModFlag);

    [Theory]
    [InlineData("STEALTH_FLAG, true")]
    [InlineData("INVULNERABLE_FLAG,false")]
    [InlineData("FLAG_A, yes")]
    [InlineData("FLAG_B,no")]
    [InlineData("FLAG_C, 1")]
    [InlineData("FLAG_D,0")]
    public void Valid_pair_returns_no_diagnostics(string value)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx).ToList();
        Assert.Empty(results);
    }

    [Theory]
    [InlineData("")]
    [InlineData("STEALTH_FLAG")]
    [InlineData(",true")]
    [InlineData("STEALTH_FLAG, not_a_bool")]
    [InlineData("STEALTH_FLAG,")]
    public void Invalid_values_return_error(string value)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx).ToList();
        var d = Assert.Single(results);
        Assert.Equal(DiagnosticLevel.Error, d.Severity);
    }

    // ── AbilityFlagType first-field validation ──────────────────────────────

    private static DiagnosticsContext CtxWithFlagTypes(params string[] names)
    {
        var flagTypes = new EnumDefinition
        {
            Name = AbilityModFlagHandler.FlagTypeEnum,
            Kind = EnumKind.SchemaFixed,
            Values = names.Select(n => new EnumValueDefinition { Name = n }).ToList()
        };
        return new DiagnosticsContext(new SchemaProviderBuilder().WithEnum(flagTypes).Build(), GameIndex.Empty,
            "file:///test.xml", "en") { Messages = TestCatalogues.English };
    }

    [Theory]
    [InlineData("ALLOW_TARGET_DIMINISHING_FIREPOWER, false")]
    [InlineData("can_be_squashed, true")]
    public void Known_flag_returns_no_diagnostics(string value)
    {
        var ctx = CtxWithFlagTypes("ALLOW_TARGET_DIMINISHING_FIREPOWER", "CAN_BE_SQUASHED");
        Assert.Empty(Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), ctx));
    }

    [Fact]
    public void Unknown_flag_returns_error_on_the_flag()
    {
        var ctx = CtxWithFlagTypes("ALLOW_TARGET_DIMINISHING_FIREPOWER", "CAN_BE_SQUASHED");

        var d = Assert.Single(Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, "STEALTH_FLAG, true"), ctx));

        Assert.Equal(DiagnosticLevel.Error, d.Severity);
        Assert.Contains("STEALTH_FLAG", d.Message);
        Assert.Equal("STEALTH_FLAG".Length, d.OverrideLength);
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
// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Xml.Validation;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;

/// <summary>
///     <c>Projectile_Combat_Mod</c> names one combat modifier (#568).
/// </summary>
/// <remarks>
///     Measured on the 64-bit build the game ships with, and the same on the 2018 build: the engine
///     takes the value's FIRST token, split on spaces, commas, tabs and line breaks, uppercases it and
///     looks it up among 11 names. Anything after the first token is never read. A name that matches
///     none of them - <c>COMBAT_MOD_NONE</c> included, which is not one of the 11 - leaves the
///     projectile without a modifier, and the game says nothing.
/// </remarks>
public sealed class CombatModTypeTokenTest
{
    private static readonly IXmlDiagnosticsHandler Handler = new DynamicEnumValueHandler();

    private static readonly EnumDefinition CombatModType = new()
    {
        Name = "CombatModType",
        Kind = EnumKind.SchemaFixed,
        Values =
        [
            new EnumValueDefinition { Name = "COMBAT_MOD_SPEED" },
            new EnumValueDefinition { Name = "COMBAT_MOD_DAMAGE" }
        ]
    };

    private static readonly XmlTagDefinition Tag = new()
    {
        Tag = "Projectile_Combat_Mod",
        ValueType = XmlValueType.CombatModType,
        ReferenceKind = ReferenceKind.Enum,
        Enum = CombatModType
    };

    private static List<XmlDiagnosticResult> Handle(string raw, int line = 4, int column = 10)
    {
        return Handler.Handle(new XmlTagValueFact("file:///Projectiles.xml", line, column, raw.Length, Tag, raw),
            XmlHandlerTestFixtures.EmptyCtx).ToList();
    }

    [Theory]
    [InlineData("COMBAT_MOD_SPEED")]
    [InlineData("combat_mod_speed")]
    [InlineData("  COMBAT_MOD_DAMAGE  ")]
    public void A_known_name_is_silent_whatever_its_case(string raw)
    {
        Assert.Empty(Handle(raw));
    }

    [Fact]
    public void An_unknown_name_is_an_error_under_the_enum_value_id()
    {
        var result = Assert.Single(Handle("COMBAT_MOD_SPED"));

        Assert.Equal(DiagnosticLevel.Error, result.Severity);
        Assert.Equal(DiagnosticIds.DynamicEnumValue, result.Id);
        Assert.Contains("COMBAT_MOD_SPED", result.Message, StringComparison.Ordinal);
        Assert.Contains("CombatModType", result.Message, StringComparison.Ordinal);
    }

    /// <summary>Not one of the names the engine accepts: it leaves the projectile without a modifier.</summary>
    [Fact]
    public void COMBAT_MOD_NONE_is_reported_like_any_other_unknown_name()
    {
        Assert.Contains("COMBAT_MOD_NONE", Assert.Single(Handle("COMBAT_MOD_NONE")).Message,
            StringComparison.Ordinal);
    }

    /// <summary>The engine never reads past the first token, so nothing after it is judged.</summary>
    [Theory]
    [InlineData("COMBAT_MOD_SPEED, ANYTHING")]
    [InlineData("COMBAT_MOD_SPEED ANYTHING")]
    [InlineData("COMBAT_MOD_SPEED\n\tANYTHING")]
    public void Only_the_first_token_is_checked(string raw)
    {
        Assert.Empty(Handle(raw));
    }

    [Fact]
    public void An_unknown_first_token_is_placed_on_itself()
    {
        var result = Assert.Single(Handle(" TYPO,COMBAT_MOD_SPEED", 4, 10));

        Assert.Equal((4, 11, 4), (result.OverrideLine, result.OverrideColumn, result.OverrideLength));
    }

    /// <summary>With no token the engine maps nothing.</summary>
    [Theory]
    [InlineData("")]
    [InlineData(" , ")]
    public void A_value_without_a_token_is_silent(string raw)
    {
        Assert.Empty(Handle(raw));
    }

    /// <summary>Completion reads the same rule, so it offers the names.</summary>
    [Fact]
    public void The_tag_is_an_enum_token_tag()
    {
        Assert.True(EnumTokens.Applies(Tag));
    }
}
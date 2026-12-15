// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;

public sealed class AudioParamIntHandlerTest
{
    private static readonly AudioParamIntHandler Sut = new();

    private static readonly XmlTagDefinition Tag =
        XmlHandlerTestFixtures.MakeTag("Priority", XmlValueType.AudioParamInt);

    [Theory]
    [InlineData("0")]
    [InlineData("64")]
    [InlineData("127")]
    public void Valid_audio_param_int_values_return_no_diagnostics(string value)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx).ToList();
        Assert.Empty(results);
    }

    [Theory]
    [InlineData("abc")]
    [InlineData("")]
    public void Non_numeric_returns_error(string value)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx).ToList();
        var d = Assert.Single(results);
        Assert.Equal(DiagnosticLevel.Error, d.Severity);
    }

    [Theory]
    [InlineData("-1")]
    [InlineData("128")]
    [InlineData("200")]
    public void Integers_outside_MIDI_range_are_valid(string value)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx).ToList();
        Assert.Empty(results);
    }

    [Theory]
    [InlineData("1.5", "1")]
    [InlineData("200.9", "200")]
    public void Float_returns_warning_with_truncated_fix(string value, string expectedFix)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx).ToList();
        var d = Assert.Single(results);
        Assert.Equal(DiagnosticLevel.Warning, d.Severity);
        Assert.Equal(expectedFix, d.SuggestedFix);
    }

    /// <summary>The fix is written as the game reads it, not in the machine's format: Swedish writes U+2212.</summary>
    [Fact]
    public void Truncated_fix_is_written_for_the_game_on_any_machine()
    {
        using var culture = MachineCulture.Use("sv-SE");
        var d = Assert.Single(Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, "-1.5"),
            XmlHandlerTestFixtures.EmptyCtx).ToList());
        Assert.Equal("-1", d.SuggestedFix);
    }

    [Fact]
    public void Non_audio_param_int_tag_returns_no_diagnostics()
    {
        var intTag = XmlHandlerTestFixtures.MakeTag("Count", XmlValueType.Int);
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(intTag, "abc"), XmlHandlerTestFixtures.EmptyCtx)
            .ToList();
        Assert.Empty(results);
    }
}
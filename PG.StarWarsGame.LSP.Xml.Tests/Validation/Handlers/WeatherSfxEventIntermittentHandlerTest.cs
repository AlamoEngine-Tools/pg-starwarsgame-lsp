// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;

/// <summary>
///     Measured: the game adds an entry only from five items - weather, a number, an SFX event and two
///     numbers. Fewer add nothing, without a message.
/// </summary>
public sealed class WeatherSfxEventIntermittentHandlerTest
{
    private static readonly WeatherSfxEventIntermittentHandler Sut = new();

    private static readonly XmlTagDefinition Tag =
        XmlHandlerTestFixtures.MakeTag("Weather_SFXEvent_Intermittent", XmlValueType.WeatherSfxEventIntermittent);

    [Theory]
    [InlineData("SNOW, 0.66, Weather_Ambient_Heavy_Snow_Intermittent, 5.0, 10.0")]
    [InlineData("SNOW, 0.00, None, 0.0, 0.0")]
    public void AnEntryOfFiveItems_ReturnsNoDiagnostics(string value)
    {
        Assert.Empty(Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx));
    }

    [Theory]
    [InlineData("SNOW, 0.66, Weather_Ambient_Heavy_Snow_Intermittent, 5.0", "4")]
    [InlineData("Weather_Lightning_Strike", "1")]
    [InlineData("", "0")]
    public void FewerThanFiveItems_IsAnError_SayingHowMany(string value, string count)
    {
        var d = Assert.Single(Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx));
        Assert.Equal(DiagnosticIds.WeatherSfxEventIntermittent, d.Id);
        Assert.Equal(DiagnosticLevel.Error, d.Severity);
        Assert.Contains($"{count} of its 5", d.Message);
    }

    [Fact]
    public void WrongType_ReturnsNoDiagnostics()
    {
        var other = XmlHandlerTestFixtures.MakeTag("Speed", XmlValueType.Float);
        Assert.Empty(Sut.Handle(XmlHandlerTestFixtures.MakeFact(other, ""), XmlHandlerTestFixtures.EmptyCtx));
    }
}
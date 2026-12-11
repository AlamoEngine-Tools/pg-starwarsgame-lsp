// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;

/// <summary>
///     Measured: the game splits the value at spaces, commas, tabs and line breaks, and adds an entry only
///     from three items - weather, a number, an SFX event. Fewer add nothing, without a message; more are
///     ignored. An empty value is the case of none.
/// </summary>
public sealed class WeatherSfxEventLoopHandlerTest
{
    private static readonly WeatherSfxEventLoopHandler Sut = new();

    private static readonly XmlTagDefinition Tag =
        XmlHandlerTestFixtures.MakeTag("Weather_SFXEvent_Loop", XmlValueType.WeatherSfxEventLoop);

    [Theory]
    [InlineData("SNOW, 0.75, Weather_Ambient_Heavy_Snow_Loop")]
    [InlineData("  RAIN 0.25\tWeather_Ambient_Light_Rain_Loop  ")]
    [InlineData("ASH, 0.5, Weather_Loop, ignored")]
    public void AnEntryOfThreeItemsOrMore_ReturnsNoDiagnostics(string value)
    {
        Assert.Empty(Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx));
    }

    [Theory]
    [InlineData("SNOW, 0.75", "2")]
    [InlineData("Weather_Ambient_Heavy_Snow_Loop", "1")]
    [InlineData("SNOW,,0.75,", "2")]
    [InlineData("", "0")]
    [InlineData("   ", "0")]
    public void FewerThanThreeItems_IsAnError_SayingHowMany(string value, string count)
    {
        var d = Assert.Single(Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx));
        Assert.Equal(DiagnosticIds.WeatherSfxEventLoop, d.Id);
        Assert.Equal(DiagnosticLevel.Error, d.Severity);
        Assert.Contains($"{count} of its 3", d.Message);
    }

    [Fact]
    public void WrongType_ReturnsNoDiagnostics()
    {
        var other = XmlHandlerTestFixtures.MakeTag("Speed", XmlValueType.Float);
        Assert.Empty(Sut.Handle(XmlHandlerTestFixtures.MakeFact(other, ""), XmlHandlerTestFixtures.EmptyCtx));
    }
}
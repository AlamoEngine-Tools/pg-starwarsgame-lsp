// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;

/// <summary>
///     Measured: the game reads a weather and an SFX event and stores the event in that weather's slot. The
///     weather is CLEAR, RAIN, SNOW, SANDSTORM or ASH, compared byte for byte; any other stores nothing,
///     without a message. So does a missing event - which the shipped SFXEvent_Weather_End values write on
///     purpose, as in <c>SNOW,</c>, so that is not reported.
/// </summary>
public sealed class SfxEventPerWeatherMapHandlerTest
{
    private static readonly SfxEventPerWeatherMapHandler Sut = new();

    private static readonly XmlTagDefinition Tag =
        XmlHandlerTestFixtures.MakeTag("SFXEvent_Weather_Begin", XmlValueType.SfxEventPerWeatherMap);

    [Theory]
    [InlineData("SNOW, Unit_Snowstorm_Storm_Trooper")]
    [InlineData("SANDSTORM,\tUnit_Sandstorm_Rebel_Soldier")]
    [InlineData("CLEAR Weather_Clear")]
    [InlineData("ASH,")]
    public void AKnownWeather_ReturnsNoDiagnostics(string value)
    {
        Assert.Empty(Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx));
    }

    [Theory]
    [InlineData("snow, Unit_Snowstorm_Storm_Trooper", "snow")]
    [InlineData("FOG, Unit_Fog", "FOG")]
    [InlineData("SFX_Storm_Begin", "SFX_Storm_Begin")]
    public void AWeatherTheGameDoesNotKnow_IsAnError_NamingIt(string value, string weather)
    {
        var d = Assert.Single(Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx));
        Assert.Equal(DiagnosticIds.WeatherNameUnknown, d.Id);
        Assert.Equal(DiagnosticLevel.Error, d.Severity);
        Assert.Contains($"'{weather}'", d.Message);
        Assert.Contains("SANDSTORM", d.Message);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void Empty_ReturnsError(string value)
    {
        var d = Assert.Single(Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx));
        Assert.Equal(DiagnosticIds.SfxEventPerWeatherMap, d.Id);
        Assert.Equal(DiagnosticLevel.Error, d.Severity);
    }

    [Fact]
    public void WrongType_ReturnsNoDiagnostics()
    {
        var other = XmlHandlerTestFixtures.MakeTag("Speed", XmlValueType.Float);
        Assert.Empty(Sut.Handle(XmlHandlerTestFixtures.MakeFact(other, ""), XmlHandlerTestFixtures.EmptyCtx));
    }
}
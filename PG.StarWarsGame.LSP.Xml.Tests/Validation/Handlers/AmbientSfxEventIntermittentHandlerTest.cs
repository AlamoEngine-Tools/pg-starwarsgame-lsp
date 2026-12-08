// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;

/// <summary>
///     Measured: the game adds an entry only from four items - a name, an SFX event and two numbers. Fewer
///     add nothing, without a message.
/// </summary>
public sealed class AmbientSfxEventIntermittentHandlerTest
{
    private static readonly AmbientSfxEventIntermittentHandler Sut = new();

    private static readonly XmlTagDefinition Tag =
        XmlHandlerTestFixtures.MakeTag("Ambient_SFXEvent_Intermittent", XmlValueType.AmbientSfxEventIntermittent);

    [Theory]
    [InlineData("URBAN, Weather_Ambient_Clear_Urban_Intermittent, 4.0, 8.0")]
    [InlineData("\t\tVOLCANIC, \tWeather_Ambient_Clear_Volcanic_Intermittent,\t4.0,\t8.0\t\t")]
    public void AnEntryOfFourItems_ReturnsNoDiagnostics(string value)
    {
        Assert.Empty(Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx));
    }

    [Theory]
    [InlineData("URBAN, Weather_Ambient_Clear_Urban_Intermittent, 4.0", "3")]
    [InlineData("SFX_Ambient_Crickets", "1")]
    [InlineData("", "0")]
    public void FewerThanFourItems_IsAnError_SayingHowMany(string value, string count)
    {
        var d = Assert.Single(Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx));
        Assert.Equal(DiagnosticIds.AmbientSfxEventIntermittent, d.Id);
        Assert.Equal(DiagnosticLevel.Error, d.Severity);
        Assert.Contains($"{count} of its 4", d.Message);
    }

    [Fact]
    public void WrongType_ReturnsNoDiagnostics()
    {
        var other = XmlHandlerTestFixtures.MakeTag("Speed", XmlValueType.Float);
        Assert.Empty(Sut.Handle(XmlHandlerTestFixtures.MakeFact(other, ""), XmlHandlerTestFixtures.EmptyCtx));
    }
}
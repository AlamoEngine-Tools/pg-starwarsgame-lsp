// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>
///     Validates <c>SFXEvent_Weather_Begin</c> and <c>SFXEvent_Weather_End</c>: a weather and the SFX event
///     stored in that weather's slot.
/// </summary>
/// <remarks>
///     Measured: the weather is compared byte for byte with the five below, so letter case counts; any
///     other stores nothing, without a message. A weather with no event after it stores nothing as well,
///     but the shipped values write that on purpose (<c>SNOW,</c>), so it is not reported.
/// </remarks>
public sealed class SfxEventPerWeatherMapHandler : SingleValueTypeHandlerBase
{
    /// <summary>The weathers the game knows, in its order and spelling.</summary>
    private static readonly IReadOnlyList<string> Weathers = ["CLEAR", "RAIN", "SNOW", "SANDSTORM", "ASH"];

    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.SfxEventPerWeatherMap;

    protected override XmlValueType TargetType => XmlValueType.SfxEventPerWeatherMap;

    protected override IEnumerable<XmlDiagnosticResult> HandleValue(XmlTagValueFact fact, DiagnosticsContext ctx)
    {
        var weather = EnumTokens.Split(fact.Tag, fact.RawValue).Select(t => t.Token).FirstOrDefault();
        if (weather is null)
            return
            [
                new XmlDiagnosticResult(
                    ctx.Messages.Format("NonEmptyReferenceHandlerBase_IsNotAValidFor",
                        ctx.Messages.Format("SfxEventType_Noun"), fact.Tag.Tag))
            ];

        if (Weathers.Contains(weather, StringComparer.Ordinal))
            return [];

        return
        [
            new XmlDiagnosticResult(
                ctx.Messages.Format("SfxEventPerWeatherMap_UnknownWeather", weather, string.Join(", ", Weathers)),
                Id: DiagnosticIds.WeatherNameUnknown)
        ];
    }
}
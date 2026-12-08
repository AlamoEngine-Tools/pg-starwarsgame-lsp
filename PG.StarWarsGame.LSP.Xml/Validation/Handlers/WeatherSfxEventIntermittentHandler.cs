// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>Validates <c>Weather_SFXEvent_Intermittent</c> - a non-empty SFX event reference.</summary>
public sealed class WeatherSfxEventIntermittentHandler : NonEmptyReferenceHandlerBase
{
    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.WeatherSfxEventIntermittent;

    protected override XmlValueType TargetType => XmlValueType.WeatherSfxEventIntermittent;
    protected override string ReferenceNounKey => "SfxEventType_Noun";
}
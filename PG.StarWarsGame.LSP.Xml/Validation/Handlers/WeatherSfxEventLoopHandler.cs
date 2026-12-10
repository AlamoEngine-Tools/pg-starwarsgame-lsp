// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>Validates <c>Weather_SFXEvent_Loop</c>: weather, a number and an SFX event.</summary>
public sealed class WeatherSfxEventLoopHandler : SoundEntryHandlerBase
{
    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.WeatherSfxEventLoop;

    protected override XmlValueType TargetType => XmlValueType.WeatherSfxEventLoop;
    protected override int Items => 3;
    protected override string ShapeKey => "SoundEntry_ShapeWeatherLoop";
}
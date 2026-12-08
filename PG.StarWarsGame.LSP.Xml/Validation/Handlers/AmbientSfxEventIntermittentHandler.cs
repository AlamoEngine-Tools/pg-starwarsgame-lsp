// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>Validates <c>Ambient_SFXEvent_Intermittent</c> - a non-empty SFX event reference.</summary>
public sealed class AmbientSfxEventIntermittentHandler : NonEmptyReferenceHandlerBase
{
    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.AmbientSfxEventIntermittent;

    protected override XmlValueType TargetType => XmlValueType.AmbientSfxEventIntermittent;
    protected override string ReferenceNounKey => "SfxEventType_Noun";
}
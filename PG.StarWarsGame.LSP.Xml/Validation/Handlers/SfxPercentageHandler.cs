// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Globalization;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

public sealed class SfxPercentageHandler : NumberValueHandlerBase
{
    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.SfxPercentage;

    protected override XmlValueType TargetType => XmlValueType.SfxPercentage;

    protected override IEnumerable<XmlDiagnosticResult> HandlePrecise(
        XmlTagValueFact fact, string trimmed, double floatVal, DiagnosticsContext ctx)
    {
        if (EngineNumber.TryParseInt(trimmed, out var value) && value >= 0 && value <= 100)
            return [];

        var corrected = ((int)Math.Clamp(Math.Truncate(floatVal), 0.0, 100.0)).ToString(CultureInfo.InvariantCulture);
        return
        [
            new XmlDiagnosticResult(
                ctx.Messages.Format("SfxPercentage_IsNotAValidSfx", trimmed, fact.Tag.Tag, corrected),
                SuggestedFix: corrected,
                // A number, only out of range: less than the id's Error for a value that is no number.
                Level: DiagnosticLevel.Warning)
        ];
    }
}
// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Globalization;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

public sealed class UvSlotIndexHandler : NumberValueHandlerBase
{
    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.UvSlotIndex;

    protected override XmlValueType TargetType => XmlValueType.UvSlotIndex;

    protected override IEnumerable<XmlDiagnosticResult> HandlePrecise(
        XmlTagValueFact fact, string trimmed, double floatVal, DiagnosticsContext ctx)
    {
        if (EngineNumber.TryParseInt(trimmed, out var value) && value >= 0 && value <= 3)
            return [];

        var corrected = ((int)Math.Clamp(Math.Truncate(floatVal), 0.0, 3.0)).ToString(CultureInfo.InvariantCulture);
        return
        [
            new XmlDiagnosticResult(
                ctx.Messages.Format("UvSlotIndex_IsNotAValidUv", trimmed, fact.Tag.Tag, corrected),
                SuggestedFix: corrected,
                // A number, only out of range: less than the id's Error for a value that is no number.
                Level: DiagnosticLevel.Warning)
        ];
    }
}
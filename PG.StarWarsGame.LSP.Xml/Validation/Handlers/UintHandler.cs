// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Globalization;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

public sealed class UintHandler : XmlDiagnosticsHandler<XmlTagValueFact>
{
    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.Uint;

    public override XmlValueType? HandledValueType => XmlValueType.UInt;

    protected override IEnumerable<XmlDiagnosticResult> Handle(XmlTagValueFact fact, DiagnosticsContext ctx)
    {
        if (fact.Tag.ValueType is not XmlValueType.UInt)
            return [];

        var trimmed = fact.RawValue.Trim();
        if (!EngineNumber.TryParseFloat(trimmed, out var floatVal))
            return
            [
                new XmlDiagnosticResult(
                    ctx.Messages.Format("Uint_IsNotAValidNumber", trimmed, fact.Tag.Tag))
            ];

        if (EngineNumber.TryParseUInt(trimmed, out _))
            return [];

        var clamped = Math.Clamp(Math.Truncate(floatVal), 0.0, uint.MaxValue);
        var corrected = ((uint)clamped).ToString(CultureInfo.InvariantCulture);
        return
        [
            new XmlDiagnosticResult(
                ctx.Messages.Format("Uint_IsNotAValidNon", trimmed, fact.Tag.Tag, corrected),
                SuggestedFix: corrected, Id: DiagnosticIds.UintNegativeOrFractional)
        ];
    }
}
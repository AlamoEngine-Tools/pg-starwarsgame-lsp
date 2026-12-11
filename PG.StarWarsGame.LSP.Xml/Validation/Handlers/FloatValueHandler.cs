// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>
///     A <see cref="XmlValueType.Float" /> or <see cref="XmlValueType.Double" /> that is no number.
/// </summary>
/// <remarks>
///     Measured: the game reads both with atof, a Double stored unclamped, so the two accept the same
///     text and differ only in the precision kept.
/// </remarks>
public sealed class FloatValueHandler : XmlDiagnosticsHandler<XmlTagValueFact>
{
    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.FloatValue;

    public override IEnumerable<XmlValueType> HandledValueTypes => [XmlValueType.Float, XmlValueType.Double];

    protected override IEnumerable<XmlDiagnosticResult> Handle(XmlTagValueFact fact, DiagnosticsContext ctx)
    {
        if (fact.Tag.ValueType is not (XmlValueType.Float or XmlValueType.Double))
            return [];

        var trimmed = fact.RawValue.Trim();
        if (!EngineNumber.TryParseFloat(trimmed, out _))
            return
            [
                new XmlDiagnosticResult(
                    ctx.Messages.Format("FloatValue_IsNotAValidFloat", trimmed, fact.Tag.Tag))
            ];

        return [];
    }
}
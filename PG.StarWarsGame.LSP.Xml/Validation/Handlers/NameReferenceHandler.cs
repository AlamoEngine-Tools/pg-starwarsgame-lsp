// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

public sealed class NameReferenceHandler : SingleValueTypeHandlerBase
{
    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.NameReference;

    protected override XmlValueType TargetType => XmlValueType.NameReference;

    protected override IEnumerable<XmlDiagnosticResult> HandleValue(XmlTagValueFact fact, DiagnosticsContext ctx)
    {
        var trimmed = fact.RawValue.Trim();
        if (trimmed.Length == 0)
            return
            [
                new XmlDiagnosticResult(XmlDiagnosticSeverity.Error,
                    ctx.Messages.Format("NameReference_IsNotAValidName", fact.Tag.Tag),
                    Id: DiagnosticIds.NameReferenceEmpty)
            ];

        // A name of a schema-fixed enum member is DynamicEnumValueHandler's to judge, with the tag's value groups.
        return [];
    }
}
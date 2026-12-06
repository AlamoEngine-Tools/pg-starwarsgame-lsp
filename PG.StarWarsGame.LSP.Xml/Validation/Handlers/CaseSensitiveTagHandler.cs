// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>
///     A tag spelled differently from the only spelling its parser accepts.
/// </summary>
/// <remarks>
///     <para>
///         An Error: a tag is case-sensitive only where its parser compares the name exactly, so a
///         different spelling always changes what the game reads - a mis-cased <c>Active_Plot</c>
///         loads its plot suspended and the campaign never starts, with nothing said at runtime.
///     </para>
///     <para>
///         The message names the exact spelling, because that is the entire fix and because "casing
///         matters here" is useless without saying which casing.
///     </para>
/// </remarks>
public sealed class CaseSensitiveTagHandler : XmlDiagnosticsHandler<CaseSensitiveTagFact>
{
    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.CaseSensitiveTag;

    protected override IEnumerable<XmlDiagnosticResult> Handle(
        CaseSensitiveTagFact fact, DiagnosticsContext ctx)
    {
        return
        [
            new XmlDiagnosticResult(XmlDiagnosticSeverity.Error,
                ctx.Messages.Format("CaseSensitiveTag_HasToBeSpelledExactly", fact.Authored, fact.Expected,
                    ctx.Messages.Format(fact.ConsequenceKey)),
                SuggestedFix: fact.Expected,
                FixTitle: ctx.Messages.Format("FixTitle_SpellIt", fact.Expected))
        ];
    }
}
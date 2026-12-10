// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>
///     A weather or ambient sound entry with fewer items than the game reads, an empty value included.
/// </summary>
/// <remarks>
///     Measured: the game splits the value at spaces, commas, tabs and line breaks and adds an entry only
///     when the value holds all of its items; with fewer it adds nothing and says nothing. Items past the
///     last are ignored, so they are not reported. The items themselves are stored as text and resolved
///     later, so only their count is checked here.
/// </remarks>
public abstract class SoundEntryHandlerBase : SingleValueTypeHandlerBase
{
    /// <summary>How many items the game reads for one entry.</summary>
    protected abstract int Items { get; }

    /// <summary>The catalogue key of the items in order, as the finding names them.</summary>
    protected abstract string ShapeKey { get; }

    protected sealed override IEnumerable<XmlDiagnosticResult> HandleValue(XmlTagValueFact fact, DiagnosticsContext ctx)
    {
        var count = EnumTokens.Split(fact.Tag, fact.RawValue).Count();
        if (count >= Items)
            return [];

        return
        [
            new XmlDiagnosticResult(
                ctx.Messages.Format("SoundEntry_TooFewItems", fact.Tag.Tag, count, Items,
                    ctx.Messages.Format(ShapeKey)))
        ];
    }
}
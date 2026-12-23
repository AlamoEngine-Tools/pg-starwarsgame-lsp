// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation;

/// <summary>
///     Strongly-typed base for <see cref="IXmlDiagnosticsHandler" /> implementations.
///     Subclasses implement <see cref="Handle(TFact, DiagnosticsContext)" />; the non-generic
///     dispatch in <see cref="IXmlDiagnosticsHandler.Handle" /> filters by type automatically.
/// </summary>
public abstract class XmlDiagnosticsHandler<TFact> : IXmlDiagnosticsHandler
    where TFact : XmlFact
{
    public Type FactType => typeof(TFact);

    public virtual XmlValueType? HandledValueType => null;

    /// <inheritdoc />
    public virtual DiagnosticId? DefaultId => null;

    public virtual IEnumerable<XmlValueType> HandledValueTypes =>
        HandledValueType.HasValue ? [HandledValueType.Value] : [];

    /// <summary>
    ///     The results for <paramref name="fact" />, each carrying an id: its own, or
    ///     <see cref="DefaultId" />. Its level follows from that id unless it sets one.
    /// </summary>
    public IEnumerable<XmlDiagnosticResult> Handle(XmlFact fact, DiagnosticsContext ctx)
    {
        if (fact is not TFact typed) return [];

        // Most calls find nothing: an empty array or list goes back as it is, with no iterator and
        // no delegate made for it.
        var results = Handle(typed, ctx);
        return results is ICollection<XmlDiagnosticResult> { Count: 0 } ? results : results.Select(Stamped);
    }

    protected abstract IEnumerable<XmlDiagnosticResult> Handle(TFact fact, DiagnosticsContext ctx);

    private XmlDiagnosticResult Stamped(XmlDiagnosticResult result)
    {
        XmlResultChecks.ThrowIfLevelRestatesDefault(this, result);
        XmlResultChecks.ThrowIfIdless(this, result);
        return result.Id is null && DefaultId is { } id ? result with { Id = id } : result;
    }
}
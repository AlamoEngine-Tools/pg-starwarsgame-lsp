// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Diagnostics;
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
        return fact is TFact typed ? Handle(typed, ctx).Select(Stamped) : [];
    }

    protected abstract IEnumerable<XmlDiagnosticResult> Handle(TFact fact, DiagnosticsContext ctx);

    private XmlDiagnosticResult Stamped(XmlDiagnosticResult result)
    {
        ThrowIfLevelRestatesDefault(result);
        XmlResultIdCheck.ThrowIfIdless(this, result);
        return result.Id is null && DefaultId is { } id ? result with { Id = id } : result;
    }

    /// <summary>
    ///     A level written at a call site means a promotion or demotion. One equal to the id's default
    ///     says nothing, and stops following the id when its default changes.
    /// </summary>
    /// <remarks>
    ///     Checked only for a result that names its id: a result left to the default id can come from
    ///     a base class several handlers share, whose level is right for one and the default of
    ///     another. Debug builds only, so a local test run catches it and a user never does; CI tests a
    ///     Release build, which carries no check.
    /// </remarks>
    [Conditional("DEBUG")]
    private void ThrowIfLevelRestatesDefault(XmlDiagnosticResult result)
    {
        if (result is { Id: { } id, Level: { } level } && level == id.DefaultLevel)
            throw new InvalidOperationException(
                $"{GetType().Name} sets Level {level} on {id}, which is that id's default level. "
                + "Remove the Level argument.");
    }
}
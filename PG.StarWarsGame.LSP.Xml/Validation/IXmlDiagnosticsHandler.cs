// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation;

/// <summary>
///     Converts a specific <see cref="XmlFact" /> into zero or more diagnostic observations.
///     Implementations are discovered via DI and registered in <see cref="IXmlDiagnosticsHandlerRegistry" />.
/// </summary>
public interface IXmlDiagnosticsHandler
{
    Type FactType { get; }

    /// <summary>
    ///     The <see cref="XmlValueType" /> this handler validates, or <c>null</c> if the handler
    ///     covers multiple types or is not scoped to a single value type.
    ///     Read <see cref="HandledValueTypes" />, which is what the registry and the coverage checks go by.
    /// </summary>
    XmlValueType? HandledValueType => null;

    /// <summary>
    ///     All <see cref="XmlValueType" />s this handler validates. Defaults to
    ///     a single-element array when <see cref="HandledValueType" /> is non-null, or empty otherwise.
    ///     Override in handlers that cover more than one value type.
    /// </summary>
    /// <remarks>
    ///     A contract for a handler of <see cref="XmlTagValueFact" />: it is offered the values of the
    ///     types it names and no others, so naming fewer types than it acts on loses the problems it
    ///     reports on the rest. A handler that names none is offered every value.
    /// </remarks>
    IEnumerable<XmlValueType> HandledValueTypes => HandledValueType.HasValue ? [HandledValueType.Value] : [];

    /// <summary>
    ///     Id stamped onto every result this handler returns that does not carry one of its own.
    ///     Most handlers report a single kind of problem and declare it here. A handler that reports
    ///     several distinct kinds sets <see cref="XmlDiagnosticResult.Id" /> per result and declares
    ///     none: there is no one kind it reports, and a default no result uses is a rule that never
    ///     fires. A result with neither is refused wherever <see cref="XmlResultChecks" /> is on: a
    ///     Debug build and every test project (#68).
    /// </summary>
    DiagnosticId? DefaultId => null;

    IEnumerable<XmlDiagnosticResult> Handle(XmlFact fact, DiagnosticsContext ctx);
}
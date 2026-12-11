// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Diagnostics;

namespace PG.StarWarsGame.LSP.Xml.Validation;

/// <summary>
///     Every result reaches the client with a code (#68): its own id, or its handler's
///     <see cref="IXmlDiagnosticsHandler.DefaultId" />. Checked where results are stamped - in
///     <see cref="XmlDiagnosticsHandler{TFact}" /> and, for an implementation of the bare interface,
///     in <see cref="XmlDiagnosticsHandlerRegistry" />.
/// </summary>
/// <remarks>
///     Debug builds only, like the level check: a local test run catches it and a user never does; CI
///     tests a Release build, which carries no check.
/// </remarks>
internal static class XmlResultIdCheck
{
    [Conditional("DEBUG")]
    public static void ThrowIfIdless(IXmlDiagnosticsHandler handler, XmlDiagnosticResult result)
    {
        if (result.Id is null && handler.DefaultId is null)
            throw new InvalidOperationException(
                $"{handler.GetType().Name} returned a result without an id and declares no default id. "
                + "Name the result's id, or declare the DefaultId every result of the handler shares.");
    }
}
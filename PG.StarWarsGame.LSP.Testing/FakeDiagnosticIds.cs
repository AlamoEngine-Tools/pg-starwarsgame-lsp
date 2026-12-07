// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;

namespace PG.StarWarsGame.LSP.Testing;

/// <summary>Ids for the fake handlers of the test suites.</summary>
public static class FakeDiagnosticIds
{
    /// <summary>
    ///     A well-formed id no rule declares, for a fake handler's <c>DefaultId</c>: a test about stamping,
    ///     dispatch or rendering is then not tied to a real rule, and its result's level is whatever it sets.
    /// </summary>
    public static readonly DiagnosticId Unlisted = new(999, 9999);
}

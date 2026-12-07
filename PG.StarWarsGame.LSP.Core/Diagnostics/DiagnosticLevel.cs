// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Diagnostics;

/// <summary>The level a diagnostic is reported at, in every language the server checks.</summary>
public enum DiagnosticLevel
{
    Error,
    Warning,
    Information,
    Hint
}

/// <summary>
///     The level a rule is reported at unless the code raising it promotes or demotes it. Declared on
///     each id in <see cref="DiagnosticIds" /> and read through <see cref="DiagnosticId.DefaultLevel" />.
/// </summary>
[AttributeUsage(AttributeTargets.Field)]
public sealed class DefaultLevelAttribute(DiagnosticLevel level) : Attribute
{
    public DiagnosticLevel Level { get; } = level;
}

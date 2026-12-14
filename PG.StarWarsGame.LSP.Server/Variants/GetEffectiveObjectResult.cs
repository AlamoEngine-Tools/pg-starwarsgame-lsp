// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using JetBrains.Annotations;

namespace PG.StarWarsGame.LSP.Server.Variants;

/// <summary>Result of <c>aet/getEffectiveObject</c>.</summary>
/// <param name="Found">Whether the object id resolved.</param>
/// <param name="Chain">Base chain from most-derived to root.</param>
/// <param name="Xml">The rendered effective XML with provenance comments, and one where the chain loops.</param>
/// <param name="TypeName">The resolved object's GameObject type.</param>
[PublicAPI]
public sealed record GetEffectiveObjectResult(
    bool Found,
    IReadOnlyList<string> Chain,
    string Xml,
    string? TypeName
);
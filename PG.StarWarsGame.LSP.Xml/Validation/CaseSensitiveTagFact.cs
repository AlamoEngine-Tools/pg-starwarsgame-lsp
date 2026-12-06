// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Xml.Validation;

/// <summary>
///     Observation: a tag whose spelling the engine matches byte for byte, spelled some other way.
/// </summary>
/// <remarks>
///     Almost every tag is case-insensitive, because the engine's tag tables upper-case the name
///     before matching it. The exceptions are the tags the schema marks case-sensitive, which a parser
///     of its own compares exactly. The fact carries the consequence rather than deriving it, because
///     what the engine does instead differs by tag: a mis-cased <c>Active_Plot</c> loads its plot
///     SUSPENDED - present, registered, and never started.
/// </remarks>
/// <param name="Authored">The spelling in the file, as written.</param>
/// <param name="Expected">The only spelling the engine's comparison accepts.</param>
/// <param name="ConsequenceKey">The catalogue key of what the engine does with it instead.</param>
public sealed record CaseSensitiveTagFact(
    string DocumentUri,
    int Line,
    int Column,
    int Length,
    string Authored,
    string Expected,
    string ConsequenceKey) : XmlFact(DocumentUri, Line, Column, Length);
// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;

namespace PG.StarWarsGame.LSP.Core.Symbols;

public sealed record DocumentIndex(
    string DocumentUri,
    int Version,
    ImmutableArray<GameSymbol> Symbols,
    ImmutableArray<GameReference> References,
    ImmutableArray<string> RequireArgs = default,
    ImmutableArray<DocumentGroupMembership> GroupMemberships = default,
    // Precedence rank of the owning project layer (dependencies low, root project highest). Drives
    // same-id override resolution in GameIndex; 0 by default so existing construction stays valid.
    int LayerRank = 0,
    // Display name of the owning project layer, used in the "overrides X from <project>" hint.
    string? LayerName = null,
    // Stable hash of the source text this index was parsed from. Lets the index skip an expensive
    // re-parse when a document is re-opened or closed with unchanged content. Null = not computed.
    long? ContentHash = null
)
{
    /// <summary>
    ///     What the parser read besides the text when this was parsed (see
    ///     <see cref="IGameDocumentParser.ParseInputs" />). The parse is skipped only while both this and
    ///     <see cref="ContentHash" /> are what a parse now would start from. Null for a document that was
    ///     not parsed in this session - one from a snapshot - which is therefore never skipped.
    /// </summary>
    public long? ParseInputs { get; init; }

    /// <summary>
    ///     The names a Lua script's computed <c>require</c>s may load, such as <c>plugins/*/init</c> for
    ///     <c>require("plugins/" .. name .. "/init")</c>: what the script writes, with <c>*</c> for each
    ///     part only the running script knows. A name written out is in <see cref="RequireArgs" />.
    /// </summary>
    public ImmutableArray<string> ComputedRequires { get; init; } = [];
}
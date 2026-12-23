// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Schema;

/// <summary>
///     A name a <c>referenceType</c> may give that is neither a game object type nor a kind, from
///     <c>references.yaml</c>: today the story's own names - a flag, an event name, a branch (#457). The
///     schema declares the name and says what it is; what defines such a name, and where it resolves, is
///     the server's (<see cref="StoryReferenceTypes" />).
/// </summary>
public sealed record ReferenceTypeDefinition
{
    /// <summary>The name as a <c>referenceType</c> writes it.</summary>
    public required string Name { get; init; }

    /// <summary>Locale to description text.</summary>
    public IReadOnlyDictionary<string, string> Description { get; init; } = new Dictionary<string, string>();

    /// <summary>Locale to caveat text.</summary>
    // ReSharper disable once UnusedAutoPropertyAccessor.Global - kept from the schema, as on every definition.
    public IReadOnlyList<SchemaNote> Notes { get; init; } = [];
}
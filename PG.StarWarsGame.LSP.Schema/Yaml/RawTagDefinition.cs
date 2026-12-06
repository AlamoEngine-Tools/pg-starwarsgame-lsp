// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Schema.Yaml;

/// <summary>Pre-resolution tag definition produced by YAML parsing. All cross-schema references remain as strings.</summary>
internal sealed record RawTagDefinition
{
    public required string Tag { get; init; }
    public required XmlValueType ValueType { get; init; }
    public ReferenceKind ReferenceKind { get; init; }
    public string? ReferenceType { get; init; }
    public string? EnumName { get; init; }
    public IReadOnlyList<string> AllowedValues { get; init; } = [];
    public TagSemanticType SemanticType { get; init; }
    public IReadOnlyList<string> ValueGroups { get; init; } = [];
    public IReadOnlyDictionary<string, string> Description { get; init; } = new Dictionary<string, string>();
    public IReadOnlyList<SchemaNote> Notes { get; init; } = [];
    public bool MultipleAllowed { get; init; }
    public bool CaseSensitive { get; init; }
    public VariantMode VariantMode { get; init; }
    public RepeatMode RepeatMode { get; init; }
    public TagValidationOverride? ValidationOverride { get; init; }
    public IReadOnlyList<RawTupleSlot> Slots { get; init; } = [];
}
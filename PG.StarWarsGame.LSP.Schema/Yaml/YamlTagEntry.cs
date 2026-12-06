// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using JetBrains.Annotations;

namespace PG.StarWarsGame.LSP.Schema.Yaml;

/// <summary>YAML deserialization model for a single tag entry.</summary>
[PublicAPI]
internal sealed class YamlTagEntry
{
    public string Tag { get; set; } = string.Empty;
    public string Type { get; set; } = string.Empty;
    public string? ReferenceKind { get; set; }
    public string? ReferenceType { get; set; }
    public string? EnumName { get; set; }
    public List<string>? AllowedValues { get; set; }
    public string? SemanticType { get; set; }
    public object? ValueGroup { get; set; } // scalar string or YAML sequence - coerced in parser
    public Dictionary<string, string> Description { get; set; } = [];
    public List<YamlNote> Notes { get; set; } = [];
    public bool MultipleAllowed { get; set; }
    public bool CaseSensitive { get; set; }
    public string? VariantMode { get; set; }
    public string? RepeatMode { get; set; }
    public YamlTagValidationOverride? ValidationOverride { get; set; }
    public List<YamlTupleSlot>? Slots { get; set; }
}
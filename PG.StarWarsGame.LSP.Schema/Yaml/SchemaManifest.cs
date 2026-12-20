// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.Json;
using JetBrains.Annotations;

namespace PG.StarWarsGame.LSP.Schema.Yaml;

/// <summary>Deserialized form of _index.json from the schema repository.</summary>
[PublicAPI]
public sealed class SchemaManifest
{
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };

    /// <summary>
    ///     Semver version of the schema contract, checked by
    ///     <see cref="Versioning.SchemaVersionGate" /> before anything is loaded. Null for a schema
    ///     published before the field existed, which loads as unversioned.
    /// </summary>
    public string? SchemaVersion { get; set; }

    public List<string> Tags { get; set; } = [];
    public List<string> Types { get; set; } = [];

    /// <summary>Object kind files (<c>kinds.yaml</c>). Absent from a schema older than 1.1.0.</summary>
    public List<string> Kinds { get; set; } = [];

    /// <summary>Enum files, the engine's hardcoded name lists among them since schema 3.0.0 (#503).</summary>
    public List<string> Enums { get; set; } = [];

    public List<string> Meta { get; set; } = [];

    /// <summary>
    ///     Reference type files (<c>references.yaml</c>): the names a referenceType may give that are
    ///     no type and no kind. Absent from a schema older than #457.
    /// </summary>
    public List<string> References { get; set; } = [];

    /// <summary>
    ///     SHA-256 of all YAML file contents listed in this manifest, as committed (in declaration order:
    ///     Tags, Types, Kinds, Enums, Meta, References). When present,
    ///     <see cref="Cache.SchemaHttpCache" /> uses this value for a fast single-compare cache validation
    ///     instead of re-reading every cached YAML file from disk.
    /// </summary>
    public string? BaselineHash { get; set; }

    /// <summary>Reads an <c>_index.json</c>. Throws <see cref="JsonException" /> on text that is no manifest.</summary>
    public static SchemaManifest? Parse(string indexJson)
    {
        return JsonSerializer.Deserialize<SchemaManifest>(indexJson, JsonOptions);
    }

    /// <summary>Every listed file, in the order <see cref="BaselineHash" /> hashes them.</summary>
    public IReadOnlyList<string> ListedFiles()
    {
        return [.. Tags, .. Types, .. Kinds, .. Enums, .. Meta, .. References];
    }
}
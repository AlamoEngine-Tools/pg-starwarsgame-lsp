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
    ///     SHA-256 of the bytes of all YAML files listed in this manifest, as committed (in declaration
    ///     order: Tags, Types, Kinds, Enums, Meta, References). When present, a download that does not hash
    ///     to it is refused, and <see cref="Cache.SchemaHttpCache" /> checks the cached files against it on
    ///     every load.
    /// </summary>
    public string? BaselineHash { get; set; }

    /// <summary>
    ///     Reads an <c>_index.json</c>. Throws <see cref="JsonException" /> on text that is no manifest, and
    ///     its <see cref="SchemaManifestException" /> on a manifest that lists a file its folder cannot
    ///     hold: see <see cref="ListedSchemaFile.Refusal" />.
    /// </summary>
    public static SchemaManifest? Parse(string indexJson)
    {
        var manifest = JsonSerializer.Deserialize<SchemaManifest>(indexJson, JsonOptions);
        if (manifest is null)
            return null;

        // A category written as null leaves its list null, and every reader below takes a list.
        List<string>?[] categories =
            [manifest.Tags, manifest.Types, manifest.Kinds, manifest.Enums, manifest.Meta, manifest.References];
        if (categories.Contains(null))
            throw new SchemaManifestException("The manifest holds a category that is no list.");

        ListedSchemaFile.RequireAll(manifest.ListedFiles(), ListedSchemaFile.SchemaExtensions);
        return manifest;
    }

    /// <summary>Every listed file, in the order <see cref="BaselineHash" /> hashes them.</summary>
    public IReadOnlyList<string> ListedFiles()
    {
        return [.. Tags, .. Types, .. Kinds, .. Enums, .. Meta, .. References];
    }
}

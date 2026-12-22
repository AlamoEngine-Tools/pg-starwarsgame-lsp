// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.Json;

namespace PG.StarWarsGame.LSP.Schema.Yaml;

/// <summary>
///     Whether a file name taken from a manifest may be joined to the folder or the address the manifest
///     is in. A manifest comes from the schema's source, which a setting can point anywhere, so every
///     entry is checked before it becomes a path.
/// </summary>
public static class ListedSchemaFile
{
    /// <summary>What a file listed in <c>_index.json</c> may end in.</summary>
    public static readonly IReadOnlyList<string> SchemaExtensions = [".yaml", ".yml", ".json"];

    /// <summary>What a file listed in <c>lua/_files.json</c> may end in.</summary>
    public static readonly IReadOnlyList<string> LuaExtensions = [".lua", ".json"];

    /// <summary>
    ///     Why <paramref name="entry" /> is refused, as the end of a log line; null when it names a file
    ///     below the manifest's folder. Refused: an empty name, one that starts at a root, one with a
    ///     colon (a drive, a stream or another address), one with a <c>..</c> part, and one that does not
    ///     end in one of <paramref name="extensions" />.
    /// </summary>
    public static string? Refusal(string? entry, IReadOnlyList<string> extensions)
    {
        if (string.IsNullOrWhiteSpace(entry))
            // l10n-exempt: this and the reasons below end a log line or the message of an exception
            return "it is empty";

        return entry switch
        {
            ['/' or '\\', ..] => "it starts at a root",
            _ when entry.Contains(':') => "it names a drive, a stream or an address",
            _ when entry.Split('/', '\\').Contains("..") => "it leaves the folder",
            _ when !extensions.Any(extension => entry.EndsWith(extension, StringComparison.OrdinalIgnoreCase)) =>
                "it does not end in " + string.Join(", ", extensions),
            _ => null
        };
    }

    /// <summary>Throws <see cref="SchemaManifestException" /> on the first of <paramref name="entries" /> that is refused.</summary>
    public static void RequireAll(IEnumerable<string?> entries, IReadOnlyList<string> extensions)
    {
        foreach (var entry in entries)
            if (Refusal(entry, extensions) is { } why)
                throw new SchemaManifestException($"The manifest lists '{entry}', which is refused: {why}.");
    }
}

/// <summary>
///     A manifest that lists a file its folder cannot hold. A <see cref="JsonException" />, so it is
///     handled wherever a manifest that cannot be read is.
/// </summary>
public sealed class SchemaManifestException(string message) : JsonException(message);

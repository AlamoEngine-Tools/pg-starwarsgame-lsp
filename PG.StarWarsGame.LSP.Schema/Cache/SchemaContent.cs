// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Security.Cryptography;
using System.Text;

namespace PG.StarWarsGame.LSP.Schema.Cache;

/// <summary>The bytes of schema files: their hash and their text.</summary>
public static class SchemaContent
{
    /// <summary>
    ///     SHA-256 over the files' bytes in manifest order, in lower-case hex: the value a manifest's
    ///     <c>baselineHash</c> holds.
    /// </summary>
    /// <remarks>
    ///     The bytes are the files as their source serves them. Measured on schema 3.0.0: 150 of its 188
    ///     files start with a byte order mark, which a download as text drops, so a hash over the text
    ///     never equals the manifest's.
    /// </remarks>
    public static string Hash(IEnumerable<byte[]> filesInManifestOrder)
    {
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        foreach (var file in filesInManifestOrder)
            hash.AppendData(file);
        return Convert.ToHexString(hash.GetHashAndReset()).ToLowerInvariant();
    }

    /// <summary>The text of a schema file: UTF-8, without its byte order mark.</summary>
    public static string Text(byte[] bytes)
    {
        var content = bytes.AsSpan();
        if (content.StartsWith(Encoding.UTF8.Preamble))
            content = content[Encoding.UTF8.Preamble.Length..];
        return Encoding.UTF8.GetString(content);
    }
}

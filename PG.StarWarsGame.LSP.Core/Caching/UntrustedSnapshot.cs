// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Buffers.Binary;
using System.IO.Compression;
using MessagePack;

namespace PG.StarWarsGame.LSP.Core.Caching;

/// <summary>
///     Reads a MessagePack file this server may not have written: a snapshot under a project's
///     <c>.aetswg/</c>, which a downloaded mod can bring along, a baseline or an icon pack from a path or
///     an address a setting names. The one reader for all of them.
/// </summary>
/// <remarks>
///     Two limits. A gzipped file is inflated up to a cap its reader names and no further: a few
///     megabytes of zeros inflate to gigabytes. The payload is read with the library's settings for
///     untrusted data, which bound the depth of the object graph and keep a dictionary's keys from being
///     chosen to collide.
/// </remarks>
public static class UntrustedSnapshot
{
    /// <summary>
    ///     How much larger than the file the first buffer may be. Measured on the snapshots of a large
    ///     mod and of the game: a file inflates to between 10 and 24 times its size.
    /// </summary>
    private const int ExpectedRatio = 32;

    /// <summary>The library's settings for data that may be crafted.</summary>
    public static readonly MessagePackSerializerOptions Options =
        MessagePackSerializerOptions.Standard.WithSecurity(MessagePackSecurity.UntrustedData);

    /// <summary>Reads a gzipped MessagePack file whose content inflates to at most <paramref name="cap" /> bytes.</summary>
    /// <exception cref="SnapshotTooLargeException">The file inflates past <paramref name="cap" />.</exception>
    public static T Read<T>(byte[] gzip, int cap)
    {
        return MessagePackSerializer.Deserialize<T>(Inflate(gzip, cap), Options);
    }

    /// <summary>Reads a MessagePack file that is not compressed.</summary>
    public static T ReadPlain<T>(byte[] messagePack)
    {
        return MessagePackSerializer.Deserialize<T>(messagePack, Options);
    }

    /// <summary>
    ///     The content of a gzip file, up to <paramref name="cap" /> bytes. A file that declares more in
    ///     its last four bytes is refused before anything is inflated; one that declares less than it
    ///     holds is refused when the cap is reached.
    /// </summary>
    /// <exception cref="SnapshotTooLargeException">The file inflates past <paramref name="cap" />.</exception>
    public static ReadOnlyMemory<byte> Inflate(byte[] gzip, int cap)
    {
        // The size a gzip file declares, modulo 2^32. It sizes the buffer and nothing is trusted to it.
        var declared = gzip.Length >= 4 ? BinaryPrimitives.ReadUInt32LittleEndian(gzip.AsSpan(^4)) : 0u;
        if (declared > cap)
            throw new SnapshotTooLargeException(declared, cap);

        var first = (int)Math.Min(declared, Math.Min((long)gzip.Length * ExpectedRatio, cap));
        using var packed = new MemoryStream(gzip, false);
        using var gz = new GZipStream(packed, CompressionMode.Decompress);
        var inflated = new MemoryStream(first);
        var chunk = new byte[81920];
        int read;
        while ((read = gz.Read(chunk)) > 0)
        {
            if (inflated.Length + read > cap)
                throw new SnapshotTooLargeException(inflated.Length + read, cap);
            inflated.Write(chunk, 0, read);
        }

        return new ReadOnlyMemory<byte>(inflated.GetBuffer(), 0, (int)inflated.Length);
    }
}

/// <summary>A file that inflates past what its reader takes.</summary>
public sealed class SnapshotTooLargeException(long size, int cap)
    : IOException($"The file inflates to {size} bytes or more; at most {cap} are read.");

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Compression;
using MessagePack;

namespace PG.StarWarsGame.LSP.Core.Caching;

/// <summary>
///     Reads and writes <see cref="ModelBoneCatalogSnapshot" />, gzipped MessagePack like
///     <see cref="ProjectIndexSerializer" />.
/// </summary>
public static class ModelBoneCatalogSerializer
{
    /// <summary>
    ///     The most a snapshot may inflate to. Measured on 2026-12-22: the largest bone snapshot of a
    ///     large mod inflates to 4.4 MB, the game's to 1.4 MB. The cap is four times the largest, rounded
    ///     up.
    /// </summary>
    public const int InflatedCap = 32 * 1024 * 1024;

    public static byte[] Serialize(ModelBoneCatalogSnapshot snapshot)
    {
        var msgpack = MessagePackSerializer.Serialize(snapshot);
        using var ms = new MemoryStream();
        using (var gz = new GZipStream(ms, CompressionLevel.Optimal))
        {
            gz.Write(msgpack);
        }

        return ms.ToArray();
    }

    /// <summary>
    ///     Returns the snapshot, or <see langword="null" /> when it cannot be read or was written
    ///     by a different extractor version. A miss is never an error - it just means re-extract. The file
    ///     lies in the project's folder, so it is read as untrusted: see <see cref="UntrustedSnapshot" />.
    /// </summary>
    /// <exception cref="SnapshotTooLargeException">
    ///     The file inflates past <paramref name="cap" />; <c>ModelBoneCatalogCache</c> logs it as a warning.
    /// </exception>
    public static ModelBoneCatalogSnapshot? Deserialize(byte[] data, int cap = InflatedCap)
    {
        try
        {
            var snapshot = UntrustedSnapshot.Read<ModelBoneCatalogSnapshot>(data, cap);
            return snapshot.SchemaVersion != ModelBoneCatalogSnapshot.CurrentSchemaVersion ? null : snapshot;
        }
        catch (Exception ex) when (ex is not SnapshotTooLargeException)
        {
            // A damaged snapshot is a miss: ModelBoneCatalogCache logs it with its path and reads the models again.
            return null;
        }
    }
}
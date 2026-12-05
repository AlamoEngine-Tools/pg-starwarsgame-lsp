// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Server.Preview;

/// <summary>
///     An asset's bytes offered on the transfer channel, undecoded, for a webview to decode: what a texture
///     (#498) and a sound (#499) are served as. The location is the resolver's; this reads it and offers it.
/// </summary>
internal sealed class PreviewAssetOffer(
    IPreviewAssetFingerprints fingerprints,
    IFileHelper fileHelper,
    IPreviewTransferChannel transfers,
    ILogger logger)
{
    /// <summary>
    ///     The asset at <paramref name="location" /> offered in <paramref name="format" />: its transfer and
    ///     version, the version alone where it is still <paramref name="have" />, or null where its bytes could
    ///     not be read or offered.
    /// </summary>
    public Offered? Offer(string name, GameAssetLocation location, string format, string? have)
    {
        // The version is the hash of the file's bytes. A loose file is read for it ONCE: after
        // that its stamp answers, until the stamp moves or the watcher reports the file - a file
        // written over with the same length and write time has the stamp of the one it replaced.
        // An archive entry has no stamp and is read every time.
        var identity = fingerprints.Identify(location);
        if (identity is null)
            return null;

        // The client's copy stands: nothing is offered, so nothing is held or sent.
        if (identity.Hash == have)
            return new Offered(null, identity.Hash);

        try
        {
            // A loose file is streamed from disk when the client collects it, so its bytes are not
            // held here in between. It is the modder's own file and stays theirs while it is read:
            // opened so that it can be written, replaced or deleted under the reader. What the
            // client gets of a file changed mid-read is replaced by the refresh that change causes.
            if (LooseFile(location) is { } file)
                return new Offered(
                    transfers.Offer(format, file.Length, () => fileHelper.FileSystem.File.Open(file.Path,
                        FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)),
                    identity.Hash);

            // An archive entry has no file to stream, so its bytes are held until they are collected.
            var bytes = identity.Bytes();
            return bytes is null
                ? null
                : new Offered(transfers.Offer(format, bytes.LongLength, () => new MemoryStream(bytes, false)),
                    identity.Hash);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // The transfer channel could not be opened, so there is nowhere to collect it from.
            logger.LogWarning(e, "Asset {Asset} could not be offered on the transfer channel", name);
            return null;
        }
    }

    /// <summary>The file a location names and its length, or null for an archive entry or a file that is not there.</summary>
    private (string Path, long Length)? LooseFile(GameAssetLocation location)
    {
        if (!location.IsFile)
            return null;

        try
        {
            var info = fileHelper.FileSystem.FileInfo.New(location.ResolvedPath);
            return info.Exists ? (location.ResolvedPath, info.Length) : null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException
                                      or NotSupportedException)
        {
            return null;
        }
    }

    /// <summary>What was offered: the transfer, or none where the client's copy stands; and the version.</summary>
    public sealed record Offered(PreviewTransfer? Transfer, string Version);
}
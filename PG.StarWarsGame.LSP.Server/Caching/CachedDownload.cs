// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Caching;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.Status;

namespace PG.StarWarsGame.LSP.Server.Caching;

/// <summary>
///     A file from the web, kept in a cache every server on the machine shares once it reads: the download
///     when it reads, else the cached copy when that reads, else nothing. The baseline and its icon pack are
///     fetched so.
/// </summary>
internal sealed class CachedDownload(
    HttpClient http,
    IFileHelper fileHelper,
    ICrossProcessLock processLock,
    ILogger logger)
{
    /// <param name="url">Where the file is downloaded from. Its last segment names the cached copy.</param>
    /// <param name="cacheDir">The shared folder the cached copy is kept in.</param>
    /// <param name="read">The file's value, or null when it does not read: stale, or of another format.</param>
    /// <param name="what">What the file is, for the log.</param>
    /// <param name="failedDownload">How loud a failed download is: an icon pack may be missing on purpose.</param>
    /// <param name="ct">Cancels the download and the read of the cached copy.</param>
    public async Task<(T Value, StatusAssetSource Source)?> FetchAsync<T>(string url, string cacheDir,
        Func<byte[], T?> read, string what, LogLevel failedDownload, CancellationToken ct) where T : class
    {
        var fs = fileHelper.FileSystem;
        var cacheFile = fs.Path.Combine(cacheDir, fs.Path.GetFileName(url));

        try
        {
            var bytes = await http.GetByteArrayAsync(url, ct);
            if (read(bytes) is { } value)
            {
                // Only kept once it reads, so a stale or broken download never replaces a good copy the
                // fallback below could still use. Atomic and under the lock: the cache is the machine's.
                using (processLock.Acquire(cacheDir))
                {
                    AtomicFile.WriteAllBytes(fs, cacheFile, bytes);
                }

                return (value, StatusAssetSource.Network);
            }

            logger.LogWarning("Downloaded {What} from '{Url}' is stale or incompatible; trying cache", what, url);
        }
        catch (Exception ex)
        {
            logger.Log(failedDownload, ex, "Failed to download {What} from '{Url}'; trying cache", what, url);
        }

        if (!fs.File.Exists(cacheFile))
            return null;

        try
        {
            if (read(await fs.File.ReadAllBytesAsync(cacheFile, ct)) is { } cached)
                return (cached, StatusAssetSource.Cache);
            logger.LogWarning("Cached {What} at '{Path}' is stale or incompatible", what, cacheFile);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Failed to load cached {What} from '{Path}'", what, cacheFile);
        }

        return null;
    }
}
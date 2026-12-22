// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.Status;

namespace PG.StarWarsGame.LSP.Server.Caching;

/// <summary>
///     A file from the web, kept in a cache every server on the machine shares once it reads. The baseline
///     and its icon pack are fetched so.
///     <para>
///         A file of a release never changes, so its copy is read without a request, and the download runs
///         only when there is no copy that reads. Any other address - the default branch, one a setting
///         names - is downloaded first, and its copy is what is left when the download fails.
///     </para>
/// </summary>
internal sealed class CachedDownload(
    HttpClient http,
    IFileHelper fileHelper,
    ICrossProcessLock processLock,
    ILogger logger)
{
    /// <param name="url">Where the file is downloaded from.</param>
    /// <param name="release">The tag of the release the address belongs to, or null for any other address.</param>
    /// <param name="cacheDir">The shared folder the cached copy is kept in.</param>
    /// <param name="read">The file's value, or null when it does not read: stale, or of another format.</param>
    /// <param name="what">What the file is, for the log.</param>
    /// <param name="failedDownload">How loud a failed download is: an icon pack may be missing on purpose.</param>
    /// <param name="ct">Cancels the download and the read of the cached copy.</param>
    public async Task<(T Value, StatusAssetSource Source)?> FetchAsync<T>(string url, string? release, string cacheDir,
        Func<byte[], T?> read, string what, LogLevel failedDownload, CancellationToken ct) where T : class
    {
        var fs = fileHelper.FileSystem;
        var cacheFile = fs.Path.Combine(cacheDir, DownloadCacheFile.NameFor(url, release));
        // Where versions before the keyed names kept the copy. Still read when nothing else is left, so
        // the first start after an update does not need the network, and removed once a keyed copy exists.
        var earlierFile = fs.Path.Combine(cacheDir, DownloadCacheFile.UnkeyedNameFor(url));

        if (release is not null && await ReadCopyAsync(cacheFile, read, what, ct) is { } kept)
            return (kept, StatusAssetSource.Cache);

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
                    RemoveEarlierCopy(earlierFile);
                }

                return (value, StatusAssetSource.Network);
            }

            logger.LogWarning("Downloaded {What} from '{Url}' is stale or incompatible; trying cache", what, url);
        }
        catch (Exception ex)
        {
            logger.Log(failedDownload, ex, "Failed to download {What} from '{Url}'; trying cache", what, url);
        }

        // A release's copy was tried before the download.
        if (release is null && await ReadCopyAsync(cacheFile, read, what, ct) is { } cached)
            return (cached, StatusAssetSource.Cache);

        return await ReadCopyAsync(earlierFile, read, what, ct) is { } earlier
            ? (earlier, StatusAssetSource.Cache)
            : null;
    }

    /// <summary>The value of a cached copy, or null when there is none or it does not read.</summary>
    private async Task<T?> ReadCopyAsync<T>(string file, Func<byte[], T?> read, string what, CancellationToken ct)
        where T : class
    {
        var fs = fileHelper.FileSystem;
        if (!fs.File.Exists(file))
            return null;

        try
        {
            if (read(await fs.File.ReadAllBytesAsync(file, ct)) is { } cached)
                return cached;
            logger.LogWarning("Cached {What} at '{Path}' is stale or incompatible", what, file);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Failed to load cached {What} from '{Path}'", what, file);
        }

        return null;
    }

    private void RemoveEarlierCopy(string earlierFile)
    {
        var fs = fileHelper.FileSystem;
        if (!fs.File.Exists(earlierFile))
            return;

        try
        {
            fs.File.Delete(earlierFile);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // An older server may be reading it right now; the next successful download tries again.
            logger.LogDebug(ex, "Could not remove the earlier cached copy '{Path}'", earlierFile);
        }
    }
}
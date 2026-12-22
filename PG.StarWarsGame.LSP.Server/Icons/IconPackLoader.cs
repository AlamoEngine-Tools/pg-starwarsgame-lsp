// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Assets.Serialization;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.Caching;
using PG.StarWarsGame.LSP.Server.Status;

namespace PG.StarWarsGame.LSP.Server.Icons;

/// <summary>
///     Fetches the icon sidecar that sits beside whichever baseline the server is configured to use.
/// </summary>
/// <remarks>
///     <para>
///         Deliberately mirrors <see cref="BaselineLoader" />'s source handling - local path or HTTP
///         with an on-disk cache - because the sidecar has to follow its baseline wherever that comes
///         from. It is a SEPARATE fetch rather than part of the baseline load so that the ~3 MB of
///         PNGs is only paid for by sessions that actually open a preview.
///     </para>
///     <para>
///         Absence is entirely normal, not an error: baselines published before icon baking existed
///         have no sidecar at all. Every failure path returns <see cref="IconPack.Empty" />, which
///         degrades previews to the embedded placeholder rather than failing the request.
///     </para>
/// </remarks>
public sealed class IconPackLoader
{
    private readonly CachedDownload _download;
    private readonly IFileHelper _fileHelper;
    private readonly BaselineLocationResolver _locations;
    private readonly ILogger<IconPackLoader> _logger;
    private readonly ServerStatusRecorder _status;

    public IconPackLoader(HttpClient httpClient, BaselineLocationResolver locations, IFileHelper fileHelper,
        ILogger<IconPackLoader> logger, ServerStatusRecorder status, ICrossProcessLock processLock)
    {
        _download = new CachedDownload(httpClient, fileHelper, processLock, logger);
        _locations = locations;
        _fileHelper = fileHelper;
        _logger = logger;
        _status = status;
    }

    private static string CacheDir => BaselineLocationResolver.CacheDir;

    public async Task<IconPack> LoadAsync(BaselineSourceConfig config, CancellationToken ct)
    {
        var (pack, source) = await (config.Type switch
        {
            BaselineSourceType.Local => LoadLocalAsync(config.LocalFile(_fileHelper.FileSystem), ct),
            BaselineSourceType.Http => LoadHttpAsync(config, ct),
            _ => Task.FromResult((IconPack.Empty, StatusAssetSource.Empty))
        });

        _status.RecordIconPack(source);
        return pack;
    }

    private async Task<(IconPack, StatusAssetSource)> LoadLocalAsync(string? baselinePath, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(baselinePath))
            return (IconPack.Empty, StatusAssetSource.Empty);

        var path = IconPackSerializer.SidecarPathFor(baselinePath);
        if (!_fileHelper.FileSystem.File.Exists(path))
            return (IconPack.Empty, StatusAssetSource.Empty);

        try
        {
            var pack = IconPackSerializer.Deserialize(
                await _fileHelper.FileSystem.File.ReadAllBytesAsync(path, ct));
            if (pack is not null)
                return (pack, StatusAssetSource.Local);

            _logger.LogWarning("Icon pack at '{Path}' is stale or incompatible; previews will use " +
                               "the built-in placeholder.", path);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to load icon pack from '{Path}'", path);
        }

        return (IconPack.Empty, StatusAssetSource.Empty);
    }

    private async Task<(IconPack, StatusAssetSource)> LoadHttpAsync(BaselineSourceConfig config, CancellationToken ct)
    {
        // Beside the baseline, at the same release tag the baseline loader resolved - one lookup
        // serves both.
        var location = await _locations.ResolveAsync(config, ct);
        var url = IconPackSerializer.SidecarPathFor(location.Url);

        // A failed download includes the 404 for a baseline published without a sidecar - expected, not
        // alarming, so it is logged quietly.
        return await _download.FetchAsync(url, location.Tag, CacheDir, IconPackSerializer.Deserialize, "icon pack",
                   LogLevel.Debug, ct)
               ?? (IconPack.Empty, StatusAssetSource.Empty);
    }
}
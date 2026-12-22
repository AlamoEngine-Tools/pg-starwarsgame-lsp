// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Assets.Serialization;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.Caching;
using PG.StarWarsGame.LSP.Server.Status;

namespace PG.StarWarsGame.LSP.Server;

public sealed class BaselineLoader
{
    private readonly CachedDownload _download;
    private readonly IFileHelper _fileHelper;
    private readonly BaselineLocationResolver _locations;
    private readonly ILogger<BaselineLoader> _logger;
    private readonly ServerStatusRecorder _status;

    public BaselineLoader(HttpClient httpClient, BaselineLocationResolver locations, IFileHelper fileHelper,
        ILogger<BaselineLoader> logger, ServerStatusRecorder status, ICrossProcessLock processLock)
    {
        _download = new CachedDownload(httpClient, fileHelper, processLock, logger);
        _locations = locations;
        _fileHelper = fileHelper;
        _logger = logger;
        _status = status;
    }

    private static string CacheDir => BaselineLocationResolver.CacheDir;

    public async Task<BaselineIndex> LoadAsync(BaselineSourceConfig config, CancellationToken ct)
    {
        // Named in the log because one setting serves every project of a window: which file each
        // game's server read is the first thing to check when the wrong objects count as the game's (#288).
        if (config.Type == BaselineSourceType.Local)
            _logger.LogInformation("Local baseline file: {Path}", config.LocalFile(_fileHelper.FileSystem) ?? "<none>");

        var (baseline, source) = await (config.Type switch
        {
            BaselineSourceType.Local => LoadLocalAsync(config.LocalFile(_fileHelper.FileSystem), ct),
            BaselineSourceType.Http => LoadHttpAsync(config, ct),
            _ => Task.FromResult((BaselineIndex.Empty, StatusAssetSource.Empty))
        });

        _status.RecordBaseline(source);

        WarnIfWithoutBehaviors(baseline);
        return baseline;
    }

    /// <summary>
    ///     Says so, once, when the loaded baseline predates behaviour tokens. It still loads - the
    ///     key is additive - but every shipped object then answers "no behaviours", so anything
    ///     asking what an object IS gets nothing back for the whole base game. That reads as a
    ///     feature quietly doing nothing, which is worth a line in the log.
    /// </summary>
    private void WarnIfWithoutBehaviors(BaselineIndex baseline)
    {
        if (baseline.Symbols.IsEmpty) return;
        if (baseline.AllSymbols.Any(s => s.Behaviors is { Length: > 0 })) return;

        _logger.LogWarning(
            "Baseline holds {Count} symbol(s) but no behaviours - it predates behaviour indexing, so no " +
            "shipped object can be matched by kind; rebuild it with the BaselineBuilder to restore that",
            baseline.SymbolCount);
    }

    private async Task<(BaselineIndex, StatusAssetSource)> LoadLocalAsync(string? path, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(path))
            return (BaselineIndex.Empty, StatusAssetSource.Empty);

        try
        {
            var bytes = await _fileHelper.FileSystem.File.ReadAllBytesAsync(path, ct);
            var baseline = BaselineSerializer.Deserialize(bytes);
            if (baseline is not null)
                return (baseline, StatusAssetSource.Local);
            _logger.LogWarning("Baseline at '{Path}' is stale or incompatible; using empty baseline", path);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to load local baseline from '{Path}'", path);
        }

        return (BaselineIndex.Empty, StatusAssetSource.Empty);
    }

    private async Task<(BaselineIndex, StatusAssetSource)> LoadHttpAsync(BaselineSourceConfig config,
        CancellationToken ct)
    {
        // The newest release this server reads, unless the configuration names a URL outright.
        // Resolved before the cache lookup rather than inside the try: a cancelled start is not
        // a download failure to fall back from.
        var location = await _locations.ResolveAsync(config, ct);
        var url = location.Url;
        if (location.Tag is { } tag)
            _logger.LogInformation("Baseline release {Tag} of {Repository} resolved", tag, config.Repository);

        return await _download.FetchAsync(url, location.Tag, CacheDir, BaselineSerializer.Deserialize, "baseline",
                   LogLevel.Warning, ct)
               ?? (BaselineIndex.Empty, StatusAssetSource.Empty);
    }
}
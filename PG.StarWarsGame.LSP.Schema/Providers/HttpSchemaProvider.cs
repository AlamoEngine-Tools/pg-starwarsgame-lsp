// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Schema.Cache;
using PG.StarWarsGame.LSP.Schema.Versioning;
using PG.StarWarsGame.LSP.Schema.Yaml;

namespace PG.StarWarsGame.LSP.Schema.Providers;

/// <summary>
///     Loads the schema from a remote HTTP source (e.g. raw GitHub).
///     Fetches _index.json first, then each listed YAML file.
///     Downloaded files are persisted to a local cache; the cache is validated by a SHA-256
///     checksum of the manifest plus all downloaded YAML file contents. For a release tag the
///     cache is labelled with the tag, and a cache already holding it loads with no request.
/// </summary>
public sealed class HttpSchemaProvider : SchemaIndexProviderBase, IVersionedSchemaProvider
{
    /// <summary>
    ///     How many schema files are fetched at once when the cache holds none: about 180 of them,
    ///     which one after another each waited for the one before it.
    /// </summary>
    private const int FetchesAtOnce = 8;

    private readonly string _baseUrl;
    private readonly SchemaHttpCache _cache;
    private readonly HttpClient _http;
    private readonly ILogger<HttpSchemaProvider> _logger;

    private readonly TaskCompletionSource _readyTcs =
        new(TaskCreationOptions.RunContinuationsAsynchronously);

    private readonly string? _releaseTag;

    /// <param name="http">The client the schema files are fetched with.</param>
    /// <param name="baseUrl">The URL the schema files are fetched under.</param>
    /// <param name="cache">The on-disk cache the fetched files are kept in.</param>
    /// <param name="logger">Where the provider logs.</param>
    /// <param name="releaseTag">
    ///     The schema release <paramref name="baseUrl" /> points into, or null for a branch or an
    ///     explicit URL. A cache already holding this tag loads with no request at all.
    /// </param>
    public HttpSchemaProvider(HttpClient http, string baseUrl, SchemaHttpCache cache,
        ILogger<HttpSchemaProvider> logger, string? releaseTag = null)
    {
        _http = http;
        _baseUrl = baseUrl.TrimEnd('/') + '/';
        _cache = cache;
        _logger = logger;
        _releaseTag = releaseTag;
    }

    /// <summary>Completes when the schema has loaded, from the cache or from the network.</summary>
    public Task ReadyAsync => _readyTcs.Task;

    /// <summary>
    ///     Whether the last load was served from the local cache (true) or rebuilt from the network
    ///     (false). Null until a load got as far as either.
    /// </summary>
    public bool? LastLoadFromCache { get; private set; }

    /// <inheritdoc />
    public SchemaVersionCheck? LastVersionCheck { get; private set; }

    public async Task LoadAsync(CancellationToken ct = default)
    {
        try
        {
            if (TryLoadCachedRelease())
                return;

            _logger.LogInformation("Fetching schema manifest from {BaseUrl}", _baseUrl);
            var indexJson = await _http.GetStringAsync(_baseUrl + "_index.json", ct);
            var manifest = SchemaManifest.Parse(indexJson);
            if (manifest is null) return;

            // Gate on the manifest alone, before a single YAML file is fetched: an unusable schema
            // costs one request instead of ~180, and nothing partially-loaded can reach the index.
            if (!PassesGate(manifest))
                return;

            if (_cache.TryLoad(manifest, _logger, out var cached))
            {
                _logger.LogInformation("Schema loaded from local cache");
                _cache.RecordRelease(indexJson, _releaseTag);
                LastLoadFromCache = true;
                Publish(cached);
                _readyTcs.TrySetResult();
                return;
            }

            LastLoadFromCache = false;
            await FetchAndBuildAsync(manifest, indexJson, ct);
        }
        catch
        {
            // Always signal ReadyAsync so any awaiter (e.g. a caller awaiting the initial
            // load) is released rather than blocking when the HTTP fetch fails.
            _readyTcs.TrySetResult();
            throw;
        }
    }

    /// <summary>
    ///     Loads the release named by the tag straight from disk when the cache holds that tag. The
    ///     gate still runs on the cached manifest. False means the network path has to run.
    /// </summary>
    private bool TryLoadCachedRelease()
    {
        if (_releaseTag is null || !string.Equals(_cache.CachedTag, _releaseTag, StringComparison.Ordinal))
            return false;
        if (!_cache.TryLoadIndexJson(out var indexJson) || SchemaManifest.Parse(indexJson) is not { } manifest)
            return false;

        if (!PassesGate(manifest))
            return true;

        if (!_cache.TryLoad(manifest, _logger, out var cached))
            return false;

        _logger.LogInformation("Schema release {Tag} loaded from local cache", _releaseTag);
        LastLoadFromCache = true;
        Publish(cached);
        _readyTcs.TrySetResult();
        return true;
    }

    /// <summary>Runs the version gate; on a refusal releases <see cref="ReadyAsync" /> and returns false.</summary>
    private bool PassesGate(SchemaManifest manifest)
    {
        LastVersionCheck = SchemaVersionGate.Check(manifest.SchemaVersion);
        LastVersionCheck.WriteTo(_logger);
        if (LastVersionCheck.CanLoad) return true;

        _readyTcs.TrySetResult();
        return false;
    }

    /// <summary>
    ///     Fetches every listed file, builds the index from them and keeps them in the cache. The files
    ///     are fetched <see cref="FetchesAtOnce" /> at a time and kept in
    ///     <see cref="SchemaManifest.ListedFiles" /> order, the order the cache hashes them in when the
    ///     manifest carries no hash of its own.
    /// </summary>
    private async Task FetchAndBuildAsync(SchemaManifest manifest, string indexJson, CancellationToken ct)
    {
        _logger.LogDebug(
            "Building schema index: {TagFileCount} tag files, {TypeFileCount} type files, {EnumFileCount} enum files",
            manifest.Tags.Count, manifest.Types.Count, manifest.Enums.Count);

        var paths = manifest.ListedFiles().ToList();
        var contents = new string[paths.Count];
        await Parallel.ForEachAsync(
            Enumerable.Range(0, paths.Count),
            new ParallelOptions { MaxDegreeOfParallelism = FetchesAtOnce, CancellationToken = ct },
            async (i, token) => contents[i] = await _http.GetStringAsync(_baseUrl + paths[i], token));

        var fetchedFiles = new List<(string relativePath, string content)>(paths.Count);
        var byPath = new Dictionary<string, string>(StringComparer.Ordinal);
        for (var i = 0; i < paths.Count; i++)
        {
            fetchedFiles.Add((paths[i], contents[i]));
            byPath[paths[i]] = contents[i];
        }

        Publish(SchemaBuilder.Build(manifest, path => byPath[path], _logger));
        _readyTcs.TrySetResult();

        _cache.Update(indexJson, fetchedFiles, manifest.BaselineHash, _releaseTag);

        _logger.LogInformation(
            "Schema index built: {TagCount} tags, {TypeCount} types, {KindCount} kinds, {EnumCount} enums",
            Current.AllTags.Count, Current.AllObjectTypes.Count, Current.AllKinds.Count, Current.AllEnums.Count);
    }
}
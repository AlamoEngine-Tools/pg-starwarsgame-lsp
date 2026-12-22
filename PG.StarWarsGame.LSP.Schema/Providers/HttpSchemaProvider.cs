// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.Json;
using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Schema.Cache;
using PG.StarWarsGame.LSP.Schema.Versioning;
using PG.StarWarsGame.LSP.Schema.Yaml;

namespace PG.StarWarsGame.LSP.Schema.Providers;

/// <summary>
///     Loads the schema from a remote HTTP source (e.g. raw GitHub).
///     Fetches _index.json first, then each listed YAML file.
///     A download whose bytes do not hash to the manifest's <c>baselineHash</c> is refused. Downloaded
///     files are kept in the source's cache folder, byte for byte, and hashed again on every load. A
///     release's folder is labelled with its tag, and a folder already holding it loads with no request.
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

    /// <param name="http">The client the schema files are fetched with.</param>
    /// <param name="baseUrl">The URL the schema files are fetched under.</param>
    /// <param name="cache">
    ///     The on-disk cache of this source, from <see cref="SchemaCacheStore.For" />. Its
    ///     <see cref="SchemaHttpCache.Tag" /> is the release <paramref name="baseUrl" /> points into, or
    ///     null for a branch or an explicit URL; a cache already holding its tag loads with no request at
    ///     all.
    /// </param>
    /// <param name="logger">Where the provider logs.</param>
    public HttpSchemaProvider(HttpClient http, string baseUrl, SchemaHttpCache cache,
        ILogger<HttpSchemaProvider> logger)
    {
        _http = http;
        _baseUrl = baseUrl.TrimEnd('/') + '/';
        _cache = cache;
        _logger = logger;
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
            if (ReadManifest(indexJson) is not { } manifest)
                return;

            // Gate on the manifest alone, before a single YAML file is fetched: an unusable schema
            // costs one request instead of ~180, and nothing partially-loaded can reach the index.
            if (!PassesGate(manifest))
                return;

            if (_cache.TryLoad(manifest, _logger, out var cached))
            {
                _logger.LogInformation("Schema loaded from local cache");
                _cache.RecordRelease(indexJson);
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
    ///     Loads a release straight from disk when its cache folder holds it whole. The gate still runs
    ///     on the cached manifest. False means the network path has to run: for a source that is no
    ///     release, a folder that is not whole, or a cached manifest that can no longer be read.
    /// </summary>
    private bool TryLoadCachedRelease()
    {
        if (_cache.Tag is null || !string.Equals(_cache.CachedTag, _cache.Tag, StringComparison.Ordinal))
            return false;
        if (!_cache.TryLoadIndexJson(out var indexJson))
            return false;

        SchemaManifest? manifest;
        try
        {
            manifest = SchemaManifest.Parse(indexJson);
        }
        catch (JsonException ex)
        {
            _logger.LogWarning(ex, "Cached schema manifest of {Tag} refused; fetching the release again", _cache.Tag);
            return false;
        }

        if (manifest is null)
            return false;

        if (!PassesGate(manifest))
            return true;

        if (!_cache.TryLoad(manifest, _logger, out var cached))
            return false;

        _logger.LogInformation("Schema release {Tag} loaded from local cache", _cache.Tag);
        LastLoadFromCache = true;
        Publish(cached);
        _readyTcs.TrySetResult();
        return true;
    }

    /// <summary>
    ///     Reads the fetched manifest. One that is no manifest, or that lists a file its folder cannot
    ///     hold, is refused as unreadable: nothing it names is fetched, and null is returned.
    /// </summary>
    private SchemaManifest? ReadManifest(string indexJson)
    {
        try
        {
            if (SchemaManifest.Parse(indexJson) is { } manifest)
                return manifest;
            _logger.LogError("Schema manifest at {BaseUrl} is empty", _baseUrl);
        }
        catch (JsonException ex)
        {
            _logger.LogError(ex, "Schema manifest at {BaseUrl} refused", _baseUrl);
        }

        Refuse(SchemaVersionCompatibility.ManifestUnreadable, null);
        return null;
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

    /// <summary>Records why nothing is loaded, writes it to the log and releases <see cref="ReadyAsync" />.</summary>
    private void Refuse(SchemaVersionCompatibility why, string? declaredVersion)
    {
        LastVersionCheck = new SchemaVersionCheck(why, declaredVersion, SchemaVersionGate.SupportedRange);
        LastVersionCheck.WriteTo(_logger);
        _readyTcs.TrySetResult();
    }

    /// <summary>
    ///     Fetches every listed file as bytes, checks them against the manifest's hash, builds the index
    ///     from them and keeps them in the cache. The files are fetched <see cref="FetchesAtOnce" /> at a
    ///     time and kept in <see cref="SchemaManifest.ListedFiles" /> order, the order the hash covers.
    /// </summary>
    private async Task FetchAndBuildAsync(SchemaManifest manifest, string indexJson, CancellationToken ct)
    {
        _logger.LogDebug(
            "Building schema index: {TagFileCount} tag files, {TypeFileCount} type files, {EnumFileCount} enum files",
            manifest.Tags.Count, manifest.Types.Count, manifest.Enums.Count);

        var paths = manifest.ListedFiles().ToList();
        var contents = new byte[paths.Count][];
        await Parallel.ForEachAsync(
            Enumerable.Range(0, paths.Count),
            new ParallelOptions { MaxDegreeOfParallelism = FetchesAtOnce, CancellationToken = ct },
            async (i, token) => contents[i] = await _http.GetByteArrayAsync(_baseUrl + paths[i], token));

        // Files that do not hash to what their manifest declares are another state of the source than
        // the manifest, or a download that was cut short. Either way they are not the schema the
        // manifest describes, so nothing of them is loaded or kept.
        var downloaded = SchemaContent.Hash(contents);
        if (manifest.BaselineHash is { } declared
            && !string.Equals(declared, downloaded, StringComparison.OrdinalIgnoreCase))
        {
            _logger.LogError(
                "Schema files from {BaseUrl} do not match the manifest's hash: declared {Declared}, downloaded {Downloaded}",
                _baseUrl, declared, downloaded);
            Refuse(SchemaVersionCompatibility.ContentMismatch, manifest.SchemaVersion);
            return;
        }

        var fetchedFiles = new List<(string relativePath, byte[] content)>(paths.Count);
        var byPath = new Dictionary<string, byte[]>(StringComparer.Ordinal);
        for (var i = 0; i < paths.Count; i++)
        {
            fetchedFiles.Add((paths[i], contents[i]));
            byPath[paths[i]] = contents[i];
        }

        Publish(SchemaBuilder.Build(manifest, path => SchemaContent.Text(byPath[path]), _logger));
        _readyTcs.TrySetResult();

        _cache.Update(indexJson, fetchedFiles);

        _logger.LogInformation(
            "Schema index built: {TagCount} tags, {TypeCount} types, {KindCount} kinds, {EnumCount} enums",
            Current.AllTags.Count, Current.AllObjectTypes.Count, Current.AllKinds.Count, Current.AllEnums.Count);
    }
}

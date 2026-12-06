// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Schema;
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
    private static readonly JsonSerializerOptions ManifestJsonOptions = new() { PropertyNameCaseInsensitive = true };
    private readonly string _baseUrl;
    private readonly SchemaHttpCache _cache;
    private readonly Dictionary<string, string> _etags = new();
    private readonly HttpClient _http;
    private readonly ILogger<HttpSchemaProvider> _logger;

    private readonly Dictionary<string, IReadOnlyList<RawTagDefinition>> _rawTagFallbacks =
        new(StringComparer.OrdinalIgnoreCase);

    private readonly TaskCompletionSource _readyTcs =
        new(TaskCreationOptions.RunContinuationsAsynchronously);

    private readonly string? _releaseTag;

    private IReadOnlyList<RawEnumDefinition> _rawEnumFallbacks = [];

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
            var manifest = ParseManifest(indexJson);
            if (manifest is null) return;

            // Gate on the manifest alone, before a single YAML file is fetched: an unusable schema
            // costs one request instead of ~180, and nothing partially-loaded can reach the index.
            if (!PassesGate(manifest))
                return;

            if (_cache.TryLoad(indexJson, manifest, out var cached))
            {
                _logger.LogInformation("Schema loaded from local cache");
                _cache.RecordRelease(indexJson, _releaseTag);
                LastLoadFromCache = true;
                Publish(cached);
                _readyTcs.TrySetResult();
                return;
            }

            LastLoadFromCache = false;
            await BuildIndexAsync(manifest, indexJson, ct);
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
        if (!_cache.TryLoadIndexJson(out var indexJson) || ParseManifest(indexJson) is not { } manifest)
            return false;

        if (!PassesGate(manifest))
            return true;

        if (!_cache.TryLoad(indexJson, manifest, out var cached))
            return false;

        _logger.LogInformation("Schema release {Tag} loaded from local cache", _releaseTag);
        LastLoadFromCache = true;
        Publish(cached);
        _readyTcs.TrySetResult();
        return true;
    }

    private static SchemaManifest? ParseManifest(string indexJson)
    {
        return JsonSerializer.Deserialize<SchemaManifest>(indexJson, ManifestJsonOptions);
    }

    /// <summary>Runs the version gate; on a refusal releases <see cref="ReadyAsync" /> and returns false.</summary>
    private bool PassesGate(SchemaManifest manifest)
    {
        LastVersionCheck = SchemaVersionGate.Check(manifest.SchemaVersion);
        if (!LastVersionCheck.CanLoad)
        {
            _logger.LogError("Schema rejected: {Message}", LastVersionCheck.Message);
            _readyTcs.TrySetResult();
            return false;
        }

        if (LastVersionCheck.Message.Length > 0)
            _logger.LogWarning("{Message}", LastVersionCheck.Message);
        return true;
    }

    private async Task BuildIndexAsync(SchemaManifest manifest, string indexJson, CancellationToken ct)
    {
        _logger.LogDebug(
            "Building schema index: {TagFileCount} tag files, {TypeFileCount} type files, {EnumFileCount} enum files",
            manifest.Tags.Count, manifest.Types.Count, manifest.Enums.Count);

        var tagsByType = new List<(string, IReadOnlyList<RawTagDefinition>)>();
        var types = new List<GameObjectTypeDefinition>();
        var enums = new List<RawEnumDefinition>();
        var hardcodedSets = new List<HardcodedReferenceSet>();
        var metafiles = new List<MetafileDefinition>();
        var scannedDirectories = new List<ScannedDirectoryDefinition>();
        var kinds = new List<ObjectKindDefinition>();
        var fetchedFiles = new List<(string relativePath, string content)>();

        foreach (var path in manifest.Tags)
        {
            var typeName = Path.GetFileNameWithoutExtension(path);
            var (parsed, raw) = await FetchYamlAsync(path, yaml => YamlSchemaParser.ParseTagFile(yaml), ct);
            if (parsed is null)
            {
                _rawTagFallbacks.TryGetValue(typeName, out var fallback);
                if (fallback is null || fallback.Count == 0)
                    _logger.LogWarning(
                        "304 Not Modified for '{Path}' but no prior schema in memory - treating as empty", path);
                tagsByType.Add((typeName, fallback ?? []));
            }
            else
            {
                tagsByType.Add((typeName, parsed));
            }

            if (raw is not null)
                fetchedFiles.Add((path, raw));
        }

        foreach (var path in manifest.Types)
        {
            var (parsed, raw) = await FetchYamlAsync(path, YamlSchemaParser.ParseTypeFile, ct);
            if (parsed is null)
            {
                var fallback = Current.AllObjectTypes;
                if (fallback.Count == 0)
                    _logger.LogWarning(
                        "304 Not Modified for '{Path}' but no prior schema in memory - treating as empty", path);
                types.AddRange(fallback);
            }
            else
            {
                types.AddRange(parsed);
            }

            if (raw is not null)
                fetchedFiles.Add((path, raw));
        }

        foreach (var path in manifest.Kinds)
        {
            var (parsed, raw) = await FetchYamlAsync(path, YamlSchemaParser.ParseKindFile, ct);
            if (parsed is null)
                kinds.AddRange(Current.AllKinds);
            else
                kinds.AddRange(parsed);

            if (raw is not null)
                fetchedFiles.Add((path, raw));
        }

        foreach (var path in manifest.Enums)
        {
            var (parsed, raw) = await FetchYamlAsync<RawEnumDefinition>(
                path, yaml => [YamlSchemaParser.ParseEnumFile(yaml)], ct);
            if (parsed is null)
            {
                if (_rawEnumFallbacks.Count == 0)
                    _logger.LogWarning(
                        "304 Not Modified for '{Path}' but no prior schema in memory - treating as empty", path);
                enums.AddRange(_rawEnumFallbacks);
            }
            else
            {
                enums.AddRange(parsed);
            }

            if (raw is not null)
                fetchedFiles.Add((path, raw));
        }

        foreach (var path in manifest.Hardcoded)
        {
            var (parsed, raw) = await FetchYamlAsync<HardcodedReferenceSet>(
                path, yaml => [YamlSchemaParser.ParseHardcodedSetFile(yaml)], ct);
            if (parsed is null)
            {
                var fallback = Current.AllHardcodedSets;
                if (fallback.Count == 0)
                    _logger.LogWarning(
                        "304 Not Modified for '{Path}' but no prior schema in memory - treating as empty", path);
                hardcodedSets.AddRange(fallback);
            }
            else
            {
                hardcodedSets.AddRange(parsed);
            }

            if (raw is not null)
                fetchedFiles.Add((path, raw));
        }

        foreach (var path in manifest.Meta)
        {
            var (parsed, raw) = await FetchYamlAsync<MetafileDefinition>(
                path, yaml => [.. YamlSchemaParser.ParseMetafileFile(yaml)], ct);
            if (parsed is null)
                metafiles.AddRange(Current.AllMetafiles);
            else
                metafiles.AddRange(parsed);

            // The scanned directories live in the same file, so they come from the copy just
            // fetched rather than a second request; a fetch that failed keeps what is already held,
            // the same way the metafiles above do.
            if (raw is not null)
            {
                scannedDirectories.AddRange(YamlSchemaParser.ParseScannedDirectories(raw));
                fetchedFiles.Add((path, raw));
            }
            else
            {
                scannedDirectories.AddRange(Current.AllScannedDirectories);
            }
        }

        // Last, after the metafiles: the order the files are fetched in is the order the cache hashes
        // them in when the manifest carries no baselineHash, and the manifest's order puts them last.
        var referenceTypes = new List<ReferenceTypeDefinition>();
        foreach (var path in manifest.References)
        {
            var (parsed, raw) = await FetchYamlAsync(path, YamlSchemaParser.ParseReferenceTypeFile, ct);
            if (parsed is null)
                referenceTypes.AddRange(Current.AllReferenceTypes);
            else
                referenceTypes.AddRange(parsed);

            if (raw is not null)
                fetchedFiles.Add((path, raw));
        }

        _rawTagFallbacks.Clear();
        foreach (var (tn, tags) in tagsByType)
            _rawTagFallbacks[tn] = tags;
        _rawEnumFallbacks = [.. enums];

        Publish(new SchemaIndex(tagsByType, types, enums, hardcodedSets, metafiles, kinds, scannedDirectories,
            referenceTypes));
        _readyTcs.TrySetResult();

        _cache.Update(indexJson, fetchedFiles, manifest.BaselineHash, _releaseTag);

        _logger.LogInformation(
            "Schema index built: {TagCount} tags, {TypeCount} types, {KindCount} kinds, {EnumCount} enums, {HardcodedCount} hardcoded set(s)",
            Current.AllTags.Count, Current.AllObjectTypes.Count, Current.AllKinds.Count, Current.AllEnums.Count,
            Current.AllHardcodedSets.Count);
    }

    // Returns (parsed, rawYaml). rawYaml is null on 304 (ETag hit); parsed is null on 304 too.
    private async Task<(List<T>? parsed, string? raw)> FetchYamlAsync<T>(
        string relativePath, Func<string, List<T>> parse, CancellationToken ct)
    {
        var url = _baseUrl + relativePath;
        var request = new HttpRequestMessage(HttpMethod.Get, url);
        if (_etags.TryGetValue(url, out var etag))
            request.Headers.TryAddWithoutValidation("If-None-Match", etag);

        var response = await _http.SendAsync(request, ct);
        if (response.StatusCode == HttpStatusCode.NotModified)
            return (null, null);

        response.EnsureSuccessStatusCode();
        if (response.Headers.ETag?.Tag is { } newEtag)
            _etags[url] = newEtag;

        var yaml = await response.Content.ReadAsStringAsync(ct);
        return (parse(yaml), yaml);
    }
}
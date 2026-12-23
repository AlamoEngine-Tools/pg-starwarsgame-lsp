// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Lua;
using PG.StarWarsGame.LSP.Lua.Schema;
using PG.StarWarsGame.LSP.Schema;
using PG.StarWarsGame.LSP.Schema.Cache;
using PG.StarWarsGame.LSP.Schema.Providers;
using PG.StarWarsGame.LSP.Schema.Versioning;
using PG.StarWarsGame.LSP.Schema.Yaml;
using PG.StarWarsGame.LSP.Server.Status;

namespace PG.StarWarsGame.LSP.Server.Startup;

/// <summary>
///     First pipeline stage: selects the local or HTTP schema source from the loaded configuration,
///     configures the late-binding <see cref="SchemaProviderProxy" />, and - crucially - awaits the
///     load to completion before returning, so indexing never starts against an empty schema. The
///     Lua API schema is loaded the same way. Treated as static for the session: no hot-reload.
/// </summary>
public sealed class SchemaBootstrapper : ISchemaBootstrapper
{
    // ── the Lua stub files ───────────────────────────────────────────────────
    // The schema repository's lua/ directory holds several ---@meta files - the engine API, the
    // standard library it opens, the per-script globals - listed in lua/_files.json in load order.
    // A schema release from before that manifest existed has api.d.lua alone, so a missing
    // manifest means exactly that list.

    private const string LuaManifestName = "_files.json";
    private const string LuaApiFileName = "api.d.lua";

    /// <summary>The manifest in a source's cache folder, kept once everything it lists is there.</summary>
    private const string CachedLuaManifest = "lua/" + LuaManifestName;

    private static readonly JsonSerializerOptions LuaManifestJsonOptions = new() { PropertyNameCaseInsensitive = true };
    private readonly SchemaCacheStore _caches;
    private readonly ILspConfigurationProvider _config;
    private readonly IMessageCatalog _messages;
    private readonly IFileHelper _fileHelper;
    private readonly IFileSystem _fileSystem;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<HttpSchemaProvider> _httpLogger;
    private readonly ILogger<LocalFileSchemaProvider> _localLogger;
    private readonly SchemaLocationResolver _locations;
    private readonly ILogger<SchemaBootstrapper> _logger;
    private readonly LuaApiSchemaProxy _luaProxy;
    private readonly LuaStubLocation _luaStubs;
    private readonly IUserNotifier _notifier;
    private readonly SchemaProviderProxy _proxy;
    private readonly ServerStatusRecorder _status;

    public SchemaBootstrapper(
        ILspConfigurationProvider config,
        SchemaProviderProxy proxy,
        LuaApiSchemaProxy luaProxy,
        IFileSystem fileSystem,
        IFileHelper fileHelper,
        IHttpClientFactory httpClientFactory,
        SchemaCacheStore caches,
        SchemaLocationResolver locations,
        IUserNotifier notifier,
        ILogger<SchemaBootstrapper> logger,
        ILogger<LocalFileSchemaProvider> localLogger,
        ILogger<HttpSchemaProvider> httpLogger,
        ServerStatusRecorder status,
        // The Lua analyzer reads the stubs from the directory recorded here.
        LuaStubLocation luaStubs,
        IMessageCatalog messages)
    {
        _status = status;
        _luaStubs = luaStubs;
        _config = config;
        _messages = messages;
        _proxy = proxy;
        _luaProxy = luaProxy;
        _fileSystem = fileSystem;
        _fileHelper = fileHelper;
        _httpClientFactory = httpClientFactory;
        _caches = caches;
        _locations = locations;
        _notifier = notifier;
        _logger = logger;
        _localLogger = localLogger;
        _httpLogger = httpLogger;
    }

    public async Task LoadAsync(CancellationToken ct)
    {
        _logger.LogInformation("Loading schema started.");
        var src = _config.Current.SchemaSource;
        var isLocal = src.Type == SchemaSourceType.Local && !string.IsNullOrWhiteSpace(src.LocalPath);

        ISchemaProvider realProvider;
        SchemaLocation? location = null;
        SchemaHttpCache? cache = null;
        if (isLocal)
        {
            realProvider = new LocalFileSchemaProvider(src.LocalPath!, _fileSystem, _localLogger);
            ReportEmptyLocalSchema(realProvider, src.LocalPath!);
        }
        else
        {
            location = await _locations.ResolveAsync(src.Repository, src.Url, ct);
            _logger.LogInformation("Schema source: {Origin} {Tag} at {BaseUrl}",
                location.Origin, location.Tag ?? "-", location.BaseUrl);
            // The schema and the Lua stubs of one source share its folder: both come from the same
            // release or branch.
            cache = _caches.For(location.Tag, location.BaseUrl);
            realProvider = new HttpSchemaProvider(
                _httpClientFactory.CreateClient(nameof(HttpSchemaProvider)), location.BaseUrl, cache, _httpLogger);
        }

        _proxy.Configure(realProvider);

        if (location is null || cache is null)
            // LocalFileSchemaProvider loads synchronously in its constructor.
            LoadLuaSchemaFromDisk(src.LocalPath!);
        else
            // Both HTTP downloads are independent - fan them out in parallel. The Lua API ships in
            // the same repository, so it is read from the same release or branch.
            await Task.WhenAll(
                LoadEaWSchemaAsync((HttpSchemaProvider)realProvider, ct),
                LoadLuaSchemaFromHttpAsync(cache, DeriveLuaHttpUrl(location.BaseUrl), ct));

        ReportVersionIncompatibility(realProvider, location is null
            ? _fileHelper.FileSystem.Path.Combine(src.LocalPath!, "_index.json")
            : location.BaseUrl.TrimEnd('/') + "/_index.json");

        // Recorded here because this is the last place the real provider is reachable: the proxy
        // hides it, and its version check goes with it.
        _status.RecordSchema(
            StatusSource(location),
            (realProvider as IVersionedSchemaProvider)?.LastVersionCheck,
            (realProvider as HttpSchemaProvider)?.LastLoadFromCache);

        _logger.LogInformation("Loading schema completed.");
    }

    private static StatusSchemaSource StatusSource(SchemaLocation? location)
    {
        return location?.Origin switch
        {
            null => StatusSchemaSource.Local,
            SchemaOrigin.Release => StatusSchemaSource.Release,
            SchemaOrigin.CachedRelease => StatusSchemaSource.CachedRelease,
            SchemaOrigin.Branch => StatusSchemaSource.Branch,
            _ => StatusSchemaSource.CustomUrl
        };
    }

    /// <summary>
    ///     Surfaces a refused schema to the user. Nothing works in that state - no hover,
    ///     completion, navigation or validation - and a silent, wholly inert extension reads as a
    ///     bug rather than as "your schema is newer than your extension", so the log alone is not
    ///     enough. Only a refusal is reported: a merely older or unversioned schema still works. The
    ///     provider has already logged it.
    /// </summary>
    /// <param name="provider">The provider that loaded, or refused, the schema.</param>
    /// <param name="manifest">Where the schema's manifest is: a path, or an address for a download.</param>
    private void ReportVersionIncompatibility(ISchemaProvider provider, string manifest)
    {
        if (provider is not IVersionedSchemaProvider { LastVersionCheck: { CanLoad: false } check })
            return;

        _notifier.ShowError(check.Compatibility switch
        {
            SchemaVersionCompatibility.Malformed =>
                _messages.Format("SchemaBootstrapper_VersionUnreadable", check.DeclaredVersion),
            SchemaVersionCompatibility.ManifestUnreadable =>
                _messages.Format("SchemaBootstrapper_ManifestUnreadable", manifest),
            SchemaVersionCompatibility.ContentMismatch =>
                _messages.Format("SchemaBootstrapper_ContentMismatch"),
            SchemaVersionCompatibility.Retired =>
                _messages.Format("SchemaBootstrapper_VersionTooOld", check.DeclaredVersion, check.SupportedRange),
            _ => _messages.Format("SchemaBootstrapper_VersionTooNew", check.DeclaredVersion, check.SupportedRange)
        });
    }

    /// <summary>
    ///     Surfaces a local schema folder that holds no schema. Nothing works without one, and the
    ///     usual cause is a path one level off (measured: the schema repository's root instead of its
    ///     eaw folder), which the log alone leaves unexplained.
    /// </summary>
    private void ReportEmptyLocalSchema(ISchemaProvider provider, string localPath)
    {
        if (provider.AllTags.Count > 0) return;

        var message = _messages.Format("SchemaBootstrapper_NoSchemaPointAetEaw", localPath);
        _logger.LogError("{Message}", message);
        _notifier.ShowError(message);
    }

    private async Task LoadEaWSchemaAsync(HttpSchemaProvider provider, CancellationToken ct)
    {
        try
        {
            await provider.LoadAsync(ct);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "HTTP schema load failed; proceeding with whatever was cached.");
        }
    }

    internal void LoadLuaSchemaFromDisk(string eawLocalPath)
    {
        var luaDir = DeriveLuaLocalDirectory(eawLocalPath);
        var fs = _fileHelper.FileSystem;
        var manifestPath = Path.Combine(luaDir, LuaManifestName);
        var manifest = fs.File.Exists(manifestPath)
            ? ReadLuaManifest(fs.File.ReadAllText(manifestPath), manifestPath)
            : null;
        var files = FilesOf(manifest);
        var entryPointsFile = manifest?.EntryPoints;
        IReadOnlyList<LuaEntryPoint> entryPoints = [];
        if (entryPointsFile is not null)
        {
            var path = Path.Combine(luaDir, entryPointsFile);
            if (fs.File.Exists(path)) entryPoints = LuaEntryPoint.ParseFile(fs.File.ReadAllText(path));
            else _logger.LogWarning("Lua entry-point file not found at {Path}", path);
        }

        var stubs = new List<LuaStubFile>();
        foreach (var file in files)
        {
            var path = Path.Combine(luaDir, file);
            if (fs.File.Exists(path))
                stubs.Add(new LuaStubFile(file, fs.File.ReadAllText(path)));
            else
                _logger.LogWarning("Lua stub file not found at {Path}", path);
        }

        _luaProxy.Configure(LuaApiSchemaProvider.FromFiles(stubs, entryPoints));
        RecordStubs(luaDir, files, manifest);
        _logger.LogInformation("Lua schema loaded from {Dir}: {Count} of {Listed} files", luaDir, stubs.Count,
            files.Count);
    }

    private async Task LoadLuaSchemaFromHttpAsync(SchemaHttpCache cache, string luaBaseUrl, CancellationToken ct)
    {
        // A release's tag never moves, so the stubs that were fetched for it are its stubs.
        if (cache.Tag is not null && TryLoadLuaSchemaFromCache(cache))
        {
            _logger.LogInformation("Lua schema of release {Tag} loaded from local cache", cache.Tag);
            return;
        }

        _logger.LogInformation("Loading Lua schema from {Url}", luaBaseUrl);
        var http = _httpClientFactory.CreateClient("LuaSchema");

        LuaStubManifest? manifest = null;
        string? manifestText = null;
        try
        {
            manifestText = await http.GetStringAsync(luaBaseUrl + LuaManifestName, ct);
            manifest = ReadLuaManifest(manifestText, luaBaseUrl + LuaManifestName);
        }
        catch (Exception ex)
        {
            // A source without a manifest says so. Any other failure is a source that cannot be reached,
            // and every further request would wait for its timeout as well.
            var hasNone = ex is HttpRequestException { StatusCode: HttpStatusCode.NotFound };
            if (!hasNone && !ct.IsCancellationRequested && TryLoadLuaSchemaFromCache(cache))
            {
                _logger.LogWarning(ex, "No answer from {Url}; using the Lua schema of the last download", luaBaseUrl);
                return;
            }

            _logger.LogInformation(ex, "No Lua stub manifest at {Url}; reading {File} alone", luaBaseUrl,
                LuaApiFileName);
        }

        var files = FilesOf(manifest);
        var entryPoints = await LoadEntryPointsFromHttpAsync(http, cache, luaBaseUrl, manifest?.EntryPoints, ct);

        // Apply whatever is cached immediately so the parser has a schema while downloading.
        var cached = new List<LuaStubFile>();
        foreach (var file in files)
            if (cache.TryLoadText("lua/" + file, out var existing))
                cached.Add(new LuaStubFile(file, existing));
        if (cached.Count > 0)
            _luaProxy.Configure(LuaApiSchemaProvider.FromFiles(cached, entryPoints));

        var fresh = await Task.WhenAll(files.Select(async file =>
        {
            try
            {
                var content = await http.GetStringAsync(luaBaseUrl + file, ct);
                cache.UpdateText("lua/" + file, content);
                return new LuaStubFile(file, content);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to download Lua stub file {Url}", luaBaseUrl + file);
                return null;
            }
        }));

        var loaded = fresh.Where(c => c is not null).Select(c => c!).ToList();
        if (loaded.Count == files.Count)
        {
            // Last, when everything it lists is on disk: the manifest is what says that the set is whole.
            if (manifest is not null)
                cache.UpdateText(CachedLuaManifest, manifestText!);
            _luaProxy.Configure(LuaApiSchemaProvider.FromFiles(loaded, entryPoints));
            _logger.LogInformation("Lua schema loaded from {Url}: {Count} files", luaBaseUrl, loaded.Count);
        }
        else if (cached.Count > 0)
        {
            _logger.LogWarning("Lua schema download incomplete; using the cached version");
        }
        else if (loaded.Count > 0)
        {
            _luaProxy.Configure(LuaApiSchemaProvider.FromFiles(loaded, entryPoints));
            _logger.LogWarning("Lua schema download incomplete; {Count} of {Listed} files loaded", loaded.Count,
                files.Count);
        }
        else
        {
            _logger.LogWarning("Failed to download the Lua schema from {Url}; Lua XML references will not be validated",
                luaBaseUrl);
        }

        // Downloaded stubs are kept in the cache, which is where the analyzer reads them from.
        if (cached.Count > 0 || loaded.Count > 0) RecordStubs(cache.PathOf("lua"), files, manifest);
        _logger.LogInformation("Loading Lua schema completed.");
    }

    /// <summary>
    ///     Loads the stubs an earlier start fetched from the same source. False when they are not all
    ///     there: the manifest is kept last, after everything it lists.
    /// </summary>
    private bool TryLoadLuaSchemaFromCache(SchemaHttpCache cache)
    {
        try
        {
            if (!cache.TryLoadText(CachedLuaManifest, out var text)
                || ReadLuaManifest(text, cache.PathOf(CachedLuaManifest)) is not { } manifest)
                return false;

            var files = FilesOf(manifest);
            var stubs = new List<LuaStubFile>();
            foreach (var file in files)
            {
                if (!cache.TryLoadText("lua/" + file, out var content)) return false;
                stubs.Add(new LuaStubFile(file, content));
            }

            IReadOnlyList<LuaEntryPoint> entryPoints = [];
            if (manifest.EntryPoints is { } entryPointsFile)
            {
                if (!cache.TryLoadText("lua/" + entryPointsFile, out var content)) return false;
                entryPoints = LuaEntryPoint.ParseFile(content);
            }

            _luaProxy.Configure(LuaApiSchemaProvider.FromFiles(stubs, entryPoints));
            RecordStubs(cache.PathOf("lua"), files, manifest);
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            _logger.LogWarning(ex, "Cached Lua schema unreadable; fetching it again");
            return false;
        }
    }

    // Where the analyzer finds the stubs, and which of them stand in for a script library.
    private void RecordStubs(string directory, IReadOnlyList<string> files, LuaStubManifest? manifest)
    {
        _luaStubs.Libraries =
            new Dictionary<string, string>(manifest?.Libraries ?? [], StringComparer.OrdinalIgnoreCase);
        _luaStubs.Files = files;
        _luaStubs.Directory = directory;
    }

    // The entry-point list from the release, else the cached copy, else none: documentation only,
    // so a failure costs hovers and nothing else.
    private async Task<IReadOnlyList<LuaEntryPoint>> LoadEntryPointsFromHttpAsync(HttpClient http,
        SchemaHttpCache cache, string luaBaseUrl, string? file, CancellationToken ct)
    {
        if (file is null) return [];
        try
        {
            var content = await http.GetStringAsync(luaBaseUrl + file, ct);
            var entryPoints = LuaEntryPoint.ParseFile(content);
            cache.UpdateText("lua/" + file, content);
            return entryPoints;
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or TaskCanceledException)
        {
            _logger.LogWarning(ex, "Failed to load the Lua entry points from {Url}", luaBaseUrl + file);
            return cache.TryLoadText("lua/" + file, out var cached) ? LuaEntryPoint.ParseFile(cached) : [];
        }
    }

    /// <summary>
    ///     Reads <c>lua/_files.json</c>. Its names are joined to a folder and to an address, so one that
    ///     lists a file its folder cannot hold is refused whole, like a manifest that is no JSON: an error
    ///     in the log and null, which reads <see cref="LuaApiFileName" /> alone.
    /// </summary>
    /// <param name="json">The manifest's text.</param>
    /// <param name="where">The manifest's path or address, for the log.</param>
    private LuaStubManifest? ReadLuaManifest(string json, string where)
    {
        try
        {
            var manifest = JsonSerializer.Deserialize<LuaStubManifest>(json, LuaManifestJsonOptions);
            if (manifest is null)
                return null;

            List<string?> listed = [.. manifest.Files ?? []];
            if (manifest.Libraries is not null)
                listed.AddRange(manifest.Libraries.Values);
            if (manifest.EntryPoints is not null)
                listed.Add(manifest.EntryPoints);
            ListedSchemaFile.RequireAll(listed, ListedSchemaFile.LuaExtensions);
            return manifest;
        }
        catch (JsonException ex)
        {
            _logger.LogError(ex, "Lua stub manifest at {Where} refused; reading {File} alone", where, LuaApiFileName);
            return null;
        }
    }

    // The stub files a manifest lists in load order; a release from before the manifest has the one.
    private static IReadOnlyList<string> FilesOf(LuaStubManifest? manifest)
    {
        return manifest?.Files is { Count: > 0 } files ? files : [LuaApiFileName];
    }

    private static string DeriveLuaLocalDirectory(string eawLocalPath)
    {
        var trimmed = eawLocalPath.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        var parent = Path.GetDirectoryName(trimmed) ?? trimmed;
        return Path.Combine(parent, "lua");
    }

    private static string DeriveLuaHttpUrl(string eawUrl)
    {
        // Treat eawUrl as a base URI and resolve "../lua/" relative to it.
        // e.g. "https://host/main/eaw/" -> "https://host/main/lua/"
        var baseUri = new Uri(eawUrl.EndsWith('/') ? eawUrl : eawUrl + '/');
        return new Uri(baseUri, "../lua/").ToString();
    }

    private sealed record LuaStubManifest(
        List<string>? Files,
        string? EntryPoints,
        Dictionary<string, string>? Libraries);
}

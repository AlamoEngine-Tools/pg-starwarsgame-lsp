// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using System.IO.Abstractions.TestingHelpers;
using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Schema.Cache;
using PG.StarWarsGame.LSP.Schema.Providers;

namespace PG.StarWarsGame.LSP.Schema.Tests;

/// <summary>
///     One schema folder read the three ways the server can read it: from the folder itself, over the
///     web, and from the cache the web load left behind. All three must give the same schema and
///     report the same problems in its files.
/// </summary>
public sealed class SchemaSourcesAgreementTest : IDisposable
{
    private const string BaseUrl = "http://schema.test/";
    private const string Release = "v3.0.0-test";

    private static readonly JsonSerializerOptions SnapshotJson = new()
    {
        ReferenceHandler = ReferenceHandler.IgnoreCycles,
        Converters = { new JsonStringEnumConverter() }
    };

    private readonly string _folder = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString());

    public void Dispose()
    {
        try
        {
            Directory.Delete(_folder, true);
        }
        catch (IOException)
        {
            // A temp folder that cannot be deleted is not a test failure.
        }
    }

    [Fact]
    public async Task OneFolder_ThroughFolderWebAndCache_GivesOneSchemaAndTheSameWarnings()
    {
        Write("_index.json", """
                             {
                               "schemaVersion": "3.0.0",
                               "tags": ["tags/Unit.yaml"],
                               "types": ["types.yaml"],
                               "kinds": ["kinds.yaml"],
                               "enums": ["enums/Colour.yaml"],
                               "meta": ["meta/metafiles.yaml"],
                               "references": ["references.yaml"]
                             }
                             """);
        Write("tags/Unit.yaml", "tags:\n  - tag: Mass\n    type: Float\n  - tag: Odd\n    type: NoSuchType\n");
        Write("enums/Colour.yaml", "name: Colour\nkind: dynamicXml\nvalues:\n  - name: RED\n");
        Write("types.yaml", "types:\n  - typeName: Unit\n    nameTag: Name\n");
        Write("kinds.yaml", "kinds:\n  - kind: Planet\n    behaviors: [PLANET]\n");
        Write("references.yaml", "referenceTypes:\n  - name: StoryFlag\n    description:\n      en: \"A flag.\"\n");
        Write("meta/metafiles.yaml",
            "metafiles:\n  - path: data/xml/gameobjectfiles.xml\n    metaFileType: fileRegistry\n" +
            "    duplicateNames: firstWins\n    types:\n      - GameObjectType\n" +
            "scannedDirectories:\n  - path: data/xml/enum/\n");

        var (folder, web, cache) = await LoadThreeWays(_folder);

        Assert.Equal(3, folder.Warnings.Count);
        Assert.Equal(folder.Warnings, web.Warnings);
        Assert.Equal(folder.Warnings, cache.Warnings);
        Assert.Equal(folder.Schema, web.Schema);
        Assert.Equal(folder.Schema, cache.Schema);
        Assert.NotNull(cache.Provider.GetTag("Mass"));
    }

    [Fact]
    public async Task TheEawSchema_ThroughFolderWebAndCache_IsOneSchema()
    {
        var (folder, web, cache) = await LoadThreeWays(EawSchemaRepo.Root);

        Assert.NotEmpty(folder.Provider.AllTags);
        Assert.Equal(folder.Warnings, web.Warnings);
        Assert.Equal(folder.Warnings, cache.Warnings);
        Assert.Equal(folder.Schema, web.Schema);
        Assert.Equal(folder.Schema, cache.Schema);
    }

    private void Write(string relativePath, string content)
    {
        var path = Path.Combine(_folder, relativePath);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, content);
    }

    private static async Task<(Loaded folder, Loaded web, Loaded cache)> LoadThreeWays(string root)
    {
        var folderLog = new WarningLog();
        using var local = new LocalFileSchemaProvider(root, new FileSystem(),
            new TypedLog<LocalFileSchemaProvider>(folderLog));

        var schemaCache = new SchemaCacheStore(new FileHelper(new MockFileSystem()), new NullCrossProcessLock(),
            NullLogger<SchemaCacheStore>.Instance).For(Release, BaseUrl);

        var webLog = new WarningLog();
        var fromWeb = new HttpSchemaProvider(
            new HttpClient(new FakeHttpMessageHandler(request => Serve(root, request))),
            BaseUrl, schemaCache, new TypedLog<HttpSchemaProvider>(webLog));
        await fromWeb.LoadAsync(TestContext.Current.CancellationToken);
        Assert.False(fromWeb.LastLoadFromCache);

        var cacheLog = new WarningLog();
        var fromCache = new HttpSchemaProvider(
            new HttpClient(new FakeFailingHttpHandler(new HttpRequestException("offline"))),
            BaseUrl, schemaCache, new TypedLog<HttpSchemaProvider>(cacheLog));
        await fromCache.LoadAsync(TestContext.Current.CancellationToken);
        Assert.True(fromCache.LastLoadFromCache);

        return (Snapshot(local, folderLog), Snapshot(fromWeb, webLog), Snapshot(fromCache, cacheLog));
    }

    // The files are served as they lie in the folder, byte order mark included, as a source serves
    // them. The manifest goes out without its hash: the hash covers the files as committed, and a
    // working copy's line endings are the checkout's. What a download does with a hash that does not
    // match is HttpSchemaProviderTest's.
    private static HttpResponseMessage Serve(string root, HttpRequestMessage request)
    {
        var path = Path.Combine(root, Uri.UnescapeDataString(request.RequestUri!.AbsolutePath.TrimStart('/')));
        if (!File.Exists(path))
            return new HttpResponseMessage(HttpStatusCode.NotFound);
        if (!path.EndsWith("_index.json", StringComparison.Ordinal))
            return new HttpResponseMessage(HttpStatusCode.OK)
                { Content = new ByteArrayContent(File.ReadAllBytes(path)) };

        var manifest = JsonNode.Parse(File.ReadAllText(path))!.AsObject();
        manifest.Remove("baselineHash");
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(manifest.ToJsonString()) };
    }

    // Each list is compared as a set of serialised entries: the folder is walked, the web and the cache
    // follow the manifest, and the two orders of a category's files need not agree.
    private static Loaded Snapshot(ISchemaProvider provider, WarningLog log)
    {
        var schema = string.Join("\n", new[]
        {
            Entries(provider.AllTags), Entries(provider.AllObjectTypes), Entries(provider.AllEnums),
            Entries(provider.AllMetafiles), Entries(provider.AllScannedDirectories), Entries(provider.AllKinds),
            Entries(provider.AllReferenceTypes)
        });
        return new Loaded(provider, schema, [.. log.Messages.Order(StringComparer.Ordinal)]);
    }

    private static string Entries<T>(IEnumerable<T> items)
    {
        return $"{typeof(T).Name}: " + string.Join("|", items
            .Select(item => JsonSerializer.Serialize(item, SnapshotJson))
            .Order(StringComparer.Ordinal));
    }

    private sealed record Loaded(ISchemaProvider Provider, string Schema, IReadOnlyList<string> Warnings);

    private sealed class WarningLog
    {
        public List<string> Messages { get; } = [];
    }

    private sealed class TypedLog<T>(WarningLog log) : ILogger<T>
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull
        {
            return null;
        }

        public bool IsEnabled(LogLevel logLevel)
        {
            return true;
        }

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter)
        {
            if (logLevel == LogLevel.Warning)
                log.Messages.Add(formatter(state, exception));
        }
    }
}

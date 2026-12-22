// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Schema.Cache;
using PG.StarWarsGame.LSP.Schema.Providers;
using PG.StarWarsGame.LSP.Schema.Versioning;

namespace PG.StarWarsGame.LSP.Schema.Tests;

public sealed class HttpSchemaProviderTest
{
    // ── helpers ──────────────────────────────────────────────────────────────

    private const string BaseUrl = "http://schema.test/";

    // ── release tags ─────────────────────────────────────────────────────────

    private const string MassYaml = "tags:\n  - tag: Mass\n    type: Float\n";

    private static HttpResponseMessage JsonResponse(object payload)
    {
        return new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(JsonSerializer.Serialize(payload),
                Encoding.UTF8, "application/json")
        };
    }

    private static HttpResponseMessage YamlResponse(string yaml)
    {
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(yaml) };
    }

    private static SchemaCacheStore NewStore(MockFileSystem? fs = null)
    {
        return new SchemaCacheStore(new FileHelper(fs ?? new MockFileSystem()), new NullCrossProcessLock(),
            NullLogger<SchemaCacheStore>.Instance);
    }

    /// <summary>An empty cache of a source that is no release.</summary>
    private static SchemaHttpCache NoOpCache()
    {
        return NewStore().For(null, BaseUrl);
    }

    private static (HttpSchemaProvider provider, FakeHttpMessageHandler fake) Build(
        Func<HttpRequestMessage, HttpResponseMessage> respond)
    {
        var fake = new FakeHttpMessageHandler(respond);
        var client = new HttpClient(fake);
        var provider = new HttpSchemaProvider(client, BaseUrl, NoOpCache(), NullLogger<HttpSchemaProvider>.Instance);
        return (provider, fake);
    }

    // ── LoadAsync ────────────────────────────────────────────────────────────

    [Fact]
    public async Task LoadAsync_FetchesIndexThenYamlFiles()
    {
        var manifest = new { tags = new[] { "tags/Unit.yaml", "tags/Faction.yaml" }, types = Array.Empty<string>() };

        var (provider, fake) = Build(req =>
            req.RequestUri!.AbsolutePath.EndsWith("_index.json")
                ? JsonResponse(manifest)
                : YamlResponse("tags:\n  - tag: Foo\n    type: Float\n"));

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        // 1 manifest + 2 YAML = 3 requests
        Assert.Equal(3, fake.Requests.Count);
    }

    /// <summary>
    ///     An empty cache means about 180 files. Fetched one after another, each waited for the one
    ///     before it; eight at a time is what the host serves without holding a request back.
    /// </summary>
    [Fact]
    public async Task LoadAsync_AnEmptyCache_FetchesItsFilesEightAtATime()
    {
        var files = Enumerable.Range(0, 24).Select(i => $"tags/T{i}.yaml").ToArray();
        var manifest = JsonSerializer.Serialize(new { tags = files, types = Array.Empty<string>() });
        var handler = new SlowHandler(path => path.EndsWith("_index.json")
            ? manifest
            : $"tags:\n  - tag: {Path.GetFileNameWithoutExtension(path)}\n    type: Float\n");
        var provider = new HttpSchemaProvider(new HttpClient(handler), BaseUrl, NoOpCache(),
            NullLogger<HttpSchemaProvider>.Instance);

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.Equal(24, provider.AllTags.Count);
        Assert.InRange(handler.MostAtOnce, 2, 8);
    }

    /// <summary>Answers after a short wait, and keeps how many requests were open at once.</summary>
    private sealed class SlowHandler(Func<string, string> body) : HttpMessageHandler
    {
        private int _open;
        private int _mostAtOnce;

        public int MostAtOnce => _mostAtOnce;

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,
            CancellationToken ct)
        {
            var open = Interlocked.Increment(ref _open);
            int seen;
            while (open > (seen = Volatile.Read(ref _mostAtOnce)))
                Interlocked.CompareExchange(ref _mostAtOnce, open, seen);
            try
            {
                await Task.Delay(20, ct);
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(body(request.RequestUri!.AbsolutePath))
                };
            }
            finally
            {
                Interlocked.Decrement(ref _open);
            }
        }
    }

    [Fact]
    public async Task LoadAsync_AllTagsIndexed()
    {
        var manifest = new { tags = new[] { "tags/Unit.yaml" }, types = Array.Empty<string>() };
        const string yaml = """
                            tags:
                              - tag: Tactical_Health
                                type: Float
                              - tag: Shield_Points
                                type: Float
                            """;

        var (provider, _) = Build(req =>
            req.RequestUri!.AbsolutePath.EndsWith("_index.json")
                ? JsonResponse(manifest)
                : YamlResponse(yaml));

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.Equal(2, provider.AllTags.Count);
        Assert.NotNull(provider.GetTag("Tactical_Health"));
    }

    [Fact]
    public async Task LoadAsync_TypeNameExtractedFromPath()
    {
        var manifest = new { tags = new[] { "tags/GameObjectType.yaml" }, types = Array.Empty<string>() };
        const string yaml = "tags:\n  - tag: Mass\n    type: Float\n";

        var (provider, _) = Build(req =>
            req.RequestUri!.AbsolutePath.EndsWith("_index.json")
                ? JsonResponse(manifest)
                : YamlResponse(yaml));

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.Single(provider.GetTagsForType("GameObjectType"));
    }

    [Fact]
    public async Task LoadAsync_ReferenceTypesFromTheManifest_AreIndexed()
    {
        var manifest = new
        {
            tags = Array.Empty<string>(), types = Array.Empty<string>(), references = new[] { "references.yaml" }
        };
        const string referencesYaml = """
                                      referenceTypes:
                                        - name: StoryFlag
                                          description:
                                            en: "A story flag."
                                      """;

        var (provider, _) = Build(req =>
            req.RequestUri!.AbsolutePath.EndsWith("_index.json")
                ? JsonResponse(manifest)
                : YamlResponse(referencesYaml));

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.Equal("A story flag.", provider.GetReferenceType("StoryFlag")?.Description["en"]);
        Assert.Single(provider.AllReferenceTypes);
    }

    // HTTP is the path the shipped extension takes, so a category that loads from disk but not
    // from the manifest would be dead in production while every local test stayed green.
    [Fact]
    public async Task LoadAsync_KindsFromTheManifest_AreIndexed()
    {
        var manifest = new
        {
            tags = Array.Empty<string>(), types = Array.Empty<string>(), kinds = new[] { "kinds.yaml" }
        };
        const string kindsYaml = """
                                 kinds:
                                   - kind: Planet
                                     behaviors: [PLANET]
                                 """;

        var (provider, _) = Build(req =>
            req.RequestUri!.AbsolutePath.EndsWith("_index.json")
                ? JsonResponse(manifest)
                : YamlResponse(kindsYaml));

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.Equal(new[] { "PLANET" }, provider.GetKind("Planet")?.Behaviors);
        Assert.Single(provider.AllKinds);
    }

    [Fact]
    public async Task LoadAsync_SecondLoad_SameManifest_OnlyFetchesIndex()
    {
        // When _index.json content hasn't changed the cache checksum matches,
        // so the second load skips all YAML downloads and serves from disk.
        // Include kinds, hardcoded and meta to exercise all six categories.
        var manifest = new
        {
            tags = new[] { "tags/Unit.yaml" },
            types = Array.Empty<string>(),
            kinds = new[] { "kinds.yaml" },
            hardcoded = new[] { "hardcoded/BehaviorModule.yaml" },
            meta = new[] { "meta/metafiles.yaml" }
        };
        const string tagYaml = "tags:\n  - tag: Foo\n    type: Float\n";
        const string kindsYaml = "kinds:\n  - kind: Planet\n    behaviors: [PLANET]\n";
        const string hardcodedYaml = "name: BehaviorModule\nvalues:\n  - name: TEST_VALUE\n";
        const string metaYaml =
            "metafiles:\n  - path: data/xml/test.xml\n    metaFileType: fileRegistry\n    duplicateNames: firstWins\n    types:\n      - GameObjectType\n";

        var (provider, fake) = Build(req =>
        {
            var path = req.RequestUri!.AbsolutePath;
            if (path.EndsWith("_index.json")) return JsonResponse(manifest);
            if (path.EndsWith("kinds.yaml")) return YamlResponse(kindsYaml);
            if (path.Contains("hardcoded")) return YamlResponse(hardcodedYaml);
            if (path.Contains("meta")) return YamlResponse(metaYaml);
            return YamlResponse(tagYaml);
        });

        await provider.LoadAsync(TestContext.Current.CancellationToken); // first load - downloads + populates cache
        // Kept for the bug report: a warm start reads the cache, a cold one rebuilds from the
        // network, and only the log used to say which.
        Assert.False(provider.LastLoadFromCache);
        fake.Requests.Clear();

        await provider.LoadAsync(TestContext.Current
            .CancellationToken); // second load - cache hit; only manifest is fetched

        Assert.Single(fake.Requests);
        Assert.EndsWith("_index.json", fake.Requests[0].RequestUri!.ToString());
        Assert.True(provider.LastLoadFromCache);
    }

    [Fact]
    public async Task LoadAsync_SchemaRefreshedEventFired()
    {
        var manifest = new { tags = Array.Empty<string>(), types = Array.Empty<string>() };
        var (provider, _) = Build(_ => JsonResponse(manifest));

        var firedCount = 0;
        provider.SchemaRefreshed += (_, _) => firedCount++;

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.Equal(1, firedCount);
    }

    [Fact]
    public async Task LoadAsync_TrailingSlashNormalized()
    {
        var manifest = new { tags = Array.Empty<string>(), types = Array.Empty<string>() };

        var fake = new FakeHttpMessageHandler(_ => JsonResponse(manifest));
        var client = new HttpClient(fake);
        // base URL WITHOUT trailing slash
        var provider = new HttpSchemaProvider(client, "http://schema.test", NoOpCache(),
            NullLogger<HttpSchemaProvider>.Instance);

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        // The manifest request URL must not have a double-slash
        var indexRequest = fake.Requests[0];
        Assert.DoesNotContain("//", indexRequest.RequestUri!.AbsolutePath.TrimStart('/'));
        Assert.EndsWith("_index.json", indexRequest.RequestUri.ToString());
    }

    [Fact]
    public async Task LoadAsync_WhenFetchFails_ReadyAsyncCompletes()
    {
        var fake = new FakeFailingHttpHandler(new HttpRequestException("network error"));
        var client = new HttpClient(fake);
        var provider = new HttpSchemaProvider(client, BaseUrl, NoOpCache(), NullLogger<HttpSchemaProvider>.Instance);

        await Assert.ThrowsAsync<HttpRequestException>(() => provider.LoadAsync(TestContext.Current.CancellationToken));

        Assert.True(provider.ReadyAsync.IsCompleted);
    }

    private static string ManifestJson(string schemaVersion = "3.1.0")
    {
        return JsonSerializer.Serialize(new { schemaVersion, tags = new[] { "tags/Unit.yaml" } });
    }

    private static SchemaHttpCache CacheHolding(string tag, string schemaVersion = "3.1.0",
        SchemaCacheStore? store = null)
    {
        var cache = (store ?? NewStore()).For(tag, BaseUrl);
        cache.Update(ManifestJson(schemaVersion), [("tags/Unit.yaml", Encoding.UTF8.GetBytes(MassYaml))]);
        return cache;
    }

    // A tag never changes, so a cached copy of it is the release: no request at all, which is also
    // what makes an offline start work.
    [Fact]
    public async Task LoadAsync_CachedTagMatches_LoadsWithoutAnyRequest()
    {
        var cache = CacheHolding("v3.1.0");
        var provider = new HttpSchemaProvider(
            new HttpClient(new FakeFailingHttpHandler(new HttpRequestException("offline"))),
            BaseUrl, cache, NullLogger<HttpSchemaProvider>.Instance);

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.NotNull(provider.GetTag("Mass"));
        Assert.True(provider.LastLoadFromCache);
        Assert.True(provider.ReadyAsync.IsCompleted);
    }

    // Every release has a folder of its own: a newer one is fetched into its folder, and the older
    // one stays whole for the server that still reads it.
    [Fact]
    public async Task LoadAsync_AnotherReleaseCached_FetchesIntoItsOwnFolderAndLeavesTheOther()
    {
        var store = NewStore();
        var older = CacheHolding("v3.1.0", store: store);
        var cache = store.For("v3.2.0", BaseUrl);
        var fake = new FakeHttpMessageHandler(req =>
            req.RequestUri!.AbsolutePath.EndsWith("_index.json")
                ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(ManifestJson("3.2.0")) }
                : YamlResponse(MassYaml));
        var provider = new HttpSchemaProvider(new HttpClient(fake), BaseUrl, cache,
            NullLogger<HttpSchemaProvider>.Instance);

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.NotEmpty(fake.Requests);
        Assert.Equal("v3.2.0", cache.CachedTag);
        Assert.Equal("v3.1.0", older.CachedTag);
        Assert.Equal("3.2.0", provider.LastVersionCheck?.DeclaredVersion);
    }

    [Fact]
    public async Task LoadAsync_WithoutATag_LeavesNoTagInItsCacheAndTheReleasesAlone()
    {
        var store = NewStore();
        var release = CacheHolding("v3.1.0", store: store);
        var cache = store.For(null, BaseUrl);
        var fake = new FakeHttpMessageHandler(req =>
            req.RequestUri!.AbsolutePath.EndsWith("_index.json")
                ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(ManifestJson("3.3.0")) }
                : YamlResponse(MassYaml));
        var provider = new HttpSchemaProvider(new HttpClient(fake), BaseUrl, cache,
            NullLogger<HttpSchemaProvider>.Instance);

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.Null(cache.CachedTag);
        Assert.Equal("v3.1.0", release.CachedTag);
    }

    // The cache shortcut must not become a way around the gate.
    [Fact]
    public async Task LoadAsync_CachedTagMatches_StillAppliesTheVersionGate()
    {
        var cache = CacheHolding("v9.0.0", "9.0.0");
        var provider = new HttpSchemaProvider(
            new HttpClient(new FakeFailingHttpHandler(new HttpRequestException("offline"))),
            BaseUrl, cache, NullLogger<HttpSchemaProvider>.Instance);

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.False(provider.LastVersionCheck?.CanLoad);
        Assert.Null(provider.GetTag("Mass"));
    }

    // ── what comes from outside ──────────────────────────────────────────────

    private static HttpResponseMessage BytesResponse(byte[] bytes)
    {
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(bytes) };
    }

    private static string ManifestWithHash(string baselineHash)
    {
        return JsonSerializer.Serialize(new
            { schemaVersion = "3.1.0", tags = new[] { "tags/Unit.yaml" }, baselineHash });
    }

    [Theory]
    [InlineData("../x.yaml")]
    [InlineData("C:/x.yaml")]
    [InlineData("/x.yaml")]
    [InlineData("a.exe")]
    public async Task LoadAsync_AManifestThatListsAFileItsFolderCannotHold_IsRefusedAndFetchesNothing(string entry)
    {
        var fs = new MockFileSystem();
        var manifest = JsonSerializer.Serialize(new
            { schemaVersion = "3.1.0", tags = new[] { "tags/Unit.yaml", entry } });
        var fake = new FakeHttpMessageHandler(req =>
            req.RequestUri!.AbsolutePath.EndsWith("_index.json")
                ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(manifest) }
                : YamlResponse(MassYaml));
        var provider = new HttpSchemaProvider(new HttpClient(fake), BaseUrl, NewStore(fs).For("v3.1.0", BaseUrl),
            NullLogger<HttpSchemaProvider>.Instance);

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.Single(fake.Requests);
        Assert.Equal(SchemaVersionCompatibility.ManifestUnreadable, provider.LastVersionCheck?.Compatibility);
        Assert.Empty(provider.AllTags);
        Assert.Empty(fs.AllFiles);
        Assert.True(provider.ReadyAsync.IsCompleted);
    }

    [Fact]
    public async Task LoadAsync_AManifestThatIsNoManifest_IsRefusedAndReleasesItsAwaiters()
    {
        var fake = new FakeHttpMessageHandler(_ =>
            new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{ this is not json") });
        var provider = new HttpSchemaProvider(new HttpClient(fake), BaseUrl, NoOpCache(),
            NullLogger<HttpSchemaProvider>.Instance);

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.Equal(SchemaVersionCompatibility.ManifestUnreadable, provider.LastVersionCheck?.Compatibility);
        Assert.True(provider.ReadyAsync.IsCompleted);
    }

    // Files that do not hash to what the manifest declares are not the schema it describes.
    [Fact]
    public async Task LoadAsync_FilesThatDoNotHashToTheManifests_AreRefusedAndNotKept()
    {
        var fs = new MockFileSystem();
        var manifest = ManifestWithHash(SchemaContent.Hash(["another state of the source"u8.ToArray()]));
        var fake = new FakeHttpMessageHandler(req =>
            req.RequestUri!.AbsolutePath.EndsWith("_index.json")
                ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(manifest) }
                : YamlResponse(MassYaml));
        var cache = NewStore(fs).For("v3.1.0", BaseUrl);
        var provider = new HttpSchemaProvider(new HttpClient(fake), BaseUrl, cache,
            NullLogger<HttpSchemaProvider>.Instance);

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.Equal(SchemaVersionCompatibility.ContentMismatch, provider.LastVersionCheck?.Compatibility);
        Assert.False(provider.LastVersionCheck?.CanLoad);
        Assert.Null(provider.GetTag("Mass"));
        Assert.Empty(fs.AllFiles);
        Assert.Null(cache.CachedTag);
        Assert.True(provider.ReadyAsync.IsCompleted);
    }

    // Measured on schema 3.0.0: its hash covers the committed bytes, and 150 of 188 files start with a
    // byte order mark. A download as text drops the mark, and a hash over that text never matched.
    [Fact]
    public async Task LoadAsync_FilesThatHashToTheManifests_ByteOrderMarkIncluded_LoadAndAreTrustedOffline()
    {
        byte[] served = [.. Encoding.UTF8.Preamble, .. Encoding.UTF8.GetBytes(MassYaml)];
        var manifest = ManifestWithHash(SchemaContent.Hash([served]));
        var fake = new FakeHttpMessageHandler(req =>
            req.RequestUri!.AbsolutePath.EndsWith("_index.json")
                ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(manifest) }
                : BytesResponse(served));
        var cache = NewStore().For("v3.1.0", BaseUrl);
        var online = new HttpSchemaProvider(new HttpClient(fake), BaseUrl, cache,
            NullLogger<HttpSchemaProvider>.Instance);

        await online.LoadAsync(TestContext.Current.CancellationToken);

        Assert.NotNull(online.GetTag("Mass"));
        Assert.Equal(SchemaVersionCompatibility.Supported, online.LastVersionCheck?.Compatibility);

        var offline = new HttpSchemaProvider(
            new HttpClient(new FakeFailingHttpHandler(new HttpRequestException("offline"))),
            BaseUrl, cache, NullLogger<HttpSchemaProvider>.Instance);
        await offline.LoadAsync(TestContext.Current.CancellationToken);

        Assert.NotNull(offline.GetTag("Mass"));
        Assert.True(offline.LastLoadFromCache);
    }

    [Fact]
    public async Task LoadAsync_ACachedFileChangedAfterTheDownload_IsFetchedAgain()
    {
        var fs = new MockFileSystem();
        var served = Encoding.UTF8.GetBytes(MassYaml);
        var manifest = ManifestWithHash(SchemaContent.Hash([served]));
        var fake = new FakeHttpMessageHandler(req =>
            req.RequestUri!.AbsolutePath.EndsWith("_index.json")
                ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(manifest) }
                : BytesResponse(served));
        var cache = NewStore(fs).For("v3.1.0", BaseUrl);
        await new HttpSchemaProvider(new HttpClient(fake), BaseUrl, cache, NullLogger<HttpSchemaProvider>.Instance)
            .LoadAsync(TestContext.Current.CancellationToken);
        fake.Requests.Clear();

        fs.File.WriteAllText(cache.PathOf("tags/Unit.yaml"), "tags:\n  - tag: Speed\n    type: Float\n");
        var provider = new HttpSchemaProvider(new HttpClient(fake), BaseUrl, cache,
            NullLogger<HttpSchemaProvider>.Instance);
        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.False(provider.LastLoadFromCache);
        Assert.Equal(2, fake.Requests.Count);
        Assert.NotNull(provider.GetTag("Mass"));
        Assert.Null(provider.GetTag("Speed"));
        Assert.Equal(served, fs.File.ReadAllBytes(cache.PathOf("tags/Unit.yaml")));
    }
}

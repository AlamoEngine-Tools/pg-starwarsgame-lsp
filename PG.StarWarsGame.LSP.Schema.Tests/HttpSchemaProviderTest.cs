// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Schema.Cache;
using PG.StarWarsGame.LSP.Schema.Providers;

namespace PG.StarWarsGame.LSP.Schema.Tests;

public sealed class HttpSchemaProviderTest
{
    // ── helpers ──────────────────────────────────────────────────────────────

    private const string BaseUrl = "http://schema.test/";

    // ── release tags ─────────────────────────────────────────────────────────

    private const string MassYaml = "tags:\n  - tag: Mass\n    type: Float\n";

    private static HttpResponseMessage JsonResponse(object payload, string? etag = null)
    {
        var msg = new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(JsonSerializer.Serialize(payload),
                Encoding.UTF8, "application/json")
        };
        if (etag is not null)
            msg.Headers.ETag = new EntityTagHeaderValue($"\"{etag}\"");
        return msg;
    }

    private static HttpResponseMessage YamlResponse(string yaml, string? etag = null)
    {
        var msg = new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(yaml)
        };
        if (etag is not null)
            msg.Headers.ETag = new EntityTagHeaderValue($"\"{etag}\"");
        return msg;
    }

    private static HttpResponseMessage NotModified()
    {
        return new HttpResponseMessage(HttpStatusCode.NotModified);
    }

    private static SchemaHttpCache NoOpCache()
    {
        return new SchemaHttpCache(new FileHelper(new MockFileSystem()), new NullCrossProcessLock(),
            NullLogger<SchemaHttpCache>.Instance);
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
    public async Task LoadAsync_304OnKinds_RetainsThem()
    {
        var manifest = new
        {
            tags = Array.Empty<string>(), types = Array.Empty<string>(), kinds = new[] { "kinds.yaml" }
        };
        const string kindsYaml = "kinds:\n  - kind: Planet\n    behaviors: [PLANET]\n";

        var callCount = 0;
        var (provider, _) = Build(req =>
        {
            if (req.RequestUri!.AbsolutePath.EndsWith("_index.json")) return JsonResponse(manifest);
            return callCount++ == 0 ? YamlResponse(kindsYaml, "v1") : NotModified();
        });

        await provider.LoadAsync(TestContext.Current.CancellationToken);
        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.NotNull(provider.GetKind("Planet"));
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
            if (path.EndsWith("kinds.yaml")) return YamlResponse(kindsYaml, "v1");
            if (path.Contains("hardcoded")) return YamlResponse(hardcodedYaml, "v1");
            if (path.Contains("meta")) return YamlResponse(metaYaml, "v1");
            return YamlResponse(tagYaml, "v1");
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
    public async Task LoadAsync_304_IndexRetainsOldTags()
    {
        var manifest = new { tags = new[] { "tags/Unit.yaml" }, types = Array.Empty<string>() };
        const string yaml = "tags:\n  - tag: Tactical_Health\n    type: Float\n";

        var callCount = 0;
        var (provider, _) = Build(req =>
        {
            if (req.RequestUri!.AbsolutePath.EndsWith("_index.json"))
                return JsonResponse(manifest);

            return callCount++ == 0
                ? YamlResponse(yaml, "v1")
                : NotModified();
        });

        await provider.LoadAsync(TestContext.Current.CancellationToken); // first load - populates index
        await provider.LoadAsync(TestContext.Current.CancellationToken); // second load - 304, should keep existing

        Assert.NotNull(provider.GetTag("Tactical_Health"));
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

    private static SchemaHttpCache CacheHolding(string tag, string schemaVersion = "3.1.0")
    {
        var cache = new SchemaHttpCache(new FileHelper(new MockFileSystem()), new NullCrossProcessLock(),
            NullLogger<SchemaHttpCache>.Instance);
        cache.Update(ManifestJson(schemaVersion), [("tags/Unit.yaml", MassYaml)], tag: tag);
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
            BaseUrl, cache, NullLogger<HttpSchemaProvider>.Instance, "v3.1.0");

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.NotNull(provider.GetTag("Mass"));
        Assert.True(provider.LastLoadFromCache);
        Assert.True(provider.ReadyAsync.IsCompleted);
    }

    [Fact]
    public async Task LoadAsync_CachedTagDiffers_FetchesAndRecordsTheNewTag()
    {
        var cache = CacheHolding("v3.1.0");
        var fake = new FakeHttpMessageHandler(req =>
            req.RequestUri!.AbsolutePath.EndsWith("_index.json")
                ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(ManifestJson("3.2.0")) }
                : YamlResponse(MassYaml));
        var provider = new HttpSchemaProvider(new HttpClient(fake), BaseUrl, cache,
            NullLogger<HttpSchemaProvider>.Instance, "v3.2.0");

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.NotEmpty(fake.Requests);
        Assert.Equal("v3.2.0", cache.CachedTag);
        Assert.Equal("3.2.0", provider.LastVersionCheck?.DeclaredVersion);
    }

    [Fact]
    public async Task LoadAsync_WithoutATag_LeavesNoTagInTheCache()
    {
        var cache = CacheHolding("v3.1.0");
        var fake = new FakeHttpMessageHandler(req =>
            req.RequestUri!.AbsolutePath.EndsWith("_index.json")
                ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(ManifestJson("3.3.0")) }
                : YamlResponse(MassYaml));
        var provider = new HttpSchemaProvider(new HttpClient(fake), BaseUrl, cache,
            NullLogger<HttpSchemaProvider>.Instance);

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.Null(cache.CachedTag);
    }

    // The cache shortcut must not become a way around the gate.
    [Fact]
    public async Task LoadAsync_CachedTagMatches_StillAppliesTheVersionGate()
    {
        var cache = CacheHolding("v9.0.0", "9.0.0");
        var provider = new HttpSchemaProvider(
            new HttpClient(new FakeFailingHttpHandler(new HttpRequestException("offline"))),
            BaseUrl, cache, NullLogger<HttpSchemaProvider>.Instance, "v9.0.0");

        await provider.LoadAsync(TestContext.Current.CancellationToken);

        Assert.False(provider.LastVersionCheck?.CanLoad);
        Assert.Null(provider.GetTag("Mass"));
    }
}
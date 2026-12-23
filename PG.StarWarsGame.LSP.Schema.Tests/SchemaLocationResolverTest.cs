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

public sealed class SchemaLocationResolverTest
{
    private const string Repository = "AlamoEngine-Tools/eaw-schema";

    private static SchemaCacheStore EmptyCache()
    {
        return new SchemaCacheStore(new FileHelper(new MockFileSystem()), new NullCrossProcessLock(),
            NullLogger<SchemaCacheStore>.Instance);
    }

    /// <summary>A cache holding these releases of <paramref name="repository" />, each in its folder.</summary>
    private static SchemaCacheStore CacheWithTags(string repository, params string[] tags)
    {
        var cache = EmptyCache();
        foreach (var tag in tags)
            cache.For(tag, $"https://raw.githubusercontent.com/{repository}/refs/tags/{tag}/eaw/").Update("{}", []);
        return cache;
    }

    private static HttpResponseMessage ReleasesResponse(params string[] tags)
    {
        var body = JsonSerializer.Serialize(tags.Select(t => new { tag_name = t, draft = false, prerelease = false }));
        return new HttpResponseMessage(HttpStatusCode.OK)
            { Content = new StringContent(body, Encoding.UTF8, "application/json") };
    }

    private static (SchemaLocationResolver Resolver, FakeHttpMessageHandler Fake) Build(
        Func<HttpRequestMessage, HttpResponseMessage> respond, SchemaCacheStore cache)
    {
        var fake = new FakeHttpMessageHandler(respond);
        var releases = new SchemaReleaseResolver(new HttpClient(fake), NullLogger<SchemaReleaseResolver>.Instance);
        return (new SchemaLocationResolver(releases, cache, NullLogger<SchemaLocationResolver>.Instance), fake);
    }

    [Fact]
    public async Task AnExplicitUrl_WinsWithoutAskingForReleases()
    {
        var (resolver, fake) = Build(_ => ReleasesResponse("v3.1.0"), EmptyCache());

        var location = await resolver.ResolveAsync(Repository, "https://example.test/schema/eaw/",
            TestContext.Current.CancellationToken);

        Assert.Equal(new SchemaLocation("https://example.test/schema/eaw/", null, SchemaOrigin.Explicit), location);
        Assert.Empty(fake.Requests);
    }

    [Fact]
    public async Task AResolvedRelease_IsReadFromItsTag()
    {
        var (resolver, _) = Build(_ => ReleasesResponse("v3.1.0", "v3.2.0"), EmptyCache());

        var location = await resolver.ResolveAsync(Repository, null, TestContext.Current.CancellationToken);

        Assert.Equal(new SchemaLocation(
            "https://raw.githubusercontent.com/AlamoEngine-Tools/eaw-schema/refs/tags/v3.2.0/eaw/",
            "v3.2.0", SchemaOrigin.Release), location);
    }

    [Fact]
    public async Task NoReleaseReachable_FallsBackToTheCachedTag()
    {
        var (resolver, _) = Build(_ => new HttpResponseMessage(HttpStatusCode.Forbidden),
            CacheWithTags(Repository, "v3.1.0"));

        var location = await resolver.ResolveAsync(Repository, null, TestContext.Current.CancellationToken);

        Assert.Equal(new SchemaLocation(
            "https://raw.githubusercontent.com/AlamoEngine-Tools/eaw-schema/refs/tags/v3.1.0/eaw/",
            "v3.1.0", SchemaOrigin.CachedRelease), location);
    }

    // Before the first release exists, or offline on a first start, the server still gets the
    // schema it got before releases existed.
    [Fact]
    public async Task NoReleaseAndNoCache_FallsBackToTheDefaultBranch()
    {
        var (resolver, _) = Build(_ => ReleasesResponse(), EmptyCache());

        var location = await resolver.ResolveAsync(Repository, null, TestContext.Current.CancellationToken);

        Assert.Equal(new SchemaLocation(
            "https://raw.githubusercontent.com/AlamoEngine-Tools/eaw-schema/refs/heads/main/eaw/",
            null, SchemaOrigin.Branch), location);
    }

    // A release cached by a server of an older range is one this server refuses to load. Taken as the
    // fallback, it turned XML support off where the default branch would have worked: measured with a
    // v2.3.1 cache while no 3.x release was published, whether the releases were listed or not.
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task ACachedTagOutsideTheRange_FallsBackToTheDefaultBranch(bool releasesListed)
    {
        var (resolver, _) = Build(
            _ => releasesListed
                ? ReleasesResponse("v2.3.0", "v2.3.1")
                : new HttpResponseMessage(HttpStatusCode.Forbidden),
            CacheWithTags(Repository, "v2.3.1"));

        var location = await resolver.ResolveAsync(Repository, null, TestContext.Current.CancellationToken);

        Assert.Equal(new SchemaLocation(
            "https://raw.githubusercontent.com/AlamoEngine-Tools/eaw-schema/refs/heads/main/eaw/",
            null, SchemaOrigin.Branch), location);
    }

    // Every release keeps its folder, so several can be cached: the newest one this server reads wins.
    [Fact]
    public async Task NoReleaseReachable_AndSeveralCached_FallsBackToTheNewestInsideTheRange()
    {
        var (resolver, _) = Build(_ => new HttpResponseMessage(HttpStatusCode.Forbidden),
            CacheWithTags(Repository, "v3.1.0", "v3.10.0", "v3.2.0", "v2.3.1", "v4.0.0"));

        var location = await resolver.ResolveAsync(Repository, null, TestContext.Current.CancellationToken);

        Assert.Equal(new SchemaLocation(
            "https://raw.githubusercontent.com/AlamoEngine-Tools/eaw-schema/refs/tags/v3.10.0/eaw/",
            "v3.10.0", SchemaOrigin.CachedRelease), location);
    }

    // A fork can carry the same tag. Its files are another schema than the repository's release.
    [Fact]
    public async Task AReleaseCachedFromAnotherRepository_IsNotTaken()
    {
        var (resolver, _) = Build(_ => new HttpResponseMessage(HttpStatusCode.Forbidden),
            CacheWithTags("someone/eaw-schema-fork", "v3.1.0"));

        var location = await resolver.ResolveAsync(Repository, null, TestContext.Current.CancellationToken);

        Assert.Equal(SchemaOrigin.Branch, location.Origin);
    }

    [Fact]
    public async Task ABlankExplicitUrl_CountsAsNone()
    {
        var (resolver, _) = Build(_ => ReleasesResponse("v3.1.0"), EmptyCache());

        var location = await resolver.ResolveAsync(Repository, "  ", TestContext.Current.CancellationToken);

        Assert.Equal(SchemaOrigin.Release, location.Origin);
    }
}
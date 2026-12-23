// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using System.IO.Compression;
using System.Net;
using System.Text.Json;
using MessagePack;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Assets.Serialization;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Schema.Versioning;
using PG.StarWarsGame.LSP.Server.Caching;
using PG.StarWarsGame.LSP.Server.Status;

namespace PG.StarWarsGame.LSP.Server.Tests;

public sealed class BaselineLoaderTest
{
    // ── which path was taken, for the bug report ─────────────────────────────
    //
    // Every outcome below used to be a log line and nothing else, so a report could not tell a
    // fresh download from a week-old cache from the empty fallback.

    private static readonly BaselineSourceConfig HttpSource = new()
    {
        Type = BaselineSourceType.Http,
        Url = "https://example.com/foc-baseline.bin"
    };

    private static string CacheDir => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
        ".aetswg", "baselines");

    /// <summary>Where the copy of the file at an address is kept.</summary>
    private static string CacheFile(string url, string? release = null)
    {
        return Path.Combine(CacheDir, DownloadCacheFile.NameFor(url, release));
    }

    private static BaselineIndex MakeBaseline()
    {
        return new BaselineIndex(
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty
                .Add("UNIT_A", [
                    new GameSymbol("UNIT_A", GameSymbolKind.XmlObject, "GameObjectType",
                        new FileOrigin("f.xml", 0, null), null)
                ]),
            DateTimeOffset.UtcNow,
            "testhash",
            ImmutableDictionary<string, ImmutableArray<string>>.Empty,
            ImmutableDictionary<string, ImmutableArray<string>>.Empty
                .Add("data/xml/units.xml", ImmutableArray.Create("GameObjectType")));
    }

    private static byte[] Serialize(BaselineIndex b)
    {
        return BaselineSerializer.Serialize(b);
    }

    private static byte[] SerializeRawDto(SerializedBaseline dto)
    {
        var msgpack = MessagePackSerializer.Serialize(dto);
        using var ms = new MemoryStream();
        using (var gz = new GZipStream(ms, CompressionLevel.Optimal))
        {
            gz.Write(msgpack);
        }

        return ms.ToArray();
    }

    // ── unrecognised source ──────────────────────────────────────────────────

    [Fact]
    public async Task LoadAsync_SourceTypeOutOfRange_ReturnsEmptyWithoutFetching()
    {
        // There is no "none" source any more - Http and Local are the only ways to get a baseline.
        // Only a cast can produce anything else, and it must not reach the network.
        var loader = Build(new MockFileSystem(), new FakeHttpHandler(_ =>
            throw new InvalidOperationException("should not be called")));
        var config = new BaselineSourceConfig { Type = (BaselineSourceType)99 };

        var result = await loader.LoadAsync(config, CancellationToken.None);

        Assert.Same(BaselineIndex.Empty, result);
    }

    // ── Local ────────────────────────────────────────────────────────────────

    [Fact]
    public async Task LoadAsync_Local_FileExists_ReturnsDeserializedBaseline()
    {
        var baseline = MakeBaseline();
        var bytes = Serialize(baseline);
        var path = "/baselines/test.bin";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData> { [path] = new(bytes) });
        var loader = Build(fs, new FakeHttpHandler(_ =>
            throw new InvalidOperationException("should not be called")));
        var config = new BaselineSourceConfig { Type = BaselineSourceType.Local, LocalPath = path };

        var result = await loader.LoadAsync(config, CancellationToken.None);

        Assert.True(result.Symbols.ContainsKey("UNIT_A"));
        Assert.True(result.FileTypeMap.ContainsKey("data/xml/units.xml"));
    }

    [Fact]
    public async Task LoadAsync_Local_FileMissing_ReturnsEmpty()
    {
        var loader = Build(new MockFileSystem(), new FakeHttpHandler(_ =>
            throw new InvalidOperationException("should not be called")));
        var config = new BaselineSourceConfig
        {
            Type = BaselineSourceType.Local,
            LocalPath = "/nonexistent/path.bin"
        };

        var result = await loader.LoadAsync(config, CancellationToken.None);

        Assert.Same(BaselineIndex.Empty, result);
    }

    [Fact]
    public async Task LoadAsync_Local_NullPath_ReturnsEmpty()
    {
        var loader = Build(new MockFileSystem(), new FakeHttpHandler(_ =>
            throw new InvalidOperationException("should not be called")));
        var config = new BaselineSourceConfig { Type = BaselineSourceType.Local, LocalPath = null };

        var result = await loader.LoadAsync(config, CancellationToken.None);

        Assert.Same(BaselineIndex.Empty, result);
    }

    [Fact]
    public async Task LoadAsync_Local_CorruptFile_ReturnsEmpty()
    {
        var path = "/baselines/corrupt.bin";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
            { [path] = new(new byte[] { 0x00, 0x01, 0x02 }) });
        var loader = Build(fs, new FakeHttpHandler(_ =>
            throw new InvalidOperationException("should not be called")));
        var config = new BaselineSourceConfig { Type = BaselineSourceType.Local, LocalPath = path };

        var result = await loader.LoadAsync(config, CancellationToken.None);

        Assert.Same(BaselineIndex.Empty, result);
    }

    [Fact]
    public async Task LoadAsync_Local_WrongSchemaVersion_ReturnsEmpty()
    {
        var path = "/baselines/stale.bin";
        var bytes = SerializeRawDto(new SerializedBaseline
            { SchemaVersion = SerializedBaseline.CurrentSchemaVersion + 99 });
        var fs = new MockFileSystem(new Dictionary<string, MockFileData> { [path] = new(bytes) });
        var loader = Build(fs, new FakeHttpHandler(_ =>
            throw new InvalidOperationException("should not be called")));
        var config = new BaselineSourceConfig { Type = BaselineSourceType.Local, LocalPath = path };

        var result = await loader.LoadAsync(config, CancellationToken.None);

        Assert.Same(BaselineIndex.Empty, result);
    }

    // ── HTTP ────────────────────────────────────────────────────────────────

    [Fact]
    public async Task LoadAsync_Http_Success_ReturnsDeserializedBaseline()
    {
        var baseline = MakeBaseline();
        var bytes = Serialize(baseline);
        var fs = new MockFileSystem();
        var handler = new FakeHttpHandler(_ =>
            new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(bytes) });
        var loader = Build(fs, handler);
        var config = new BaselineSourceConfig
        {
            Type = BaselineSourceType.Http,
            Url = "https://example.com/foc-baseline.bin"
        };

        var result = await loader.LoadAsync(config, CancellationToken.None);

        Assert.True(result.Symbols.ContainsKey("UNIT_A"));
    }

    [Fact]
    public async Task LoadAsync_Http_Success_CachesResponseToDisk()
    {
        var baseline = MakeBaseline();
        var bytes = Serialize(baseline);
        var fs = new MockFileSystem();
        var handler = new FakeHttpHandler(_ =>
            new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(bytes) });
        var loader = Build(fs, handler);
        var config = new BaselineSourceConfig
        {
            Type = BaselineSourceType.Http,
            Url = "https://example.com/foc-baseline.bin"
        };

        await loader.LoadAsync(config, CancellationToken.None);

        var cacheFile = CacheFile("https://example.com/foc-baseline.bin");
        Assert.True(fs.File.Exists(cacheFile));
    }

    [Fact]
    public async Task LoadAsync_Http_DownloadFails_CacheExists_ReturnsCachedBaseline()
    {
        var baseline = MakeBaseline();
        var bytes = Serialize(baseline);
        var cacheFile = CacheFile("https://example.com/foc-baseline.bin");
        var fs = new MockFileSystem(new Dictionary<string, MockFileData> { [cacheFile] = new(bytes) });
        var handler = new FakeHttpHandler(_ => throw new HttpRequestException("network error"));
        var loader = Build(fs, handler);
        var config = new BaselineSourceConfig
        {
            Type = BaselineSourceType.Http,
            Url = "https://example.com/foc-baseline.bin"
        };

        var result = await loader.LoadAsync(config, CancellationToken.None);

        Assert.True(result.Symbols.ContainsKey("UNIT_A"));
    }

    [Fact]
    public async Task LoadAsync_Http_DownloadFails_NoCacheExists_ReturnsEmpty()
    {
        var fs = new MockFileSystem();
        var handler = new FakeHttpHandler(_ => throw new HttpRequestException("network error"));
        var loader = Build(fs, handler);
        var config = new BaselineSourceConfig
        {
            Type = BaselineSourceType.Http,
            Url = "https://example.com/foc-baseline.bin"
        };

        var result = await loader.LoadAsync(config, CancellationToken.None);

        Assert.Same(BaselineIndex.Empty, result);
    }

    [Fact]
    public async Task LoadAsync_Http_WrongSchemaVersion_NoCacheExists_ReturnsEmpty()
    {
        var bytes = SerializeRawDto(new SerializedBaseline
            { SchemaVersion = SerializedBaseline.CurrentSchemaVersion + 99 });
        var fs = new MockFileSystem();
        var handler = new FakeHttpHandler(_ =>
            new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(bytes) });
        var loader = Build(fs, handler);
        var config = new BaselineSourceConfig
        {
            Type = BaselineSourceType.Http,
            Url = "https://example.com/foc-baseline.bin"
        };

        var result = await loader.LoadAsync(config, CancellationToken.None);

        Assert.Same(BaselineIndex.Empty, result);
    }

    [Fact]
    public async Task LoadAsync_Http_WrongSchemaVersion_CacheExists_FallsBackToCache()
    {
        var staleBytes = SerializeRawDto(new SerializedBaseline
            { SchemaVersion = SerializedBaseline.CurrentSchemaVersion + 99 });
        var cachedBaseline = MakeBaseline();
        var cachedBytes = Serialize(cachedBaseline);
        var cacheFile = CacheFile("https://example.com/foc-baseline.bin");
        var fs = new MockFileSystem(new Dictionary<string, MockFileData> { [cacheFile] = new(cachedBytes) });
        var handler = new FakeHttpHandler(_ =>
            new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(staleBytes) });
        var loader = Build(fs, handler);
        var config = new BaselineSourceConfig
        {
            Type = BaselineSourceType.Http,
            Url = "https://example.com/foc-baseline.bin"
        };

        var result = await loader.LoadAsync(config, CancellationToken.None);

        Assert.True(result.Symbols.ContainsKey("UNIT_A"));
    }

    [Fact]
    public async Task LoadAsync_Http_Success_RecordsNetwork()
    {
        var recorder = new ServerStatusRecorder();
        var bytes = Serialize(MakeBaseline());
        var loader = Build(new MockFileSystem(), new FakeHttpHandler(_ =>
            new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(bytes) }), recorder: recorder);

        await loader.LoadAsync(HttpSource, CancellationToken.None);

        Assert.Equal(StatusAssetSource.Network, recorder.BaselineSource);
    }

    [Fact]
    public async Task LoadAsync_Http_DownloadFails_CacheExists_RecordsCache()
    {
        var recorder = new ServerStatusRecorder();
        var cacheFile = CacheFile("https://example.com/foc-baseline.bin");
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
            { [cacheFile] = new(Serialize(MakeBaseline())) });
        var loader = Build(fs, new FakeHttpHandler(_ => throw new HttpRequestException("network error")),
            recorder: recorder);

        await loader.LoadAsync(HttpSource, CancellationToken.None);

        Assert.Equal(StatusAssetSource.Cache, recorder.BaselineSource);
    }

    [Fact]
    public async Task LoadAsync_Http_NothingUsable_RecordsEmpty()
    {
        var recorder = new ServerStatusRecorder();
        var loader = Build(new MockFileSystem(),
            new FakeHttpHandler(_ => throw new HttpRequestException("network error")), recorder: recorder);

        await loader.LoadAsync(HttpSource, CancellationToken.None);

        Assert.Equal(StatusAssetSource.Empty, recorder.BaselineSource);
    }

    [Fact]
    public async Task LoadAsync_Local_Loaded_RecordsLocal()
    {
        var recorder = new ServerStatusRecorder();
        var fs = new MockFileSystem();
        fs.AddFile("C:\\b.bin", new MockFileData(Serialize(MakeBaseline())));
        var loader = Build(fs, new FakeHttpHandler(_ => new HttpResponseMessage(HttpStatusCode.NotFound)),
            recorder: recorder);

        await loader.LoadAsync(
            new BaselineSourceConfig { Type = BaselineSourceType.Local, LocalPath = "C:\\b.bin" },
            CancellationToken.None);

        Assert.Equal(StatusAssetSource.Local, recorder.BaselineSource);
    }

    [Fact]
    public async Task LoadAsync_Local_Missing_RecordsEmpty()
    {
        var recorder = new ServerStatusRecorder();
        var loader = Build(new MockFileSystem(),
            new FakeHttpHandler(_ => new HttpResponseMessage(HttpStatusCode.NotFound)), recorder: recorder);

        await loader.LoadAsync(
            new BaselineSourceConfig { Type = BaselineSourceType.Local, LocalPath = "C:\\missing.bin" },
            CancellationToken.None);

        Assert.Equal(StatusAssetSource.Empty, recorder.BaselineSource);
    }

    // ── helpers ──────────────────────────────────────────────────────────────

    private static BaselineLoader Build(MockFileSystem fs, FakeHttpHandler handler,
        ILogger<BaselineLoader>? logger = null, ServerStatusRecorder? recorder = null)
    {
        var client = new HttpClient(handler);
        // The same fake answers the release listing; an explicit URL never asks for one.
        var locations = new BaselineLocationResolver(
            new SchemaReleaseResolver(client, NullLogger<SchemaReleaseResolver>.Instance), new FileHelper(fs),
            NullLogger<BaselineLocationResolver>.Instance);
        return new BaselineLoader(client, locations, new FileHelper(fs),
            logger ?? NullLogger<BaselineLoader>.Instance, recorder ?? new ServerStatusRecorder(),
            new NullCrossProcessLock());
    }

    // ── the official source is the newest release ────────────────────────────

    private static HttpResponseMessage Ok(byte[] bytes)
    {
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(bytes) };
    }

    /// <summary>A release is one file for good: its copy is read, and nothing is asked of the network for it.</summary>
    [Fact]
    public async Task Http_ACachedRelease_LoadsWithoutADownload()
    {
        var tag = $"v{SerializedBaseline.CurrentSchemaVersion}.1.0";
        var tagUrl = $"https://raw.githubusercontent.com/AlamoEngine-Tools/eaw-baseline/refs/tags/{tag}/" +
                     "foc/aet-pg-swg-lsp-foc-baseline.aet";
        var releases = JsonSerializer.Serialize(new[] { new { tag_name = tag, draft = false, prerelease = false } });
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [CacheFile(tagUrl, tag)] = new(Serialize(MakeBaseline()))
        });
        var downloads = 0;
        var handler = new FakeHttpHandler(request =>
        {
            if (request.RequestUri!.ToString().Contains("/releases"))
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(releases) };
            downloads++;
            return Ok(Serialize(MakeBaseline()));
        });
        var recorder = new ServerStatusRecorder();

        var baseline = await Build(fs, handler, recorder: recorder)
            .LoadAsync(new BaselineSourceConfig(), CancellationToken.None);

        Assert.True(baseline.Symbols.ContainsKey("UNIT_A"));
        Assert.Equal(0, downloads);
        Assert.Equal(StatusAssetSource.Cache, recorder.BaselineSource);
    }

    /// <summary>Two addresses that end in one file name used to share one copy, and the last read answered for both.</summary>
    [Fact]
    public async Task Http_TwoAddressesWithOneFileName_KeepTwoCopies()
    {
        var fs = new MockFileSystem();
        var loader = Build(fs, new FakeHttpHandler(_ => Ok(Serialize(MakeBaseline()))));

        foreach (var host in new[] { "one.example.com", "two.example.com" })
            await loader.LoadAsync(
                new BaselineSourceConfig { Type = BaselineSourceType.Http, Url = $"https://{host}/foc-baseline.bin" },
                CancellationToken.None);

        Assert.Equal(2, fs.Directory.GetFiles(CacheDir).Length);
    }

    [Fact]
    public async Task Http_DownloadFails_ACopyUnderTheNameOfEarlierVersions_StillLoads()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [Path.Combine(CacheDir, "foc-baseline.bin")] = new(Serialize(MakeBaseline()))
        });
        var loader = Build(fs, new FakeHttpHandler(_ => throw new HttpRequestException("network error")));

        var baseline = await loader.LoadAsync(HttpSource, CancellationToken.None);

        Assert.True(baseline.Symbols.ContainsKey("UNIT_A"));
    }

    [Fact]
    public async Task Http_Success_ReplacesTheCopyUnderTheNameOfEarlierVersions()
    {
        var earlier = Path.Combine(CacheDir, "foc-baseline.bin");
        var fs = new MockFileSystem(new Dictionary<string, MockFileData> { [earlier] = new([0x00]) });
        var loader = Build(fs, new FakeHttpHandler(_ => Ok(Serialize(MakeBaseline()))));

        await loader.LoadAsync(HttpSource, CancellationToken.None);

        Assert.False(fs.File.Exists(earlier));
        Assert.True(fs.File.Exists(CacheFile("https://example.com/foc-baseline.bin")));
    }

    [Fact]
    public async Task Http_EmptyUrl_LoadsTheFileAtTheNewestReleasesTag()
    {
        var dto = SerializedBaseline.CurrentSchemaVersion;
        var tagUrl = $"https://raw.githubusercontent.com/AlamoEngine-Tools/eaw-baseline/refs/tags/v{dto}.1.0/" +
                     "foc/aet-pg-swg-lsp-foc-baseline.aet";
        var releases = JsonSerializer.Serialize(new[]
        {
            new { tag_name = $"v{dto}.1.0", draft = false, prerelease = false }
        });
        var handler = new FakeHttpHandler(request =>
        {
            var url = request.RequestUri!.ToString();
            if (url.Contains("/releases"))
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(releases) };
            return url == tagUrl
                ? new HttpResponseMessage(HttpStatusCode.OK)
                    { Content = new ByteArrayContent(Serialize(MakeBaseline())) }
                : new HttpResponseMessage(HttpStatusCode.NotFound);
        });
        var recorder = new ServerStatusRecorder();
        var loader = Build(new MockFileSystem(), handler, recorder: recorder);

        var baseline = await loader.LoadAsync(new BaselineSourceConfig(), CancellationToken.None);

        Assert.True(baseline.Symbols.ContainsKey("UNIT_A"));
        Assert.Equal(StatusAssetSource.Network, recorder.BaselineSource);
    }

    // ── a baseline that predates behaviours ──────────────────────────────────
    //
    // It still loads, because the key is additive. But every shipped object then answers "no
    // behaviours", so anything asking what an object IS gets nothing for the whole base game -
    // a feature quietly doing nothing, which is the kind of thing that should not be silent.

    [Fact]
    public async Task LoadAsync_BaselineWithoutBehaviors_WarnsOnce()
    {
        var logger = new ListLogger<BaselineLoader>();
        var fs = new MockFileSystem();
        fs.AddFile("C:\\b.bin", new MockFileData(Serialize(MakeBaseline())));
        var loader = Build(fs, new FakeHttpHandler(_ => new HttpResponseMessage(HttpStatusCode.NotFound)), logger);

        var result = await loader.LoadAsync(
            new BaselineSourceConfig { Type = BaselineSourceType.Local, LocalPath = "C:\\b.bin" },
            TestContext.Current.CancellationToken);

        Assert.Single(result.Symbols);
        var warning = Assert.Single(logger.Entries, e => e.Level == LogLevel.Warning);
        Assert.Contains("no behaviours", warning.Message);
    }

    [Fact]
    public async Task LoadAsync_BaselineWithBehaviors_IsSilent()
    {
        var logger = new ListLogger<BaselineLoader>();
        var baseline = MakeBaseline();
        var withBehaviors = baseline with
        {
            Symbols = baseline.Symbols.SetItem("UNIT_A",
                [baseline.Symbols["UNIT_A"][0] with { Behaviors = ["DUMMY_STARSHIP"] }])
        };
        var fs = new MockFileSystem();
        fs.AddFile("C:\\b.bin", new MockFileData(Serialize(withBehaviors)));
        var loader = Build(fs, new FakeHttpHandler(_ => new HttpResponseMessage(HttpStatusCode.NotFound)), logger);

        await loader.LoadAsync(
            new BaselineSourceConfig { Type = BaselineSourceType.Local, LocalPath = "C:\\b.bin" },
            TestContext.Current.CancellationToken);

        Assert.DoesNotContain(logger.Entries, e => e.Level == LogLevel.Warning);
    }

    // An empty baseline is its own, already-reported problem; saying it also has no behaviours adds
    // a second warning for one cause.
    [Fact]
    public async Task LoadAsync_EmptyBaseline_DoesNotWarnAboutBehaviors()
    {
        var logger = new ListLogger<BaselineLoader>();
        var loader = Build(new MockFileSystem(),
            new FakeHttpHandler(_ => new HttpResponseMessage(HttpStatusCode.NotFound)), logger);

        await loader.LoadAsync(
            new BaselineSourceConfig { Type = BaselineSourceType.Local, LocalPath = "C:\\missing.bin" },
            TestContext.Current.CancellationToken);

        Assert.DoesNotContain(logger.Entries, e => e.Message.Contains("no behaviours"));
    }

    private sealed record LogEntry(LogLevel Level, string Message);

    private sealed class ListLogger<T> : ILogger<T>
    {
        public List<LogEntry> Entries { get; } = [];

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
            Entries.Add(new LogEntry(logLevel, formatter(state, exception)));
        }
    }

    private sealed class FakeHttpHandler(Func<HttpRequestMessage, HttpResponseMessage> respond)
        : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request, CancellationToken ct)
        {
            ct.ThrowIfCancellationRequested();
            return Task.FromResult(respond(request));
        }
    }
}
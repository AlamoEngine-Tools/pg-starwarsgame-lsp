// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions;
using System.IO.Abstractions.TestingHelpers;
using System.Net;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Lua;
using PG.StarWarsGame.LSP.Lua.Schema;
using PG.StarWarsGame.LSP.Schema;
using PG.StarWarsGame.LSP.Schema.Cache;
using PG.StarWarsGame.LSP.Schema.Providers;
using PG.StarWarsGame.LSP.Schema.Versioning;
using PG.StarWarsGame.LSP.Server.Startup;
using PG.StarWarsGame.LSP.Server.Status;

namespace PG.StarWarsGame.LSP.Server.Tests.Startup;

public sealed class SchemaBootstrapperTest
{
    // ── schema releases ──────────────────────────────────────────────────────

    private const string ApiHost = "api.github.com";

    [Fact]
    public async Task LoadAsync_HttpSource_StartsEaWAndLuaDownloadsInParallel()
    {
        // Barrier: blocks every HTTP request until at least 2 have started.
        // EaW schema = 1+ requests (first is _index.json); Lua schema = 1 request.
        // If sequential, the first request blocks here waiting for a second that never
        // starts - deadlock. If parallel, both fire, the barrier opens, all requests
        // get (failure) responses and both branches degrade gracefully.
        var handler = new BarrierHttpHandler(2);
        var bootstrapper = Build(new FakeHttpClientFactory(handler));

        var bootTask = bootstrapper.LoadAsync(CancellationToken.None);
        var timeout = Task.Delay(TimeSpan.FromSeconds(5), TestContext.Current.CancellationToken);
        var first = await Task.WhenAny(bootTask, timeout);

        Assert.True(first == bootTask,
            "EaW schema and Lua schema downloads appear to run sequentially (barrier deadlocked)");
    }

    // ── schema version gate ──────────────────────────────────────────────────

    // A schema the server cannot support is the one failure the user must be told about: nothing
    // works and the log is not where they will look.
    [Fact]
    public async Task LoadAsync_SchemaMajorNotSupported_TellsTheUserAndLoadsNothing()
    {
        var notifier = new RecordingUserNotifier();
        var bootstrapper = Build(
            new FakeHttpClientFactory(new ManifestHttpHandler("""{ "schemaVersion": "99.0.0" }""")),
            notifier, out var proxy);

        await bootstrapper.LoadAsync(CancellationToken.None);

        Assert.Empty(proxy.AllTags);
        var message = Assert.Single(notifier.Errors);
        Assert.Contains("99.0.0", message);
        Assert.Contains("update", message, StringComparison.OrdinalIgnoreCase);
    }

    // Every schema published before schemaVersion existed omits it; warning about that would fire
    // for every current user, so it must stay silent.
    [Fact]
    public async Task LoadAsync_UnversionedSchema_SaysNothingToTheUser()
    {
        var notifier = new RecordingUserNotifier();
        var bootstrapper = Build(
            new FakeHttpClientFactory(new ManifestHttpHandler("""{ "tags": [] }""")),
            notifier, out _);

        await bootstrapper.LoadAsync(CancellationToken.None);

        Assert.Empty(notifier.Errors);
    }

    // An older major is refused as well, and the remedy is the schema's, not the extension's.
    [Fact]
    public async Task LoadAsync_SchemaMajorRetired_NamesBothVersionsAndThatTheSchemaIsOld()
    {
        var notifier = new RecordingUserNotifier();
        var bootstrapper = Build(
            new FakeHttpClientFactory(new ManifestHttpHandler("""{ "schemaVersion": "2.3.1" }""")),
            notifier, out var proxy);

        await bootstrapper.LoadAsync(CancellationToken.None);

        Assert.Empty(proxy.AllTags);
        var message = Assert.Single(notifier.Errors);
        Assert.Contains("2.3.1", message);
        Assert.Contains(SchemaVersionGate.SupportedRange, message);
        Assert.Contains("schema is updated", message);
    }

    // ── what the bug report is told ──────────────────────────────────────────

    // The provider that ran is dropped once the proxy is configured, and its version check with it,
    // so without this a report could not say which schema the server was actually running.
    [Fact]
    public async Task LoadAsync_RecordsTheSourceAndTheVersionCheck()
    {
        var recorder = new ServerStatusRecorder();
        var bootstrapper = Build(
            new FakeHttpClientFactory(new ManifestHttpHandler("""{ "schemaVersion": "99.0.0" }""")),
            new RecordingUserNotifier(), out _, recorder: recorder);

        await bootstrapper.LoadAsync(CancellationToken.None);

        Assert.Equal(StatusSchemaSource.CustomUrl, recorder.SchemaSource);
        Assert.Equal(SchemaVersionCompatibility.Unsupported, recorder.SchemaCheck?.Compatibility);
        Assert.Equal("99.0.0", recorder.SchemaCheck?.DeclaredVersion);
    }

    private static RoutingHttpHandler ReleaseServer(string releasesJson, string manifestJson = """{ "tags": [] }""")
    {
        return new RoutingHttpHandler(request => request.RequestUri!.Host == ApiHost
            ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(releasesJson) }
            : request.RequestUri.AbsolutePath.EndsWith("_index.json")
                ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(manifestJson) }
                : new HttpResponseMessage(HttpStatusCode.NotFound));
    }

    [Fact]
    public async Task LoadAsync_DefaultSource_ReadsTheNewestReleaseFromItsTag()
    {
        var recorder = new ServerStatusRecorder();
        var handler = ReleaseServer("""[{ "tag_name": "v3.1.0" }, { "tag_name": "v3.2.0" }]""");
        var bootstrapper = Build(new FakeHttpClientFactory(handler), new RecordingUserNotifier(), out _,
            "", recorder);

        await bootstrapper.LoadAsync(CancellationToken.None);

        Assert.Contains(handler.Urls, u => u.EndsWith("/refs/tags/v3.2.0/eaw/_index.json"));
        Assert.Equal(StatusSchemaSource.Release, recorder.SchemaSource);
        // First load with an empty cache: rebuilt from the network.
        Assert.False(recorder.SchemaFromCache);
    }

    // The Lua API ships in the same repository, so it must come from the same release.
    [Fact]
    public async Task LoadAsync_DefaultSource_ReadsTheLuaApiFromTheSameTag()
    {
        var handler = ReleaseServer("""[{ "tag_name": "v3.2.0" }]""");
        var bootstrapper = Build(new FakeHttpClientFactory(handler), new RecordingUserNotifier(), out _, "");

        await bootstrapper.LoadAsync(CancellationToken.None);

        Assert.Contains(handler.Urls, u => u.EndsWith("/refs/tags/v3.2.0/lua/api.d.lua"));
    }

    [Fact]
    public async Task LoadAsync_DefaultSource_NoRelease_ReadsTheDefaultBranch()
    {
        var recorder = new ServerStatusRecorder();
        var handler = ReleaseServer("[]");
        var bootstrapper = Build(new FakeHttpClientFactory(handler), new RecordingUserNotifier(), out _,
            "", recorder);

        await bootstrapper.LoadAsync(CancellationToken.None);

        Assert.Contains(handler.Urls, u => u.EndsWith("/refs/heads/main/eaw/_index.json"));
        Assert.Equal(StatusSchemaSource.Branch, recorder.SchemaSource);
    }

    [Fact]
    public async Task LoadAsync_ExplicitUrl_NeverAsksForReleases()
    {
        var handler = ReleaseServer("""[{ "tag_name": "v3.2.0" }]""");
        var bootstrapper = Build(new FakeHttpClientFactory(handler), new RecordingUserNotifier(), out _);

        await bootstrapper.LoadAsync(CancellationToken.None);

        Assert.DoesNotContain(handler.Urls, u => u.Contains(ApiHost));
    }

    // ── the Lua stub files ───────────────────────────────────────────────────
    // The schema repository's lua/ directory holds several stub files, listed by lua/_files.json.
    // Every listed file is read, from the same release as the XML schema; a release from before
    // the manifest existed still has api.d.lua alone.

    private static RoutingHttpHandler StubServer(IReadOnlyDictionary<string, string> luaFiles, bool manifest = true,
        string? entryPoints = null, string? releases = null)
    {
        return new RoutingHttpHandler(request =>
        {
            if (releases is not null && request.RequestUri!.Host == ApiHost) return Ok(releases);
            var path = request.RequestUri!.AbsolutePath;
            if (path.EndsWith("/lua/_files.json"))
                return manifest
                    ? Ok(
                        $$"""{ "files": [{{string.Join(", ", luaFiles.Keys.Select(k => $"\"{k}\""))}}]{{(entryPoints is null ? "" : ", \"entryPoints\": \"entrypoints.json\"")}} }""")
                    : new HttpResponseMessage(HttpStatusCode.NotFound);
            if (entryPoints is not null && path.EndsWith("/lua/entrypoints.json"))
                return Ok(entryPoints);
            foreach (var (name, content) in luaFiles)
                if (path.EndsWith("/lua/" + name))
                    return Ok(content);
            return path.EndsWith("_index.json")
                ? Ok("""{ "tags": [] }""")
                : new HttpResponseMessage(HttpStatusCode.NotFound);
        });

        static HttpResponseMessage Ok(string body)
        {
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body) };
        }
    }

    [Fact]
    public async Task LoadAsync_Http_ReadsEveryStubFileTheManifestLists()
    {
        var handler = StubServer(new Dictionary<string, string>
        {
            ["api.d.lua"] = "function Find_Player(name) end\n",
            ["stdlib.d.lua"] = "function tostring(v) end\n"
        });
        var bootstrapper = Build(new FakeHttpClientFactory(handler), new RecordingUserNotifier(), out _,
            out var lua);

        await bootstrapper.LoadAsync(CancellationToken.None);

        Assert.Contains(handler.Urls, u => u.EndsWith("/lua/_files.json"));
        Assert.Contains("Find_Player", lua.AllFunctionNames);
        Assert.Contains("tostring", lua.AllFunctionNames);
    }

    // Functions a script defines for the game or a library to call: documentation, no declared global.
    private const string EntryPointsJson = """
                                           { "entryPoints": [
                                             { "name": "main", "caller": "engine", "kinds": ["object", "story"], "description": "The script's thread." },
                                             { "name": "Definitions", "caller": "library", "libraries": ["PGStateMachine"], "kinds": ["object"],
                                               "description": "The script's own setup." }
                                           ] }
                                           """;

    [Fact]
    public async Task LoadAsync_Http_ReadsTheEntryPointsTheManifestNames()
    {
        var handler = StubServer(new Dictionary<string, string> { ["api.d.lua"] = "function Find_Player(name) end\n" },
            entryPoints: EntryPointsJson);
        var bootstrapper = Build(new FakeHttpClientFactory(handler), new RecordingUserNotifier(), out _,
            out var lua);

        await bootstrapper.LoadAsync(CancellationToken.None);

        Assert.Equal(LuaEntryPointCaller.ENGINE, lua.GetEntryPoint("main")?.Caller);
        Assert.Equal(["PGStateMachine"], lua.GetEntryPoint("Definitions")!.Libraries);
        Assert.DoesNotContain("main", lua.DeclaredGlobalNames);
    }

    [Fact]
    public void LoadLuaSchemaFromDisk_ReadsTheEntryPointsTheManifestNames()
    {
        var fs = new MockFileSystem();
        fs.AddFile(@"C:\schema\lua\_files.json",
            new MockFileData("""{ "files": ["api.d.lua"], "entryPoints": "entrypoints.json" }"""));
        fs.AddFile(@"C:\schema\lua\api.d.lua", new MockFileData("function Find_Player(name) end\n"));
        fs.AddFile(@"C:\schema\lua\entrypoints.json", new MockFileData(EntryPointsJson));
        var bootstrapper = Build(new FakeHttpClientFactory(StubServer(new Dictionary<string, string>())),
            new RecordingUserNotifier(), out _, out var lua, fileSystem: fs);

        bootstrapper.LoadLuaSchemaFromDisk(@"C:\schema\eaw");

        Assert.Equal("The script's thread.", lua.GetEntryPoint("MAIN")?.Description);
        Assert.Null(lua.GetEntryPoint("Find_Player"));
    }

    [Fact]
    public async Task LoadAsync_Http_NoManifest_ReadsTheApiFileAlone()
    {
        var handler = StubServer(new Dictionary<string, string>
        {
            ["api.d.lua"] = "function Find_Player(name) end\n"
        }, false);
        var bootstrapper = Build(new FakeHttpClientFactory(handler), new RecordingUserNotifier(), out _,
            out var lua);

        await bootstrapper.LoadAsync(CancellationToken.None);

        Assert.Contains(handler.Urls, u => u.EndsWith("/lua/api.d.lua"));
        Assert.Contains("Find_Player", lua.AllFunctionNames);
    }

    // ── the stubs that were fetched before ───────────────────────────────────
    // The schema of a cached release is read without a request, but its stubs were asked for at every
    // start: on a network that swallows requests each of those ran into its timeout, one after another.

    private const string OneRelease = """[{ "tag_name": "v3.2.0" }]""";

    private static readonly IReadOnlyDictionary<string, string> TwoStubs = new Dictionary<string, string>
    {
        ["api.d.lua"] = "function Find_Player(name) end\n",
        ["stdlib.d.lua"] = "function tostring(v) end\n"
    };

    /// <summary>One start over a disk that keeps what the starts before it fetched.</summary>
    private static async Task<(LuaApiSchemaProxy Lua, LuaStubLocation Stubs)> StartAsync(MockFileSystem disk,
        RoutingHttpHandler server, string url)
    {
        var stubs = new LuaStubLocation();
        await Build(new FakeHttpClientFactory(server), new RecordingUserNotifier(), out _, out var lua, url,
            fileSystem: disk, stubs: stubs).LoadAsync(CancellationToken.None);
        return (lua, stubs);
    }

    private static void AssertKnowsBothStubs((LuaApiSchemaProxy Lua, LuaStubLocation Stubs) start)
    {
        Assert.Superset(new HashSet<string> { "Find_Player", "tostring" }, start.Lua.AllFunctionNames.ToHashSet());
        Assert.Equal("The script's thread.", start.Lua.GetEntryPoint("main")?.Description);
        Assert.Equal(TwoStubs.Keys, start.Stubs.Files);
        Assert.NotNull(start.Stubs.Directory);
    }

    [Fact]
    public async Task LoadAsync_AReleaseThatWasFetchedBefore_AsksForNoStub()
    {
        var disk = new MockFileSystem();
        await StartAsync(disk, StubServer(TwoStubs, entryPoints: EntryPointsJson, releases: OneRelease), "");

        var server = StubServer(TwoStubs, entryPoints: EntryPointsJson, releases: OneRelease);
        AssertKnowsBothStubs(await StartAsync(disk, server, ""));

        Assert.DoesNotContain(server.Urls, url => url.Contains("/lua/"));
    }

    // A branch moves, so its stubs are asked for. One request without an answer is enough to read the
    // ones from the last start; every further one would wait as long again.
    [Theory]
    [InlineData("", 0)]
    [InlineData("https://example.com/eaw/", 1)]
    public async Task LoadAsync_WithoutANetwork_ReadsTheStubsOfTheLastStart(string url, int stubRequests)
    {
        var disk = new MockFileSystem();
        await StartAsync(disk, StubServer(TwoStubs, entryPoints: EntryPointsJson, releases: OneRelease), url);

        var silent = new RoutingHttpHandler(_ => throw new TaskCanceledException("The request timed out."));
        AssertKnowsBothStubs(await StartAsync(disk, silent, url));

        Assert.Equal(stubRequests, silent.Urls.Count(asked => asked.Contains("/lua/")));
    }

    // A download that ended half way leaves no manifest behind, so the set is not taken for whole.
    [Fact]
    public async Task LoadAsync_AReleaseWhoseStubsCameInPart_IsAskedForAgain()
    {
        var disk = new MockFileSystem();
        var whole = StubServer(TwoStubs, entryPoints: EntryPointsJson, releases: OneRelease);
        var partial = new RoutingHttpHandler(request => request.RequestUri!.AbsolutePath.EndsWith("/lua/stdlib.d.lua")
            ? new HttpResponseMessage(HttpStatusCode.ServiceUnavailable)
            : whole.Answer(request));
        await StartAsync(disk, partial, "");

        AssertKnowsBothStubs(await StartAsync(disk, whole, ""));
    }

    // Nor does it replace the manifest of the set before it, on a source that moves: the last whole set
    // is still the one to read when the source does not answer.
    [Fact]
    public async Task LoadAsync_ABranchWhoseNewStubsCameInPart_KeepsTheLastWholeSet()
    {
        const string url = "https://example.com/eaw/";
        var disk = new MockFileSystem();
        await StartAsync(disk, StubServer(TwoStubs, entryPoints: EntryPointsJson), url);

        var grown = StubServer(new Dictionary<string, string>(TwoStubs) { ["units.d.lua"] = "function Spawn() end\n" },
            entryPoints: EntryPointsJson);
        await StartAsync(disk, new RoutingHttpHandler(request =>
            request.RequestUri!.AbsolutePath.EndsWith("/lua/units.d.lua")
                ? new HttpResponseMessage(HttpStatusCode.ServiceUnavailable)
                : grown.Answer(request)), url);

        var silent = new RoutingHttpHandler(_ => throw new TaskCanceledException("The request timed out."));
        AssertKnowsBothStubs(await StartAsync(disk, silent, url));
    }

    // A source that stopped listing its stubs answers, and with nothing: what an earlier state of it
    // listed is not read.
    [Fact]
    public async Task LoadAsync_ASourceThatNoLongerHasAManifest_ReadsTheApiFileAlone()
    {
        const string url = "https://example.com/eaw/";
        var disk = new MockFileSystem();
        await StartAsync(disk, StubServer(TwoStubs, entryPoints: EntryPointsJson), url);

        var (lua, stubs) = await StartAsync(disk, StubServer(TwoStubs, false), url);

        Assert.Equal(["api.d.lua"], stubs.Files);
        Assert.DoesNotContain("tostring", lua.AllFunctionNames);
    }

    // ── what comes from outside ──────────────────────────────────────────────
    // The Lua manifest's names are joined to the cache's folder and to the source's address, like the
    // schema manifest's. One that lists a file its folder cannot hold is refused whole.

    private static readonly string SchemaCacheRoot = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".aetswg", "schema");

    private static RoutingHttpHandler ServerWithLuaManifest(string luaManifest)
    {
        return new RoutingHttpHandler(request =>
        {
            var path = request.RequestUri!.AbsolutePath;
            if (path.EndsWith("_index.json")) return Ok("""{ "tags": [] }""");
            if (path.EndsWith("/lua/_files.json")) return Ok(luaManifest);
            return path.EndsWith("/lua/api.d.lua")
                ? Ok("function Find_Player(name) end\n")
                : Ok("function From_Outside() end\n");
        });

        static HttpResponseMessage Ok(string body)
        {
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body) };
        }
    }

    [Theory]
    [InlineData("""{ "files": ["api.d.lua", "../x.lua"] }""")]
    [InlineData("""{ "files": ["api.d.lua", "C:/x.lua"] }""")]
    [InlineData("""{ "files": ["api.d.lua", "/x.lua"] }""")]
    [InlineData("""{ "files": ["api.d.lua", "x.exe"] }""")]
    [InlineData("""{ "files": ["api.d.lua"], "entryPoints": "../x.json" }""")]
    [InlineData("""{ "files": ["api.d.lua"], "libraries": { "PGBase": "../x.lua" } }""")]
    public async Task LoadAsync_Http_ALuaManifestThatListsAFileItsFolderCannotHold_IsRefusedAndReadsTheApiFileAlone(
        string luaManifest)
    {
        var fs = new MockFileSystem();
        var handler = ServerWithLuaManifest(luaManifest);
        var stubs = new LuaStubLocation();
        var bootstrapper = Build(new FakeHttpClientFactory(handler), new RecordingUserNotifier(), out _,
            out var lua, fileSystem: fs, stubs: stubs);

        await bootstrapper.LoadAsync(CancellationToken.None);

        Assert.DoesNotContain(handler.Urls, u => u.Contains("/x."));
        Assert.Contains("Find_Player", lua.AllFunctionNames);
        Assert.DoesNotContain("From_Outside", lua.AllFunctionNames);
        Assert.Equal(["api.d.lua"], stubs.Files);
        Assert.Empty(stubs.Libraries);
        Assert.NotEmpty(fs.AllFiles);
        Assert.All(fs.AllFiles, file => Assert.StartsWith(SchemaCacheRoot + Path.DirectorySeparatorChar, file));
    }

    [Fact]
    public void LoadLuaSchemaFromDisk_AManifestThatListsAFileOutsideItsFolder_ReadsTheApiFileAlone()
    {
        var fs = new MockFileSystem();
        fs.AddFile(@"C:\schema\lua\_files.json",
            new MockFileData("""{ "files": ["api.d.lua", "../outside.lua"] }"""));
        fs.AddFile(@"C:\schema\lua\api.d.lua", new MockFileData("function Find_Player(name) end\n"));
        fs.AddFile(@"C:\schema\outside.lua", new MockFileData("function From_Outside() end\n"));
        var bootstrapper = Build(new FakeHttpClientFactory(StubServer(new Dictionary<string, string>())),
            new RecordingUserNotifier(), out _, out var lua, fileSystem: fs);

        bootstrapper.LoadLuaSchemaFromDisk(@"C:\schema\eaw");

        Assert.Contains("Find_Player", lua.AllFunctionNames);
        Assert.DoesNotContain("From_Outside", lua.AllFunctionNames);
    }

    // The Lua stubs of two sources never share a folder: the analyzer reads them from there, and two
    // servers on two releases overwrote each other's.
    [Fact]
    public async Task LoadAsync_Http_KeepsTheStubsInTheFolderOfTheirSource()
    {
        var fs = new MockFileSystem();
        var stubsOfOne = new LuaStubLocation();
        var stubsOfOther = new LuaStubLocation();
        var handler = ServerWithLuaManifest("""{ "files": ["api.d.lua"] }""");

        await Build(new FakeHttpClientFactory(handler), new RecordingUserNotifier(), out _, out _,
            "https://one.test/eaw/", fileSystem: fs, stubs: stubsOfOne).LoadAsync(CancellationToken.None);
        await Build(new FakeHttpClientFactory(handler), new RecordingUserNotifier(), out _, out _,
            "https://other.test/eaw/", fileSystem: fs, stubs: stubsOfOther).LoadAsync(CancellationToken.None);

        Assert.NotEqual(stubsOfOne.Directory, stubsOfOther.Directory);
        Assert.True(fs.File.Exists(Path.Combine(stubsOfOne.Directory!, "api.d.lua")));
        Assert.True(fs.File.Exists(Path.Combine(stubsOfOther.Directory!, "api.d.lua")));
    }

    // A download that does not hash to what its manifest declares is not loaded, and nothing works
    // without a schema: the reader is told, as for a schema of the wrong version.
    [Fact]
    public async Task LoadAsync_Http_FilesThatDoNotHashToTheManifests_TellsTheUserAndLoadsNothing()
    {
        var notifier = new RecordingUserNotifier();
        var handler = new RoutingHttpHandler(request =>
            new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(request.RequestUri!.AbsolutePath.EndsWith("_index.json")
                    ? """{ "schemaVersion": "3.0.0", "tags": ["tags/Unit.yaml"], "baselineHash": "0000" }"""
                    : "tags:\n  - tag: Mass\n    type: Float\n")
            });
        var bootstrapper = Build(new FakeHttpClientFactory(handler), notifier, out var proxy);

        await bootstrapper.LoadAsync(CancellationToken.None);

        Assert.Empty(proxy.AllTags);
        Assert.Contains("checksum", Assert.Single(notifier.Errors));
    }

    [Fact]
    public async Task LoadAsync_Http_AManifestThatCannotBeRead_NamesItsAddress()
    {
        var notifier = new RecordingUserNotifier();
        var bootstrapper = Build(
            new FakeHttpClientFactory(new ManifestHttpHandler("""{ "tags": ["../x.yaml"] }""")),
            notifier, out var proxy);

        await bootstrapper.LoadAsync(CancellationToken.None);

        Assert.Empty(proxy.AllTags);
        Assert.Contains("https://example.com/eaw/_index.json", Assert.Single(notifier.Errors));
    }

    // The disk loader is exercised directly: the local XML provider around it needs a file-system
    // watcher the mock file system does not have, and the stubs do not depend on it.
    // Measured: the setting pointed at the schema repository's root instead of its eaw folder; the
    // server loaded 0 tags and no Lua stubs, said so only in its log, and every feature stayed dead.
    [Fact]
    public async Task LoadAsync_LocalFolderWithoutSchema_TellsTheUser()
    {
        // A real folder: the local provider watches it, which the mock file system cannot.
        var repoRoot = Path.Combine(Path.GetTempPath(), "aet-schema-root-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Path.Combine(repoRoot, "eaw"));
        try
        {
            var notifier = new RecordingUserNotifier();
            var bootstrapper = Build(new FakeHttpClientFactory(StubServer(new Dictionary<string, string>())),
                notifier, out _, out _, fileSystem: new FileSystem(),
                source: new SchemaSourceConfig { Type = SchemaSourceType.Local, LocalPath = repoRoot });

            await bootstrapper.LoadAsync(CancellationToken.None);

            var message = Assert.Single(notifier.Errors);
            Assert.Contains(repoRoot, message);
            Assert.Contains("aet-eaw-edit.lsp.schema.localPath", message);
        }
        finally
        {
            Directory.Delete(repoRoot, true);
        }
    }

    // A manifest that cannot be read is named, so the file to fix is in the message.
    [Fact]
    public async Task LoadAsync_LocalManifestUnreadable_NamesTheManifest()
    {
        // A real folder: the local provider watches it, which the mock file system cannot.
        var schema = Path.Combine(Path.GetTempPath(), "aet-schema-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(schema);
        File.WriteAllText(Path.Combine(schema, "_index.json"), "{ this is not json");
        try
        {
            var notifier = new RecordingUserNotifier();
            var bootstrapper = Build(new FakeHttpClientFactory(StubServer(new Dictionary<string, string>())),
                notifier, out _, out _, fileSystem: new FileSystem(),
                source: new SchemaSourceConfig { Type = SchemaSourceType.Local, LocalPath = schema });

            await bootstrapper.LoadAsync(CancellationToken.None);

            Assert.Contains(notifier.Errors, e => e.Contains(Path.Combine(schema, "_index.json")));
        }
        finally
        {
            Directory.Delete(schema, true);
        }
    }

    [Fact]
    public void LoadLuaSchemaFromDisk_ReadsEveryStubFileTheManifestLists()
    {
        var fs = new MockFileSystem();
        fs.AddFile(@"C:\schema\lua\_files.json", new MockFileData("""{ "files": ["api.d.lua", "stdlib.d.lua"] }"""));
        fs.AddFile(@"C:\schema\lua\api.d.lua", new MockFileData("function Find_Player(name) end\n"));
        fs.AddFile(@"C:\schema\lua\stdlib.d.lua", new MockFileData("function tostring(v) end\n"));
        var bootstrapper = Build(new FakeHttpClientFactory(StubServer(new Dictionary<string, string>())),
            new RecordingUserNotifier(), out _, out var lua, fileSystem: fs);

        bootstrapper.LoadLuaSchemaFromDisk(@"C:\schema\eaw");

        Assert.Contains("Find_Player", lua.AllFunctionNames);
        Assert.Contains("tostring", lua.AllFunctionNames);
    }

    [Fact]
    public void LoadLuaSchemaFromDisk_NoManifest_ReadsTheApiFileAlone()
    {
        var fs = new MockFileSystem();
        fs.AddFile(@"C:\schema\lua\api.d.lua", new MockFileData("function Find_Player(name) end\n"));
        var bootstrapper = Build(new FakeHttpClientFactory(StubServer(new Dictionary<string, string>())),
            new RecordingUserNotifier(), out _, out var lua, fileSystem: fs);

        bootstrapper.LoadLuaSchemaFromDisk(@"C:\schema\eaw");

        Assert.Contains("Find_Player", lua.AllFunctionNames);
    }

    [Fact]
    public void LoadLuaSchemaFromDisk_ListedFileMissing_LoadsTheOthers()
    {
        var fs = new MockFileSystem();
        fs.AddFile(@"C:\schema\lua\_files.json", new MockFileData("""{ "files": ["api.d.lua", "stdlib.d.lua"] }"""));
        fs.AddFile(@"C:\schema\lua\api.d.lua", new MockFileData("function Find_Player(name) end\n"));
        var bootstrapper = Build(new FakeHttpClientFactory(StubServer(new Dictionary<string, string>())),
            new RecordingUserNotifier(), out _, out var lua, fileSystem: fs);

        bootstrapper.LoadLuaSchemaFromDisk(@"C:\schema\eaw");

        Assert.Contains("Find_Player", lua.AllFunctionNames);
    }

    // The analyzer reads a library's stub only where no layer ships the library, so it needs to know
    // which stub stands in for which module - and every other stub, the engine's, for every script.
    [Fact]
    public void LoadLuaSchemaFromDisk_RecordsTheStubFiles_AndWhichStandInForALibrary()
    {
        var fs = new MockFileSystem();
        fs.AddFile(@"C:\schema\lua\_files.json", new MockFileData(
            """{ "files": ["api.d.lua", "pgbase.d.lua"], "libraries": { "PGBase": "pgbase.d.lua" } }"""));
        fs.AddFile(@"C:\schema\lua\api.d.lua", new MockFileData("function Find_Player(name) end\n"));
        fs.AddFile(@"C:\schema\lua\pgbase.d.lua", new MockFileData("function TestValid(wrapper) end\n"));
        var stubs = new LuaStubLocation();
        var bootstrapper = Build(new FakeHttpClientFactory(StubServer(new Dictionary<string, string>())),
            new RecordingUserNotifier(), out _, out _, fileSystem: fs, stubs: stubs);

        bootstrapper.LoadLuaSchemaFromDisk(@"C:\schema\eaw");

        Assert.Equal(@"C:\schema\lua", stubs.Directory);
        Assert.Equal(["api.d.lua", "pgbase.d.lua"], stubs.Files);
        Assert.Equal("pgbase.d.lua", stubs.Libraries["pgbase"]);
    }

    private static SchemaBootstrapper Build(IHttpClientFactory factory)
    {
        return Build(factory, new RecordingUserNotifier(), out _);
    }

    private static SchemaBootstrapper Build(
        IHttpClientFactory factory, IUserNotifier notifier, out SchemaProviderProxy proxy,
        string url = "https://example.com/eaw/", ServerStatusRecorder? recorder = null)
    {
        return Build(factory, notifier, out proxy, out _, url, recorder);
    }

    private static SchemaBootstrapper Build(
        IHttpClientFactory factory, IUserNotifier notifier, out SchemaProviderProxy proxy,
        out LuaApiSchemaProxy luaProxy,
        string url = "https://example.com/eaw/", ServerStatusRecorder? recorder = null,
        IFileSystem? fileSystem = null, SchemaSourceConfig? source = null, LuaStubLocation? stubs = null)
    {
        IFileSystem fs = fileSystem ?? new MockFileSystem();
        var fileHelper = new FileHelper(fs);
        var config = new FakeConfigProvider(new LspConfiguration
        {
            SchemaSource = source ?? new SchemaSourceConfig
            {
                Type = SchemaSourceType.Http,
                Url = url
            }
        });

        var cache = new SchemaCacheStore(fileHelper, new NullCrossProcessLock(), NullLogger<SchemaCacheStore>.Instance);
        var locations = new SchemaLocationResolver(
            new SchemaReleaseResolver(factory.CreateClient(nameof(SchemaReleaseResolver)),
                NullLogger<SchemaReleaseResolver>.Instance),
            cache, NullLogger<SchemaLocationResolver>.Instance);

        proxy = new SchemaProviderProxy();
        luaProxy = new LuaApiSchemaProxy();
        return new SchemaBootstrapper(
            config,
            proxy,
            luaProxy,
            fs,
            fileHelper,
            factory,
            cache,
            locations,
            notifier,
            NullLogger<SchemaBootstrapper>.Instance,
            NullLogger<LocalFileSchemaProvider>.Instance,
            NullLogger<HttpSchemaProvider>.Instance,
            recorder ?? new ServerStatusRecorder(),
            stubs ?? new LuaStubLocation(), TestCatalogues.English);
    }

    // ── helpers ──────────────────────────────────────────────────────────────

    /// <summary>Answers through a delegate and records every URL asked for.</summary>
    private sealed class RoutingHttpHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        public List<string> Urls { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request, CancellationToken cancellationToken)
        {
            lock (Urls)
            {
                Urls.Add(request.RequestUri!.ToString());
            }

            return Task.FromResult(respond(request));
        }

        /// <summary>The answer alone, for a server that answers most requests as this one does.</summary>
        public HttpResponseMessage Answer(HttpRequestMessage request)
        {
            return respond(request);
        }
    }

    /// <summary>Serves the given manifest for _index.json and 404s everything else.</summary>
    private sealed class ManifestHttpHandler(string manifestJson) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request, CancellationToken cancellationToken)
        {
            return Task.FromResult(request.RequestUri!.AbsolutePath.EndsWith("_index.json")
                ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(manifestJson) }
                : new HttpResponseMessage(HttpStatusCode.NotFound));
        }
    }

    private sealed class FakeConfigProvider(LspConfiguration config) : ILspConfigurationProvider
    {
        public LspConfiguration Current => config;

        public void LoadFrom(object? initializationOptions)
        {
        }
    }

    private sealed class FakeHttpClientFactory(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name)
        {
            return new HttpClient(handler);
        }
    }

    /// <summary>
    ///     Blocks each request until <paramref name="releaseAfter" /> requests have started,
    ///     then releases all (with 503 - both bootstrappers degrade gracefully on failure).
    /// </summary>
    private sealed class BarrierHttpHandler(int releaseAfter) : HttpMessageHandler
    {
        private readonly TaskCompletionSource _barrier =
            new(TaskCreationOptions.RunContinuationsAsynchronously);

        private int _startCount;

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request, CancellationToken ct)
        {
            if (Interlocked.Increment(ref _startCount) >= releaseAfter)
                _barrier.TrySetResult();

            await _barrier.Task.WaitAsync(ct);

            return new HttpResponseMessage(HttpStatusCode.ServiceUnavailable);
        }
    }
}

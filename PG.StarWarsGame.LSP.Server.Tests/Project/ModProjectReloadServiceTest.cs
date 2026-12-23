// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Concurrent;
using System.Collections.Immutable;
using System.IO.Abstractions;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Assets.Icons;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Project;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Localisation;
using PG.StarWarsGame.LSP.Lua.Analyzer;
using PG.StarWarsGame.LSP.Server.Icons;
using PG.StarWarsGame.LSP.Server.Localisation;
using PG.StarWarsGame.LSP.Server.Project;
using PG.StarWarsGame.LSP.Server.Startup;
using PG.StarWarsGame.LSP.Server.Status;
using System.IO.Abstractions.TestingHelpers;

namespace PG.StarWarsGame.LSP.Server.Tests.Project;

public sealed class ModProjectReloadServiceTest
{
    private static readonly WorkspaceConfiguration SampleConfig =
        new(["/ws/data/xml"], ["/ws/data/scripts"], [], ["/ws/data/art", "/ws/data/audio"], null);

    /// <summary>
    ///     The service over the collaborators a test names; the rest are recording doubles that
    ///     nothing asserts on, since every dependency is required (#305).
    /// </summary>
    private static ModProjectReloadService Create(
        IProjectConfigurationResolver resolver,
        IWorkspaceIndexer indexer,
        ILocalisationLoader localisation,
        IProjectLayerMap layerMap,
        IGameIndexService index,
        IUserNotifier notifier,
        ILogger<ModProjectReloadService> logger,
        IClientRefreshNotifier? refresh = null,
        IIconCatalogProvider? icons = null,
        ServerStatusRecorder? status = null,
        IHeapTrimmer? heapTrimmer = null,
        ILuaAnalyzerStarter? luaAnalyzer = null,
        IBaselineBootstrapper? baseline = null,
        IStartupNotifier? scans = null,
        IFileHelper? fileHelper = null,
        PgprojMigrationOffer? migrationOffer = null)
    {
        fileHelper ??= new FileHelper(new MockFileSystem());
        return new ModProjectReloadService(
            resolver, indexer, localisation, layerMap, index, notifier, logger,
            refresh ?? new RecordingClientRefreshNotifier(),
            migrationOffer ?? new PgprojMigrationOffer(fileHelper, new DecliningPrompt(), notifier,
                NullLogger<PgprojMigrationOffer>.Instance, ResxMessageCatalog.Server("en")),
            icons ?? new CountingIconCatalogProvider(),
            status ?? new ServerStatusRecorder(),
            heapTrimmer ?? new RecordingHeapTrimmer(),
            luaAnalyzer ?? new RecordingAnalyzerStarter(),
            ResxMessageCatalog.Server("en"),
            baseline ?? new RecordingBaselineBootstrapper(),
            scans ?? new RecordingStartupNotifier(),
            fileHelper);
    }

    private sealed class DecliningPrompt : IPgprojMigrationPrompt
    {
        public Task<bool> ProposeAsync(PgprojMigrationProposal proposal, CancellationToken ct)
        {
            return Task.FromResult(false);
        }
    }

    private static (ModProjectReloadService Service, RecordingIndexer Indexer, ListLogger Logger) Build(
        WorkspaceConfiguration? resolved, IIconCatalogProvider? icons = null)
    {
        var (service, indexer, logger, _) = BuildWithBaseline(resolved, true, icons);
        return (service, indexer, logger);
    }

    // A loaded baseline is the ordinary case, so Build assumes one; only the tests that are ABOUT the
    // baseline gate say otherwise.
    private static (ModProjectReloadService Service, RecordingIndexer Indexer, ListLogger Logger,
        RecordingUserNotifier Notifier) BuildWithBaseline(
            WorkspaceConfiguration? resolved, bool baselineLoaded, IIconCatalogProvider? icons = null,
            ServerStatusRecorder? status = null)
    {
        var indexer = new RecordingIndexer();
        var logger = new ListLogger();
        var notifier = new RecordingUserNotifier();
        var service = Create(
            new FakeResolver(resolved), indexer, new NullLocalisationLoader(),
            new RecordingLayerMap(), new FakeGameIndexService(IndexWithBaseline(baselineLoaded)),
            notifier, logger, icons: icons, status: status);
        return (service, indexer, logger, notifier);
    }

    // The project itself is fine here, so the resolver records it as valid; what the report must
    // show instead is that indexing was refused, or it reads as a healthy project with no symbols.
    [Fact]
    public async Task LoadAsync_ProjectFileFound_WithoutABaseline_RecordsTheRefusal()
    {
        var status = new ServerStatusRecorder();
        var (service, _, _, _) = BuildWithBaseline(SampleConfig, false, status: status);

        await service.LoadAsync(["/ws"], CancellationToken.None);

        Assert.True(status.ProjectDetected);
        Assert.Equal(ProjectProblem.BaselineRefused, status.ProjectProblem);
    }

    // The project names the game, and the baseline is the game's: a project switched to EaW must
    // not be indexed against the expansion's objects.
    [Fact]
    public async Task LoadAsync_LoadsTheBaselineOfTheProjectsGame()
    {
        var baseline = new RecordingBaselineBootstrapper();
        var service = Create(
            new FakeResolver(SampleConfig with { Game = TargetGame.EAW }), new RecordingIndexer(),
            new NullLocalisationLoader(), new RecordingLayerMap(), LoadedIndex(), new RecordingUserNotifier(),
            new ListLogger(), baseline: baseline);

        await service.LoadAsync(["/ws"], CancellationToken.None);

        Assert.Equal([TargetGame.EAW], baseline.Games);
    }

    private sealed class RecordingBaselineBootstrapper : IBaselineBootstrapper
    {
        public List<TargetGame> Games { get; } = [];

        public Task LoadAsync(TargetGame game, CancellationToken ct)
        {
            Games.Add(game);
            return Task.CompletedTask;
        }
    }

    // ── heap trim ────────────────────────────────────────────────────────────
    //
    // MEASURED 2026-10-04: the parallel bulk parse left about 200 MB of fragmentation in gen2 that
    // a cold start then idled on for the session. One compacting collection after the load, never
    // on a request path, and not after a load that indexed nothing.

    [Fact]
    public async Task LoadAsync_AfterASuccessfulLoad_TrimsTheHeapOnce()
    {
        var trimmer = new RecordingHeapTrimmer();
        var service = Create(
            new FakeResolver(SampleConfig), new RecordingIndexer(), new NullLocalisationLoader(),
            new RecordingLayerMap(), LoadedIndex(), new RecordingUserNotifier(), new ListLogger(),
            heapTrimmer: trimmer);

        await service.LoadAsync(["/ws"], CancellationToken.None);

        Assert.Equal(["workspace load"], trimmer.Reasons);
    }

    [Fact]
    public async Task LoadAsync_HandsTheLayersToTheLuaAnalyzer()
    {
        var analyzer = new RecordingAnalyzerStarter();
        var service = Create(
            new FakeResolver(SampleConfig), new RecordingIndexer(), new NullLocalisationLoader(),
            new RecordingLayerMap(), LoadedIndex(), new RecordingUserNotifier(), new ListLogger(),
            luaAnalyzer: analyzer);

        await service.LoadAsync(["/ws"], CancellationToken.None);

        Assert.Same(SampleConfig.Layers, Assert.Single(analyzer.Configured));
    }

    [Fact]
    public async Task ReloadAsync_TrimsTheHeapAgain()
    {
        var trimmer = new RecordingHeapTrimmer();
        var service = Create(
            new FakeResolver(SampleConfig), new RecordingIndexer(), new NullLocalisationLoader(),
            new RecordingLayerMap(), LoadedIndex(), new RecordingUserNotifier(), new ListLogger(),
            heapTrimmer: trimmer);
        await service.LoadAsync(["/ws"], CancellationToken.None);

        await service.ReloadAsync(CancellationToken.None);

        Assert.Equal(2, trimmer.Reasons.Count);
    }

    [Fact]
    public async Task LoadAsync_WhenNothingWasIndexed_DoesNotTrim()
    {
        var trimmer = new RecordingHeapTrimmer();
        // No project file at all, and a project refused for want of a baseline: neither parsed anything.
        var noProject = Create(
            new FakeResolver(null), new RecordingIndexer(), new NullLocalisationLoader(),
            new RecordingLayerMap(), LoadedIndex(), new RecordingUserNotifier(), new ListLogger(),
            heapTrimmer: trimmer);
        var refused = Create(
            new FakeResolver(SampleConfig), new RecordingIndexer(), new NullLocalisationLoader(),
            new RecordingLayerMap(), new FakeGameIndexService(IndexWithBaseline(false)),
            new RecordingUserNotifier(), new ListLogger(), heapTrimmer: trimmer);

        await noProject.LoadAsync(["/ws"], CancellationToken.None);
        await refused.LoadAsync(["/ws"], CancellationToken.None);

        Assert.Empty(trimmer.Reasons);
    }

    // The tests that are not about the gate still have to get past it.
    private static FakeGameIndexService LoadedIndex()
    {
        return new FakeGameIndexService(IndexWithBaseline(true));
    }

    private static GameIndex IndexWithBaseline(bool loaded)
    {
        if (!loaded) return GameIndex.Empty;

        var symbol = new GameSymbol("SOME_UNIT", GameSymbolKind.XmlObject, "SpaceUnit",
            new FileOrigin("file:///baseline.xml", 0, null), null);
        return GameIndex.Empty with
        {
            Baseline = BaselineIndex.Empty with
            {
                Symbols = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty.Add(symbol.Id, [symbol])
            }
        };
    }

    [Fact]
    public async Task LoadAsync_NoProjectFile_DoesNotIndex()
    {
        var (service, indexer, _) = Build(null);

        await service.LoadAsync(["/ws"], CancellationToken.None);

        Assert.Null(indexer.LastConfig);
        Assert.Equal(0, indexer.IndexCallCount);
    }

    [Fact]
    public async Task LoadAsync_ProjectFileFound_WithoutABaseline_RefusesToIndex()
    {
        // A mod project without the shipped-game index cannot answer a cross-reference question, it
        // can only answer it wrongly: every object the game defines reads as missing. That is a
        // broken setup, so the server says so and indexes nothing rather than producing diagnostics
        // the author would have to learn to distrust.
        var (service, indexer, _, notifier) = BuildWithBaseline(SampleConfig, false);

        await service.LoadAsync(["/ws"], CancellationToken.None);

        Assert.Equal(0, indexer.IndexCallCount);
        var message = Assert.Single(notifier.Errors);
        Assert.Contains("baseline", message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task LoadAsync_ProjectFileFound_WithABaseline_IndexesAndSaysNothing()
    {
        var (service, indexer, _, notifier) = BuildWithBaseline(SampleConfig, true);

        await service.LoadAsync(["/ws"], CancellationToken.None);

        Assert.Equal(1, indexer.IndexCallCount);
        Assert.Empty(notifier.Errors);
    }

    [Fact]
    public async Task LoadAsync_ProjectFileFound_IndexesResolvedConfig()
    {
        var (service, indexer, _) = Build(SampleConfig);

        await service.LoadAsync(["/ws"], CancellationToken.None);

        Assert.NotNull(indexer.LastConfig);
        Assert.Equal(["/ws/data/xml"], indexer.LastConfig!.XmlDirectories);
        Assert.Equal(1, indexer.IndexCallCount);
        Assert.True(indexer.AssetCatalogApplied);
        Assert.True(indexer.BonesApplied);
    }

    [Fact]
    public async Task LoadAsync_KeepsTheConfigurationItLoaded()
    {
        var (service, _, _) = Build(SampleConfig);

        await service.LoadAsync(["/ws"], CancellationToken.None);

        Assert.Equal(["/ws/data/art", "/ws/data/audio"], service.LastWorkspaceConfig!.AssetRoots);
    }

    [Fact]
    public async Task ReloadAsync_BeforeLoadAsync_NoOpWithWarning()
    {
        var (service, indexer, logger) = Build(SampleConfig);

        await service.ReloadAsync(CancellationToken.None);

        Assert.Null(indexer.LastConfig);
        Assert.Contains(logger.Entries, e => e.Level == LogLevel.Warning);
    }

    [Fact]
    public async Task ReloadAsync_AfterLoad_ReindexesSameRoots()
    {
        var (service, indexer, _) = Build(SampleConfig);
        await service.LoadAsync(["/ws/a", "/ws/b"], CancellationToken.None);

        await service.ReloadAsync(CancellationToken.None);

        Assert.Equal(2, indexer.IndexCallCount);
        Assert.Equal(["/ws/a", "/ws/b"], indexer.LastRoots);
    }

    // A reload indexes the workspace again as startup does, so it ends as startup does: the client is
    // told the scan is complete, and refreshes what it built from the old index.
    [Fact]
    public async Task ReloadAsync_TellsTheClientTheScanIsComplete()
    {
        var scans = new RecordingStartupNotifier();
        var service = Create(new FakeResolver(SampleConfig), new RecordingIndexer(), new NullLocalisationLoader(),
            new RecordingLayerMap(), new FakeGameIndexService(IndexWithBaseline(true)), new RecordingUserNotifier(),
            new ListLogger(), scans: scans);
        await service.LoadAsync(["/ws"], CancellationToken.None);
        Assert.Equal(0, scans.CallCount);

        await service.ReloadAsync(CancellationToken.None);

        Assert.Equal(1, scans.CallCount);
    }

    private sealed class RecordingStartupNotifier : IStartupNotifier
    {
        public int CallCount { get; private set; }

        public void NotifyScanComplete()
        {
            CallCount++;
        }
    }

    // ── One load at a time ─────────────────────────────────────────────────────
    //
    // A load replaces the file-type registry, the layer map and four catalogs. Two that overlap replace
    // them under each other's indexing, and one after the other for a single change pays twice for the
    // slowest thing the server does.

    private const string ProjectFile = "/ws/mod.pgproj";

    private sealed record Rig(
        ModProjectReloadService Service,
        MockFileSystem Files,
        ProjectFileResolver Resolver,
        RecordingLocalisationLoader Localisation,
        PgprojMigrationOffer Offer)
    {
        /// <summary>The service as the watcher holds it.</summary>
        public IModProjectReloadService Watched => Service;
    }

    /// <summary>
    ///     The service over a project file on a file system the test can write to, resolved by reading
    ///     that file, as the real resolver does.
    /// </summary>
    private static Rig OverProjectFile(IWorkspaceIndexer indexer, bool baselineLoaded = true,
        IPgprojMigrationPrompt? prompt = null)
    {
        var files = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [ProjectFile] = new("{ \"name\": \"mod\" }")
        });
        var fileHelper = new FileHelper(files);
        var notifier = new RecordingUserNotifier();
        var offer = new PgprojMigrationOffer(fileHelper, prompt ?? new DecliningPrompt(), notifier,
            NullLogger<PgprojMigrationOffer>.Instance, ResxMessageCatalog.Server("en"));
        var resolver = new ProjectFileResolver(files);
        var localisation = new RecordingLocalisationLoader();
        var service = Create(resolver, indexer, localisation, new RecordingLayerMap(),
            new FakeGameIndexService(IndexWithBaseline(baselineLoaded)), notifier, new ListLogger(),
            fileHelper: fileHelper, migrationOffer: offer);
        return new Rig(service, files, resolver, localisation, offer);
    }

    /// <summary>The first load, let through the indexer's gate.</summary>
    private static async Task LoadThroughAsync(ModProjectReloadService service, GatedIndexer indexer)
    {
        indexer.Release();
        await service.LoadAsync(["/ws"], CancellationToken.None);
        await indexer.EnteredAsync();
    }

    [Fact]
    public async Task ReloadAsync_WhileAReloadRuns_WaitsForItsTurn()
    {
        var indexer = new GatedIndexer();
        var rig = OverProjectFile(indexer);
        await LoadThroughAsync(rig.Service, indexer);

        var first = rig.Service.ReloadAsync(CancellationToken.None);
        await indexer.EnteredAsync();
        var second = rig.Service.ReloadAsync(CancellationToken.None);

        Assert.Equal(2, indexer.Started);
        indexer.Release(2);
        await Task.WhenAll(first, second);
        Assert.Equal(3, indexer.Started);
        Assert.Equal(1, indexer.MostInside);
    }

    // The reload that waits starts after everything asked for it, so it reads what each of them changed.
    [Fact]
    public async Task ReloadAsync_AskedThreeTimesWhileOneRuns_RunsOnceMore()
    {
        var indexer = new GatedIndexer();
        var rig = OverProjectFile(indexer);
        await LoadThroughAsync(rig.Service, indexer);
        var running = rig.Service.ReloadAsync(CancellationToken.None);
        await indexer.EnteredAsync();

        var asked = new[]
        {
            rig.Service.ReloadAsync(CancellationToken.None),
            rig.Service.ReloadAsync(CancellationToken.None),
            rig.Service.ReloadAsync(CancellationToken.None)
        };
        indexer.Release(4);
        await running;
        await Task.WhenAll(asked);

        Assert.Equal(3, indexer.Started);
    }

    // The load of the startup is a load like any other.
    [Fact]
    public async Task ReloadAsync_WhileTheFirstLoadRuns_WaitsForItsTurn()
    {
        var indexer = new GatedIndexer();
        var rig = OverProjectFile(indexer);
        var load = rig.Service.LoadAsync(["/ws"], CancellationToken.None);
        await indexer.EnteredAsync();

        var reload = rig.Service.ReloadAsync(CancellationToken.None);

        Assert.Equal(1, indexer.Started);
        indexer.Release(2);
        await Task.WhenAll(load, reload);
        Assert.Equal(2, indexer.Started);
        Assert.Equal(1, indexer.MostInside);
    }

    // It reads the configuration a load replaces, and runs the loader that load ends with.
    [Fact]
    public async Task ReloadLocalisationAsync_WhileAReloadRuns_WaitsForItsTurn()
    {
        var indexer = new GatedIndexer();
        var rig = OverProjectFile(indexer);
        await LoadThroughAsync(rig.Service, indexer);
        var reload = rig.Service.ReloadAsync(CancellationToken.None);
        await indexer.EnteredAsync();

        var texts = rig.Service.ReloadLocalisationAsync(CancellationToken.None);

        Assert.Equal(1, rig.Localisation.LoadCallCount);
        indexer.Release();
        await Task.WhenAll(reload, texts);
        Assert.Equal(3, rig.Localisation.LoadCallCount);
    }

    // A command that writes the project file reloads itself, and the watcher reports the same write.
    [Fact]
    public async Task ReloadIfProjectFilesChangedAsync_FileHoldsWhatWasLoaded_DoesNotReload()
    {
        var indexer = new RecordingIndexer();
        var rig = OverProjectFile(indexer);
        await rig.Service.LoadAsync(["/ws"], CancellationToken.None);

        var reloaded = await rig.Watched.ReloadIfProjectFilesChangedAsync([ProjectFile], CancellationToken.None);

        Assert.False(reloaded);
        Assert.Equal(1, indexer.IndexCallCount);
    }

    [Fact]
    public async Task ReloadIfProjectFilesChangedAsync_FileChangedSinceTheLoad_Reloads()
    {
        var indexer = new RecordingIndexer();
        var rig = OverProjectFile(indexer);
        await rig.Service.LoadAsync(["/ws"], CancellationToken.None);
        rig.Files.File.WriteAllText(ProjectFile, "{ \"name\": \"renamed\" }");

        var reloaded = await rig.Watched.ReloadIfProjectFilesChangedAsync([ProjectFile], CancellationToken.None);

        Assert.True(reloaded);
        Assert.Equal(2, indexer.IndexCallCount);
    }

    // The reload it runs records what it read, so the next event for that text asks for nothing again.
    [Fact]
    public async Task ReloadIfProjectFilesChangedAsync_SecondEventForTheSameChange_DoesNotReloadAgain()
    {
        var indexer = new RecordingIndexer();
        var rig = OverProjectFile(indexer);
        await rig.Service.LoadAsync(["/ws"], CancellationToken.None);
        rig.Files.File.WriteAllText(ProjectFile, "{ \"name\": \"renamed\" }");
        await rig.Watched.ReloadIfProjectFilesChangedAsync([ProjectFile], CancellationToken.None);

        var again = await rig.Watched.ReloadIfProjectFilesChangedAsync([ProjectFile], CancellationToken.None);

        Assert.False(again);
        Assert.Equal(2, indexer.IndexCallCount);
    }

    [Fact]
    public async Task ReloadIfProjectFilesChangedAsync_FileIsGone_Reloads()
    {
        var rig = OverProjectFile(new RecordingIndexer());
        await rig.Service.LoadAsync(["/ws"], CancellationToken.None);
        rig.Files.File.Delete(ProjectFile);

        var reloaded = await rig.Watched.ReloadIfProjectFilesChangedAsync([ProjectFile], CancellationToken.None);

        Assert.True(reloaded);
        Assert.Equal(2, rig.Resolver.ResolveCount);
    }

    // A project file the load did not read may be one it would read now: a dependency that was missing.
    [Fact]
    public async Task ReloadIfProjectFilesChangedAsync_FileOfNoLayer_Reloads()
    {
        var indexer = new RecordingIndexer();
        var rig = OverProjectFile(indexer);
        await rig.Service.LoadAsync(["/ws"], CancellationToken.None);

        var reloaded = await rig.Watched.ReloadIfProjectFilesChangedAsync(
            [ProjectFile, "/ws/library/library.pgproj"], CancellationToken.None);

        Assert.True(reloaded);
        Assert.Equal(2, indexer.IndexCallCount);
    }

    // A load that was refused indexed nothing, and saving the project file again is how it is retried.
    [Fact]
    public async Task ReloadIfProjectFilesChangedAsync_AfterALoadThatWasRefused_Reloads()
    {
        var rig = OverProjectFile(new RecordingIndexer(), false);
        await rig.Service.LoadAsync(["/ws"], CancellationToken.None);

        var reloaded = await rig.Watched.ReloadIfProjectFilesChangedAsync([ProjectFile], CancellationToken.None);

        Assert.True(reloaded);
        Assert.Equal(2, rig.Resolver.ResolveCount);
    }

    // Nor is a load that failed half way the last one: what it read is not what the index holds.
    [Fact]
    public async Task ReloadIfProjectFilesChangedAsync_AfterALoadThatFailedWhileIndexing_Reloads()
    {
        var indexer = new RecordingIndexer { FailNext = new IOException("a file could not be read") };
        var rig = OverProjectFile(indexer);
        await Assert.ThrowsAsync<IOException>(() => rig.Service.LoadAsync(["/ws"], CancellationToken.None));

        var reloaded = await rig.Watched.ReloadIfProjectFilesChangedAsync([ProjectFile], CancellationToken.None);

        Assert.True(reloaded);
        Assert.Equal(2, indexer.IndexCallCount);
    }

    // The event of a command's write arrives while the reload that command asked for still runs, before
    // that reload has recorded what it read. The comparison waits for its turn.
    [Fact]
    public async Task ReloadIfProjectFilesChangedAsync_AskedWhileTheReloadOfThatWriteRuns_DoesNotReload()
    {
        var indexer = new GatedIndexer();
        var rig = OverProjectFile(indexer);
        await LoadThroughAsync(rig.Service, indexer);

        rig.Files.File.WriteAllText(ProjectFile, "{ \"name\": \"renamed\" }");
        var command = rig.Service.ReloadAsync(CancellationToken.None);
        await indexer.EnteredAsync();
        var watcher = rig.Watched.ReloadIfProjectFilesChangedAsync([ProjectFile], CancellationToken.None);
        indexer.Release(2);
        await command;

        Assert.False(await watcher);
        Assert.Equal(2, indexer.Started);
    }

    // A command's reload is never the watcher's question: it joins the reload that waits and makes it run.
    [Fact]
    public async Task ReloadAsync_AskedWhileTheWatchersRequestWaits_Reloads()
    {
        var indexer = new GatedIndexer();
        var rig = OverProjectFile(indexer);
        await LoadThroughAsync(rig.Service, indexer);
        var running = rig.Service.ReloadAsync(CancellationToken.None);
        await indexer.EnteredAsync();

        var watcher = rig.Watched.ReloadIfProjectFilesChangedAsync([ProjectFile], CancellationToken.None);
        var command = rig.Service.ReloadAsync(CancellationToken.None);
        indexer.Release(3);
        await Task.WhenAll(running, command);

        Assert.True(await watcher);
        Assert.Equal(3, indexer.Started);
    }

    // The question whether to update an older project file stays open until it is answered. It is asked
    // after the load's turn has ended, so the next reload does not wait for the answer.
    [Fact]
    public async Task ReloadAsync_WhileTheUpdateQuestionIsOpen_TheNextReloadRuns()
    {
        var prompt = new WaitingPrompt();
        var indexer = new RecordingIndexer();
        var rig = OverProjectFile(indexer, prompt: prompt);
        await rig.Service.LoadAsync(["/ws"], CancellationToken.None);
        rig.Offer.Migrated(ProjectFile, JsonNode.Parse("{}")!, []);

        var asking = rig.Service.ReloadAsync(CancellationToken.None);
        await prompt.Asked.WaitAsync(TimeSpan.FromSeconds(30));
        await rig.Service.ReloadAsync(CancellationToken.None).WaitAsync(TimeSpan.FromSeconds(30));

        Assert.Equal(3, indexer.IndexCallCount);
        prompt.Answer(false);
        await asking;
    }

    /// <summary>Resolves the configuration by reading the project file, stamping the layer with what it read.</summary>
    private sealed class ProjectFileResolver(IFileSystem files) : IProjectConfigurationResolver
    {
        public int ResolveCount { get; private set; }

        public WorkspaceConfiguration? Resolve(IReadOnlyList<string> roots)
        {
            ResolveCount++;
            if (!files.File.Exists(ProjectFile)) return null;

            var text = files.File.ReadAllText(ProjectFile);
            return SampleConfig with
            {
                Layers =
                [
                    new ProjectLayer(0, "mod", SampleConfig.XmlDirectories, SampleConfig.ScriptRoots, [],
                        SampleConfig.AssetRoots, null, ProjectFile)
                    {
                        ProjectFileHash = ContentHasher.Hash(text)
                    }
                ]
            };
        }
    }

    /// <summary>
    ///     Holds each load inside its indexing until the test lets it go, and counts the loads that were
    ///     inside at once.
    /// </summary>
    private sealed class GatedIndexer : IWorkspaceIndexer
    {
        private readonly SemaphoreSlim _entered = new(0);
        private readonly SemaphoreSlim _released = new(0);
        private int _inside;
        private int _mostInside;
        private int _started;

        public int Started => Volatile.Read(ref _started);
        public int MostInside => Volatile.Read(ref _mostInside);

        public void PreScanMetafiles(WorkspaceConfiguration config, IReadOnlyList<string> roots)
        {
        }

        public async Task<int> IndexDocumentsAsync(WorkspaceConfiguration config, CancellationToken ct,
            Action<int, int>? progress = null)
        {
            Interlocked.Increment(ref _started);
            var inside = Interlocked.Increment(ref _inside);
            int seen;
            do
            {
                seen = Volatile.Read(ref _mostInside);
            } while (inside > seen && Interlocked.CompareExchange(ref _mostInside, inside, seen) != seen);

            _entered.Release();
            await _released.WaitAsync(CancellationToken.None);
            Interlocked.Decrement(ref _inside);
            return 0;
        }

        public void ApplyDynamicEnumCatalog(IReadOnlyList<string> xmlRoots)
        {
        }

        public void ApplyAssetCatalog(WorkspaceConfiguration config)
        {
        }

        public void ApplyModelBoneCatalog(WorkspaceConfiguration config)
        {
        }

        public void RefreshModels(IReadOnlyCollection<string> changedPaths, WorkspaceConfiguration config)
        {
        }

        /// <summary>Waits until one more load has entered its indexing.</summary>
        public async Task EnteredAsync()
        {
            Assert.True(await _entered.WaitAsync(TimeSpan.FromSeconds(30)), "No load entered its indexing.");
        }

        /// <summary>Lets that many loads leave their indexing, now or when they get there.</summary>
        public void Release(int loads = 1)
        {
            _released.Release(loads);
        }
    }

    /// <summary>A question that stays open until the test answers it.</summary>
    private sealed class WaitingPrompt : IPgprojMigrationPrompt
    {
        private readonly TaskCompletionSource<bool> _answer =
            new(TaskCreationOptions.RunContinuationsAsynchronously);

        private readonly TaskCompletionSource _asked = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public Task Asked => _asked.Task;

        public Task<bool> ProposeAsync(PgprojMigrationProposal proposal, CancellationToken ct)
        {
            _asked.TrySetResult();
            return _answer.Task;
        }

        public void Answer(bool accepted)
        {
            _answer.TrySetResult(accepted);
        }
    }

    [Fact]
    public async Task ReloadLocalisationAsync_BeforeLoadAsync_NoOpWithWarning()
    {
        var (service, _, logger) = Build(SampleConfig);

        await service.ReloadLocalisationAsync(CancellationToken.None);

        Assert.Contains(logger.Entries, e => e.Level == LogLevel.Warning);
    }

    [Fact]
    public async Task ReloadLocalisationAsync_AfterLoad_ReloadsLocalisationOnly()
    {
        var localisation = new RecordingLocalisationLoader();
        var indexer = new RecordingIndexer();
        var service = Create(
            new FakeResolver(SampleConfig), indexer, localisation, new RecordingLayerMap(), LoadedIndex(),
            new RecordingUserNotifier(), new ListLogger());
        await service.LoadAsync(["/ws"], CancellationToken.None);
        var indexCallsAfterLoad = indexer.IndexCallCount;
        var localisationCallsAfterLoad = localisation.LoadCallCount;

        await service.ReloadLocalisationAsync(CancellationToken.None);

        // Only the localisation loader ran again - the full XML/Lua/asset/bone/enum indexer did not.
        Assert.Equal(indexCallsAfterLoad, indexer.IndexCallCount);
        Assert.Equal(localisationCallsAfterLoad + 1, localisation.LoadCallCount);
        Assert.Same(SampleConfig, localisation.LastConfig);
    }

    [Fact]
    public async Task ReloadLocalisationAsync_AfterLoad_AsksClientToRefreshDerivedState()
    {
        // #45: localisation-backed inlay hints (loca-key annotations) and code lenses are computed
        // once, when the client asks. A localisation-only reload changes their content without any
        // document edit, so unless the server pushes a refresh the client keeps rendering the stale
        // set until something else makes it re-request - e.g. opening another file.
        var refresh = new RecordingClientRefreshNotifier();
        var service = Create(
            new FakeResolver(SampleConfig), new RecordingIndexer(), new RecordingLocalisationLoader(),
            new RecordingLayerMap(), LoadedIndex(), new RecordingUserNotifier(), new ListLogger(), refresh);
        await service.LoadAsync(["/ws"], CancellationToken.None);
        var before = refresh.CallCount;

        await service.ReloadLocalisationAsync(CancellationToken.None);

        Assert.Equal(before + 1, refresh.CallCount);
    }

    [Fact]
    public async Task ReloadLocalisationAsync_BeforeLoadAsync_DoesNotRefreshClient()
    {
        var refresh = new RecordingClientRefreshNotifier();
        var service = Create(
            new FakeResolver(SampleConfig), new RecordingIndexer(), new RecordingLocalisationLoader(),
            new RecordingLayerMap(), LoadedIndex(), new RecordingUserNotifier(), new ListLogger(), refresh);

        await service.ReloadLocalisationAsync(CancellationToken.None);

        Assert.Equal(0, refresh.CallCount);
    }

    [Fact]
    public async Task LoadAsync_PublishesConfigLayersToLayerMapBeforeIndexing()
    {
        var layerMap = new RecordingLayerMap();
        var indexer = new RecordingIndexer();
        var layers = new List<ProjectLayer>
        {
            new(0, "Core", ["/ws/dep/xml"], [], [], [], null),
            new(1, "Root", ["/ws/data/xml"], [], [], [], null)
        };
        var config = SampleConfig with { Layers = layers };
        var service = Create(
            new FakeResolver(config), indexer, new NullLocalisationLoader(), layerMap, LoadedIndex(),
            new RecordingUserNotifier(), new ListLogger());

        await service.LoadAsync(["/ws"], CancellationToken.None);

        Assert.NotNull(layerMap.LastLayers);
        Assert.Equal(["Core", "Root"], layerMap.LastLayers!.Select(l => l.Name));
    }

    // ── Icon catalog invalidation ────────────────────────────────────────────

    /// <summary>
    ///     Resolving the workspace again drops the cached icon catalog.
    /// </summary>
    /// <remarks>
    ///     The catalog is built lazily on first request and cached against the roots it was built
    ///     from, and <c>Invalidate</c> had NO production caller. So anything that asked for an icon
    ///     during the workspace scan - a preview restored when the window opened - built a catalog
    ///     from the fallback root, before any project was resolved, and that one answered for the
    ///     rest of the session: baseline icons only. Measured as the sibling of the same fault in
    ///     the encyclopedia layout, which reported vanilla's 262 width before the scan and the
    ///     mod's 340 after it.
    /// </remarks>
    [Fact]
    public async Task ReloadAsync_DropsTheCachedIconCatalog()
    {
        var icons = new CountingIconCatalogProvider();
        var (service, _, _) = Build(SampleConfig, icons);

        await service.LoadAsync(["/ws"], CancellationToken.None);

        Assert.Equal(1, icons.Invalidations);
    }

    /// <summary>Every reload drops it again; a later one must not be skipped as redundant.</summary>
    [Fact]
    public async Task ReloadAsync_DropsItOnEveryReload()
    {
        var icons = new CountingIconCatalogProvider();
        var (service, _, _) = Build(SampleConfig, icons);

        await service.LoadAsync(["/ws"], CancellationToken.None);
        await service.ReloadAsync(CancellationToken.None);

        Assert.Equal(2, icons.Invalidations);
    }

    private sealed class RecordingAnalyzerStarter : ILuaAnalyzerStarter
    {
        public List<IReadOnlyList<ProjectLayer>> Configured { get; } = [];

        public Task ConfigureAsync(IReadOnlyList<ProjectLayer> layers)
        {
            Configured.Add(layers);
            return Task.CompletedTask;
        }
    }

    private sealed class RecordingHeapTrimmer : IHeapTrimmer
    {
        public readonly List<string> Reasons = [];

        public void TrimAfterBulkWork(string reason)
        {
            Reasons.Add(reason);
        }
    }

    private sealed class RecordingClientRefreshNotifier : IClientRefreshNotifier
    {
        public int CallCount { get; private set; }

        public void RefreshDerivedState()
        {
            CallCount++;
        }
    }

    // ── fakes ────────────────────────────────────────────────────────────────

    private sealed class RecordingLayerMap : IProjectLayerMap
    {
        public IReadOnlyList<ProjectLayer>? LastLayers { get; private set; }

        public IReadOnlyList<ProjectLayer> Layers => LastLayers ?? [];

        public void SetLayers(IReadOnlyList<ProjectLayer> layers)
        {
            LastLayers = layers;
        }

        public int GetRank(string fileUri)
        {
            return 0;
        }

        public string? GetLayerName(int rank)
        {
            return null;
        }
    }

    private sealed class FakeResolver : IProjectConfigurationResolver
    {
        private readonly WorkspaceConfiguration? _config;

        public FakeResolver(WorkspaceConfiguration? config)
        {
            _config = config;
        }

        public WorkspaceConfiguration? Resolve(IReadOnlyList<string> roots)
        {
            return _config;
        }
    }

    private sealed class CountingIconCatalogProvider : IIconCatalogProvider
    {
        public int Invalidations { get; private set; }

        public Task<IconCatalog> GetAsync(IReadOnlyList<IconLayer> layers, CancellationToken ct)
        {
            throw new NotSupportedException("The catalog is not built in this test.");
        }

        public IReadOnlySet<string> IconsAwaitingRepack => new HashSet<string>();

        public void Invalidate()
        {
            Invalidations++;
        }
    }

    private sealed class RecordingIndexer : IWorkspaceIndexer
    {
        public WorkspaceConfiguration? LastConfig { get; private set; }
        public IReadOnlyList<string>? LastRoots { get; private set; }
        public int IndexCallCount { get; private set; }
        public bool AssetCatalogApplied { get; private set; }
        public bool BonesApplied { get; private set; }

        /// <summary>What the next indexing fails with; the one after it goes through.</summary>
        public Exception? FailNext { get; set; }

        public void PreScanMetafiles(WorkspaceConfiguration config, IReadOnlyList<string> roots)
        {
            LastConfig = config;
            LastRoots = roots;
        }

        public Task<int> IndexDocumentsAsync(WorkspaceConfiguration config, CancellationToken ct,
            Action<int, int>? progress = null)
        {
            IndexCallCount++;
            if (FailNext is not { } failure) return Task.FromResult(0);
            FailNext = null;
            return Task.FromException<int>(failure);
        }

        public void ApplyDynamicEnumCatalog(IReadOnlyList<string> xmlRoots)
        {
        }

        public void ApplyAssetCatalog(WorkspaceConfiguration config)
        {
            AssetCatalogApplied = true;
        }

        public void ApplyModelBoneCatalog(WorkspaceConfiguration config)
        {
            BonesApplied = true;
        }

        public void RefreshModels(IReadOnlyCollection<string> changedPaths, WorkspaceConfiguration config)
        {
        }
    }

    private sealed class NullLocalisationLoader : ILocalisationLoader
    {
        public Task LoadAsync(WorkspaceConfiguration workspaceConfig, CancellationToken ct)
        {
            return Task.CompletedTask;
        }
    }

    private sealed class RecordingLocalisationLoader : ILocalisationLoader
    {
        public int LoadCallCount { get; private set; }
        public WorkspaceConfiguration? LastConfig { get; private set; }

        public Task LoadAsync(WorkspaceConfiguration workspaceConfig, CancellationToken ct)
        {
            LoadCallCount++;
            LastConfig = workspaceConfig;
            return Task.CompletedTask;
        }
    }

    // ReSharper disable once NotAccessedPositionalProperty.Local - captured for the debugger, counted by the tests
    private sealed record LogEntry(LogLevel Level, string Message);

    private sealed class ListLogger : ILogger<ModProjectReloadService>
    {
        public ConcurrentBag<LogEntry> Entries { get; } = [];

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull
        {
            return null;
        }

        public bool IsEnabled(LogLevel logLevel)
        {
            return true;
        }

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state,
            Exception? exception, Func<TState, Exception?, string> formatter)
        {
            Entries.Add(new LogEntry(logLevel, formatter(state, exception)));
        }
    }
}
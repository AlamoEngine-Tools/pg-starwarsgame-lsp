// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Concurrent;
using System.Collections.Immutable;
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
        IStartupNotifier? scans = null)
    {
        var fileHelper = new FileHelper(new MockFileSystem());
        return new ModProjectReloadService(
            resolver, indexer, localisation, layerMap, index, notifier, logger,
            refresh ?? new RecordingClientRefreshNotifier(),
            new PgprojMigrationOffer(fileHelper, new DecliningPrompt(), notifier,
                NullLogger<PgprojMigrationOffer>.Instance, ResxMessageCatalog.Server("en")),
            icons ?? new CountingIconCatalogProvider(),
            status ?? new ServerStatusRecorder(),
            heapTrimmer ?? new RecordingHeapTrimmer(),
            luaAnalyzer ?? new RecordingAnalyzerStarter(),
            ResxMessageCatalog.Server("en"),
            baseline ?? new RecordingBaselineBootstrapper(),
            scans ?? new RecordingStartupNotifier());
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

        public void PreScanMetafiles(WorkspaceConfiguration config, IReadOnlyList<string> roots)
        {
            LastConfig = config;
            LastRoots = roots;
        }

        public Task<int> IndexDocumentsAsync(WorkspaceConfiguration config, CancellationToken ct,
            Action<int, int>? progress = null)
        {
            IndexCallCount++;
            return Task.FromResult(0);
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
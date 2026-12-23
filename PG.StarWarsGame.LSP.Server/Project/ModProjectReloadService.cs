// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Localisation;
using PG.StarWarsGame.LSP.Lua.Analyzer;
using PG.StarWarsGame.LSP.Server.Icons;
using PG.StarWarsGame.LSP.Server.Startup;
using PG.StarWarsGame.LSP.Server.Status;

namespace PG.StarWarsGame.LSP.Server.Project;

/// <summary>
///     The single workspace index path, shared by startup (via <see cref="StartupPipeline" />), the
///     reload command, and the <c>.pgproj</c> file watcher. Resolves the project configuration and
///     drives the <see cref="IWorkspaceIndexer" /> stages in a fixed order. No <c>.pgproj</c> means
///     no directories to index - the resolver returns null and this becomes a no-op.
/// </summary>
/// <remarks>
///     One load runs at a time. A load replaces the file-type registry, the layer map and four
///     catalogs, and two that overlap replace them under each other's indexing. Everything asked for
///     while a load runs becomes ONE more reload: it starts after all of them asked, so it reads what
///     each of them changed.
/// </remarks>
public sealed class ModProjectReloadService : IModProjectReloadService
{
    private readonly IHeapTrimmer _heapTrimmer;

    private readonly IBaselineBootstrapper _baseline;
    private readonly IFileHelper _fileHelper;
    private readonly IIconCatalogProvider _icons;
    private readonly IGameIndexService _index;
    private readonly IWorkspaceIndexer _indexer;
    private readonly IProjectLayerMap _layerMap;
    private readonly ILocalisationLoader _localisation;
    private readonly ILogger<ModProjectReloadService> _logger;
    private readonly ILuaAnalyzerStarter _luaAnalyzer;
    private readonly IMessageCatalog _messages;
    private readonly PgprojMigrationOffer _migrationOffer;
    private readonly IUserNotifier _notifier;
    private readonly IClientRefreshNotifier _refresh;
    private readonly IProjectConfigurationResolver _resolver;
    private readonly IStartupNotifier _scans;
    private readonly ServerStatusRecorder _status;

    // Held by the one load, reload or localisation reload that runs.
    private readonly SemaphoreSlim _turn = new(1, 1);

    // Guards _waiting and the request it points to while that request can still be joined.
    private readonly object _waitingGate = new();
    private List<string>? _lastRoots;

    // The text of each project file as the last load that went through read it, by the path's key. Empty
    // after a load that was refused or found no project: saving the project file again is how that is
    // retried, so nothing may read as unchanged then.
    private IReadOnlyDictionary<string, long> _loadedProjectFiles = new Dictionary<string, long>();

    // The reload that waits for its turn, until it takes it.
    private WaitingReload? _waiting;

    // Every dependency is REQUIRED: an optional parameter is the one shape the container can
    // silently skip. The index and the notifier are what the baseline gate below reads and speaks
    // through; without the icon provider a catalog built before the projects resolved - by any
    // preview restored while the window was opening - answers with baseline icons for the whole
    // session; without the trimmer the bulk parse's fragmentation stays for the session (MEASURED:
    // about 200 MB); the analyzer is started, or restarted, with every project load (#305).
    public ModProjectReloadService(
        IProjectConfigurationResolver resolver,
        IWorkspaceIndexer indexer,
        ILocalisationLoader localisation,
        IProjectLayerMap layerMap,
        IGameIndexService index,
        IUserNotifier notifier,
        ILogger<ModProjectReloadService> logger,
        IClientRefreshNotifier refresh,
        PgprojMigrationOffer migrationOffer,
        IIconCatalogProvider icons,
        ServerStatusRecorder status,
        IHeapTrimmer heapTrimmer,
        ILuaAnalyzerStarter luaAnalyzer,
        IMessageCatalog messages,
        IBaselineBootstrapper baseline,
        IStartupNotifier scans,
        IFileHelper fileHelper)
    {
        _fileHelper = fileHelper;
        _scans = scans;
        _baseline = baseline;
        _messages = messages;
        _status = status;
        _heapTrimmer = heapTrimmer;
        _luaAnalyzer = luaAnalyzer;
        _resolver = resolver;
        _indexer = indexer;
        _localisation = localisation;
        _layerMap = layerMap;
        _index = index;
        _notifier = notifier;
        _logger = logger;
        _refresh = refresh;
        _migrationOffer = migrationOffer;
        _icons = icons;
    }

    public WorkspaceConfiguration? LastWorkspaceConfig { get; private set; }
    public IReadOnlyList<string>? LastWorkspaceRoots { get; private set; }

    /// <inheritdoc />
    public bool HasLoadedProjects { get; private set; }

    public async Task LoadAsync(IEnumerable<string> workspaceRoots, CancellationToken ct)
    {
        await _turn.WaitAsync(ct);
        try
        {
            await LoadInTurnAsync(workspaceRoots, ct);
        }
        finally
        {
            _turn.Release();
        }
    }

    public Task ReloadAsync(CancellationToken ct)
    {
        return RequestReload(null).WaitAsync(ct);
    }

    /// <inheritdoc />
    public Task<bool> ReloadIfProjectFilesChangedAsync(IReadOnlyCollection<string> projectFiles,
        CancellationToken ct)
    {
        return RequestReload(projectFiles).WaitAsync(ct);
    }

    public async Task ReloadLocalisationAsync(CancellationToken ct)
    {
        // In turn like a load: it reads the configuration a load replaces, and runs the loader a load
        // ends with.
        await _turn.WaitAsync(ct);
        try
        {
            await ReloadLocalisationInTurnAsync(ct);
        }
        finally
        {
            _turn.Release();
        }
    }

    /// <summary>
    ///     Joins the reload that waits for its turn, or becomes it.
    /// </summary>
    /// <param name="projectFiles">
    ///     The project files whose change is the only reason to reload, or null for a reload that runs
    ///     whatever they hold.
    /// </param>
    /// <remarks>
    ///     The caller's token ends the caller's wait and nothing else: several callers share the run, so
    ///     one of them must not be able to abort it for the others, and a load that stops half way
    ///     leaves an index of two states.
    /// </remarks>
    private Task<bool> RequestReload(IReadOnlyCollection<string>? projectFiles)
    {
        lock (_waitingGate)
        {
            var waiting = _waiting ??= new WaitingReload();
            if (projectFiles is null)
                waiting.Whatever = true;
            else
                waiting.ProjectFiles.UnionWith(projectFiles);

            // Started on the pool, never on this stack: with the turn free the run would otherwise go
            // straight into the load while this lock is held.
            return waiting.Run ??= Task.Run(() => RunInTurnAsync(waiting));
        }
    }

    private async Task<bool> RunInTurnAsync(WaitingReload request)
    {
        bool reloaded;
        await _turn.WaitAsync();
        try
        {
            // From here on a request needs a reload of its own: this one is about to read the files.
            lock (_waitingGate)
            {
                _waiting = null;
            }

            // Compared now and not when the watcher asked: the event of a command's write arrives while
            // that command's reload still runs, before it has recorded what it read.
            var wanted = request.Whatever || request.ProjectFiles.Any(file => !HoldsWhatWasLoaded(file));
            if (!wanted)
                _logger.LogDebug("The changed project files hold the text the last load read; no reload");
            reloaded = wanted && await ReloadInTurnAsync();
        }
        finally
        {
            _turn.Release();
        }

        // After the turn rather than inside it: the question is the same one startup asks, and the
        // next reload must not wait while a diff is read. Whoever asked for this reload waits for the
        // answer, as a single caller always did.
        if (reloaded)
            await _migrationOffer.OfferPendingAsync(CancellationToken.None);
        return reloaded;
    }

    /// <summary>Whether a project file on disk holds the text the last load read from it.</summary>
    private bool HoldsWhatWasLoaded(string path)
    {
        if (!_loadedProjectFiles.TryGetValue(GamePaths.Key(path), out var loaded)) return false;

        try
        {
            return ContentHasher.Hash(_fileHelper.FileSystem.File.ReadAllText(path)) == loaded;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // Deleted, or still being written: the reload reads it and says what is wrong with it.
            return false;
        }
    }

    private async Task LoadInTurnAsync(IEnumerable<string> workspaceRoots, CancellationToken ct)
    {
        try
        {
            await LoadCoreAsync(workspaceRoots, ct);
        }
        finally
        {
            // Whatever the outcome, including the two early exits below. "Finished and found no
            // project" is as useful to a consumer as "finished and found one"; what none of them
            // can act on is "still loading", which is what this separates out.
            HasLoadedProjects = true;
        }
    }

    /// <returns>Whether a reload ran: false before the first load, when there is nothing to load again.</returns>
    private async Task<bool> ReloadInTurnAsync()
    {
        var roots = _lastRoots;
        if (roots is null)
        {
            _logger.LogWarning("ReloadAsync called before LoadAsync; ignoring reload request.");
            return false;
        }

        try
        {
            await LoadInTurnAsync(roots, CancellationToken.None);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Mod project reload failed.");
        }

        // A reload indexes the workspace again, so it ends as startup ends: the client leaves its
        // indexing state and rebuilds what it took from the old index - watchers, navigators, panels.
        // Startup's own load is followed by the same notification from the startup pipeline.
        _scans.NotifyScanComplete();
        return true;
    }

    private async Task ReloadLocalisationInTurnAsync(CancellationToken ct)
    {
        var config = LastWorkspaceConfig;
        if (config is null)
        {
            _logger.LogWarning("ReloadLocalisationAsync called before LoadAsync; ignoring reload request.");
            return;
        }

        try
        {
            await _localisation.LoadAsync(config, ct);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Localisation-only reload failed.");
            return;
        }

        // Loca-key inlay hints and code lenses were computed against the previous translation data
        // and nothing about the open documents changed, so the client has no reason to re-request
        // them on its own (#45). Ask it to.
        _refresh.RefreshDerivedState();
    }

    private async Task LoadCoreAsync(IEnumerable<string> workspaceRoots, CancellationToken ct)
    {
        var roots = workspaceRoots.ToList();
        _lastRoots = roots;
        LastWorkspaceRoots = roots;
        _loadedProjectFiles = new Dictionary<string, long>();

        var config = _resolver.Resolve(roots);
        if (config is null)
            // No project file (the resolver already told the user); nothing to index.
            return;

        // The baseline is the project's game's. Startup loaded the game the project file named
        // before it was resolved, so this is a no-op then; it switches when the file was edited to
        // name the other game, and retries a baseline that failed to load.
        await _baseline.LoadAsync(config.Game, ct);

        // A mod project is a mod OVER the shipped game. Without the baseline every object the game
        // defines reads as missing, so the answers would not be incomplete - they would be wrong,
        // and an author cannot tell which. Refuse to index and say why, rather than producing
        // diagnostics they have to learn to distrust.
        if (_index.Current.Baseline.Symbols.IsEmpty)
        {
            _logger.LogError("No baseline is loaded; refusing to index '{Roots}'.", string.Join(", ", roots));
            _status.RecordProject(true, ProjectProblem.BaselineRefused);
            _notifier.ShowError(
                _messages.Format("ModProjectReload_ShippedGameBaselineCouldNot"));
            return;
        }

        LastWorkspaceConfig = config;
        // The icon catalog is keyed on the project roots it was built from and cached, so one built
        // before this point - by any preview that asked for an icon while the scan was still
        // running - was built from the fallback workspace root with no layers at all and would
        // answer with baseline icons for the rest of the session. Dropping it here is what makes
        // the workspace's own icons appear once the projects are known.
        _icons.Invalidate();
        // Publish layer precedence before indexing so each document is stamped with its rank
        // (indexing itself stays parallel - correctness comes from the rank, not insertion order).
        _layerMap.SetLayers(config.Layers);
        // Started beside the indexing, not before it: the analyzer reads the files itself.
        _ = StartLuaAnalyzerAsync(config.Layers);
        _indexer.PreScanMetafiles(config, roots);
        await _indexer.IndexDocumentsAsync(config, ct);
        // Recorded once the documents are read. A load that fails before that leaves no project file
        // behind that counts as loaded, so saving it again is how the load is tried once more.
        _loadedProjectFiles = config.Layers
            .Where(layer => layer is { ProjectPath: not null, ProjectFileHash: not null })
            .GroupBy(layer => GamePaths.Key(layer.ProjectPath!), StringComparer.Ordinal)
            .ToDictionary(group => group.Key, group => group.Last().ProjectFileHash!.Value, StringComparer.Ordinal);
        _indexer.ApplyDynamicEnumCatalog(config.XmlDirectories);
        _indexer.ApplyAssetCatalog(config);
        _indexer.ApplyModelBoneCatalog(config);

        try
        {
            await _localisation.LoadAsync(config, ct);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Workspace localisation load failed.");
        }

        // The bulk phase is over: everything above parsed, hashed and catalogued in parallel and
        // left the heap full of holes. One compacting collection here, never on a request path.
        _heapTrimmer.TrimAfterBulkWork("workspace load");

        // No migration offer here, on purpose. A project brought forward while loading has already
        // been read as its current shape; whether to write that down is a QUESTION, and this method
        // is awaited by the startup pipeline before it opens the gate. Asked from here it stopped
        // the whole server until the user answered. The startup path asks once the gate is open;
        // a reload asks after its turn. Anything still queued waits for the next of those.
    }

    /// <summary>A reload that waits for its turn, with what everything that joined it asked for.</summary>
    private sealed class WaitingReload
    {
        /// <summary>The project files whose change is the reason to reload, when no request is unconditional.</summary>
        public HashSet<string> ProjectFiles { get; } = new(StringComparer.Ordinal);

        /// <summary>The run every request that joined awaits; set by the first of them.</summary>
        public Task<bool>? Run { get; set; }

        /// <summary>A request asked for a reload whatever the project files hold.</summary>
        public bool Whatever { get; set; }
    }

    // A failed analyzer start must never fail the project load it rides along with.
    private async Task StartLuaAnalyzerAsync(IReadOnlyList<ProjectLayer> layers)
    {
        try
        {
            await _luaAnalyzer.ConfigureAsync(layers);
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            _logger.LogWarning(ex, "Lua analyzer could not be started");
        }
    }
}
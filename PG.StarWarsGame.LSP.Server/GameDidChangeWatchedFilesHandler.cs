// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using MediatR;
using Microsoft.Extensions.Logging;
using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Client.Capabilities;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using OmniSharp.Extensions.LanguageServer.Protocol.Workspace;
using PG.StarWarsGame.LSP.Assets.Projection;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Server.Assets;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.Indexing;
using PG.StarWarsGame.LSP.Server.Preview;
using PG.StarWarsGame.LSP.Server.Project;
using PG.StarWarsGame.LSP.Server.Startup;
using LspFileSystemWatcher = OmniSharp.Extensions.LanguageServer.Protocol.Models.FileSystemWatcher;

namespace PG.StarWarsGame.LSP.Server;

public sealed class GameDidChangeWatchedFilesHandler : DidChangeWatchedFilesHandlerBase
{
    /// <summary>
    ///     Every file pattern the server reacts to on DISK, as opposed to in an editor buffer.
    /// </summary>
    /// <remarks>
    ///     DAT is a localisation format like the rest - a project can declare it, and the engine's
    ///     own files are DAT. Leaving it unwatched meant the one format that is genuinely split per
    ///     language never noticed a change on disk.
    ///     <para>
    ///         THE CLIENT KEEPS ITS OWN COPY of this list, in <c>extension.ts</c>'s
    ///         <c>synchronize.fileEvents</c>, and that copy is the one that actually creates the
    ///         watchers - this registration was never delivered, so for a long time nothing watched
    ///         anything and every on-disk reaction only ran at startup. Change one list, change the
    ///         other: a test compares the two.
    ///     </para>
    ///     <para>
    ///         The asset globs are the catalog's own extension list. A loose texture or model is
    ///         re-globbed into the catalog on create and delete (<see cref="HandleChangesAsync" />),
    ///         and for a long time that branch only ever ran for a script, because no asset
    ///         extension was watched: a file dropped into the workspace was unknown until a reload.
    ///     </para>
    ///     <para>
    ///         An archive is watched for what it packs: a project's <c>.meg</c> written again is
    ///         catalogued and opened again, and the preview converts its models again (#436).
    ///     </para>
    /// </remarks>
    public static readonly string[] WatchedGlobs =
    [
        "**/*.xml", "**/*.lua", "**/*.pgproj", "**/*.csv", "**/*.properties", "**/*.dat", "**/*.meg",
        .. MegAssetCatalogBuilder.KnownAssetExtensions
            .Select(extension => $"**/*{extension}")
            .Where(glob => glob != "**/*.lua")
            .Order(StringComparer.Ordinal)
    ];

    private readonly IFileHelper _fileHelper;
    private readonly IMegArchiveSet _archives;
    private readonly IReadOnlyList<IAssetFileCache> _fileCaches;
    private readonly ParseableFiles _files;
    private readonly IGameIndexService _indexService;
    private readonly IWorkspaceIndexer _indexer;
    private readonly ILogger<GameDidChangeWatchedFilesHandler> _logger;
    private readonly IPreviewAssetFingerprints _previewAssets;
    private readonly IPreviewCacheBuilder _previewCache;
    private readonly IModProjectReloadService _reloadService;
    private readonly ISchemaProvider _schema;
    private readonly IStartupGate _startupGate;
    private readonly IRegistryWalkStore _walks;
    private readonly IGameWorkspaceHost _workspaceHost;

    public GameDidChangeWatchedFilesHandler(
        IGameIndexService indexService,
        IGameWorkspaceHost workspaceHost,
        IFileHelper fileHelper,
        IWorkspaceIndexer indexer,
        IModProjectReloadService reloadService,
        ISchemaProvider schema,
        IRegistryWalkStore walks,
        IStartupGate startupGate,
        IPreviewAssetFingerprints previewAssets,
        IPreviewCacheBuilder previewCache,
        IMegArchiveSet archives,
        IEnumerable<IAssetFileCache> fileCaches,
        ILogger<GameDidChangeWatchedFilesHandler> logger,
        ParseableFiles files)
    {
        _startupGate = startupGate;
        _previewAssets = previewAssets;
        _previewCache = previewCache;
        _archives = archives;
        _fileCaches = [.. fileCaches];
        _walks = walks;
        _indexService = indexService;
        _workspaceHost = workspaceHost;
        _fileHelper = fileHelper;
        _indexer = indexer;
        _reloadService = reloadService;
        _files = files;
        _schema = schema;
        _logger = logger;
    }

    public override async Task<Unit> Handle(DidChangeWatchedFilesParams request, CancellationToken ct)
    {
        // Buffered until the startup pipeline has run. Before it has, LastWorkspaceConfig is null, so
        // nothing can be classified as being under a text root and every change was silently dropped -
        // the startup load covers most of that by reading the disk afterwards, but a change landing
        // between its enumeration and its completion was lost outright.
        await _startupGate.RunOrBufferAsync(WorkspaceNames.DidChangeWatchedFiles,
            token => HandleChangesAsync(request, token), ct);
        return Unit.Value;
    }

    private async Task HandleChangesAsync(DidChangeWatchedFilesParams request, CancellationToken ct)
    {
        // Workspace-wide reactions (project reload, asset re-glob, enum re-scan, localisation
        // reload) are batched: the loop only sets flags and each reaction runs at most once per
        // notification - a git checkout can deliver hundreds of changes in a single request.
        // Per-document updates/removals stay per-change inside one bulk scope.
        var loadOrderChanged = false;
        var assetsChanged = false;
        var archivesChanged = false;
        var dynamicEnumsChanged = false;
        var localisationTextChanged = false;
        HashSet<string>? listedKeys = null;

        // The project files reported. Whether one of them is a change is the reload service's to say: a
        // command that writes the project file reloads itself, and its write is reported here afterwards.
        List<string>? projectFiles = null;

        // Every model, clip, texture and archive reported, whatever happened to it. The preview
        // forgets what it knew of each BY PATH: a file copied over another keeps the source's write
        // time, so its stamp alone cannot be trusted to have moved. The catalog's other assets -
        // scripts, sounds, maps - are nothing a preview draws, and are left out: every open preview
        // asks for all its assets again when this list is not empty.
        List<string>? changedAssets = null;

        // Built on first use so the schema's enum list is walked once per notification, not once
        // per changed file.
        HashSet<string>? enumSourceFileNames = null;

        // The folders the loaded project reads its documents from, for the scan's question below.
        var loaded = _reloadService.LastWorkspaceConfig ?? WorkspaceConfiguration.Empty;

        using (_indexService.BeginBulkUpdate())
        {
            foreach (var change in request.Changes)
            {
                var uri = _fileHelper.NormalizeUri(change.Uri.ToString());
                var path = _fileHelper.FileUriToPath(uri);

                // A changed/created/deleted .pgproj re-derives the whole workspace configuration.
                if (uri.EndsWith(".pgproj", StringComparison.OrdinalIgnoreCase))
                {
                    // An address that names no path cannot be compared with what was loaded.
                    if (path is null)
                        loadOrderChanged = true;
                    else
                        (projectFiles ??= []).Add(path);
                    continue;
                }

                // An archive is no document and holds assets: what it packs is catalogued again, the
                // next read opens it again, and the preview treats it as a change to every model in it.
                if (path is not null && path.EndsWith(".meg", StringComparison.OrdinalIgnoreCase))
                {
                    archivesChanged = true;
                    assetsChanged = true;
                    (changedAssets ??= []).Add(path);
                    continue;
                }

                // The change still goes on to be indexed or removed below; the reload runs once after.
                if (path is not null && ChangesTheLoadOrder(path, change.Type, ref listedKeys))
                    loadOrderChanged = true;

                // A changed/created/deleted file under any project layer's text root (csv/properties/
                // loc-xml) needs a scoped localisation reload, never document indexing - no
                // IGameDocumentParser understands those formats, so routing them through the generic
                // path below is always a silent no-op.
                if (path is not null && IsUnderTextRoot(path))
                {
                    // A save from the localisation editor arrives here too, and only here: the
                    // editor's window writes the file, so this event is how the server learns of it.
                    localisationTextChanged = true;
                    continue;
                }

                // A loose asset file re-globs the asset catalog from the last-scanned roots - on a
                // delete too, because the catalog is what says a file exists. A script is also a
                // document, so it goes on to be indexed or removed; every other asset stops here.
                if (path is not null && AssetCatalogBuilder.IsAssetFile(path))
                {
                    assetsChanged = true;
                    if (PreviewAssetFingerprints.IsDrawn(path))
                        (changedAssets ??= []).Add(path);
                    if (DocumentLanguages.LanguageIdOf(path) != DocumentLanguages.Lua)
                        continue;
                }

                // A dynamic-enum source file (e.g. gameconstants.xml, surfacefxtriggertype.xml) re-scans the
                // enum catalog so referencing tags re-validate against the new value set, a deleted one too:
                // its values go with it.
                enumSourceFileNames ??= BuildDynamicEnumSourceFileNames();
                var enumSource = path is not null && enumSourceFileNames.Contains(GamePaths.FileName(path));

                if (change.Type == FileChangeType.Deleted)
                {
                    _indexService.RemoveDocument(uri);
                    if (enumSource) dynamicEnumsChanged = true;
                    continue;
                }

                if (path is null) continue;

                // And it goes on to be indexed: gameconstants.xml is a document of its own, whose values the
                // index serves.
                if (enumSource)
                    dynamicEnumsChanged = true;

                // Opened documents are kept in sync by didOpen/didChange - skip them.
                if (_workspaceHost.TryGet(uri, out _)) continue;

                // The scan's own question: a file a fresh start would not read does not enter the index
                // because it was saved. Opening it in an editor still indexes it, through the open.
                if (!_files.Takes(path, loaded.XmlDirectories, loaded.ScriptRoots)) continue;

                if (!_fileHelper.FileSystem.File.Exists(path)) continue;

                try
                {
                    var text = await _fileHelper.FileSystem.File.ReadAllTextAsync(path, ct);
                    await _indexService.UpdateDocumentAsync(uri, text, 0, ct);
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Failed to re-index watched file {Uri}", uri);
                }
            }
        }

        // Before anything below asks the preview's caches again. An archive entry carries no stamp
        // and is told apart by its bytes on every request, so a changed archive needs only to be
        // opened again.
        if (archivesChanged)
            _archives.Invalidate();
        if (changedAssets is not null)
        {
            _previewAssets.Forget(changedAssets);
            // What the checks read of a model or clip - its textures, a clip's bones - is cached by name.
            foreach (var cache in _fileCaches)
                cache.Forget(changedAssets);
        }

        // Run after the bulk scope has closed so the reload's own indexing (and its project-cache
        // snapshots, which read Current after their inner scope) see the merged index rather than
        // still-deferred operations.
        //
        // The full reload re-resolves the configuration and re-runs every catalog (assets, dynamic
        // enums, model bones, localisation) - the scoped reloads below would be redundant work
        // against the outdated configuration. A project file that holds what was loaded reloads
        // nothing, and the scoped reloads then run as for any other notification.
        if (await ReloadedAsync(loadOrderChanged, projectFiles, ct))
        {
            Attempt("have the changed models converted again", () => ConvertChangedModels(changedAssets));
            return;
        }

        var config = _reloadService.LastWorkspaceConfig ?? WorkspaceConfiguration.Empty;
        if (assetsChanged)
            Attempt("apply the asset catalog", () => _indexer.ApplyAssetCatalog(config));

        // The bones, parts, proxies and textures the checks read come from the model catalog, which only a
        // full reload rebuilt: a changed model is read again on its own.
        if (changedAssets is not null)
            Attempt("read the changed models again", () => _indexer.RefreshModels(changedAssets, config));

        if (dynamicEnumsChanged)
            Attempt("apply the dynamic enum catalog",
                () => _indexer.ApplyDynamicEnumCatalog(_reloadService.LastWorkspaceConfig?.XmlDirectories ?? []));

        if (localisationTextChanged)
            await _reloadService.ReloadLocalisationAsync(ct);

        Attempt("have the changed models converted again", () => ConvertChangedModels(changedAssets));
    }

    /// <summary>
    ///     Runs the one reload a notification asks for, and says whether it ran. A change to the load
    ///     order reloads whatever the project files hold; project files alone reload only when one of
    ///     them no longer holds what was loaded.
    /// </summary>
    private async Task<bool> ReloadedAsync(bool loadOrderChanged, List<string>? projectFiles, CancellationToken ct)
    {
        if (loadOrderChanged)
        {
            await _reloadService.ReloadAsync(ct);
            return true;
        }

        return projectFiles is not null &&
               await _reloadService.ReloadIfProjectFilesChangedAsync(projectFiles, ct);
    }

    /// <summary>
    ///     Runs one step of the replay under the guard the index update of a single file has: a step
    ///     that fails is logged, and the steps after it still run. An unreadable model folder would
    ///     otherwise leave the enum catalog, the texts and the preview's conversion as they were.
    /// </summary>
    private void Attempt(string step, Action action)
    {
        try
        {
            action();
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to {Step} after a watched-file change", step);
        }
    }

    /// <summary>
    ///     Has the changed models, and the models of the changed clips, converted again in the
    ///     background. After the asset catalog was applied: which clips a model has is read from it.
    /// </summary>
    private void ConvertChangedModels(List<string>? changedAssets)
    {
        if (changedAssets is not null)
            _previewCache.FilesChanged(changedAssets);
    }

    // Matches by filename only, same as DynamicEnumCatalogBuilder.Apply's file search -
    // the schema's SourceFile carries an optional "$Element" anchor that isn't part of the path.
    private HashSet<string> BuildDynamicEnumSourceFileNames()
    {
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var enumDef in _schema.AllEnums)
        {
            if (enumDef.Kind != EnumKind.DynamicXml || string.IsNullOrEmpty(enumDef.SourceFile))
                continue;

            names.Add(enumDef.SourceFileName!);
        }

        return names;
    }

    private bool IsUnderTextRoot(string path)
    {
        var textRoots = _reloadService.LastWorkspaceConfig?.TextRoots;
        if (textRoots is null || textRoots.Count == 0) return false;

        // Direct children only, matching LocalisationLoader.EnumerateFromTextRoots, which globs
        // TopDirectoryOnly. A recursive test here meant a change anywhere below a text root paid for
        // a full localisation rebuild that could not load the file that triggered it.
        var directory = _fileHelper.FileSystem.Path.GetDirectoryName(path);
        if (string.IsNullOrEmpty(directory)) return false;

        var directoryUri = _fileHelper.PathToFileUri(directory).TrimEnd('/');
        return textRoots.Any(root => DocumentUris.Same(_fileHelper.PathToFileUri(root).TrimEnd('/'), directoryUri));
    }

    // Whether a change moves which files the game loads or which copy it opens: an edited registry
    // lists other files or another order, and a created or deleted copy of a listed file changes the
    // copy that wins. Either needs the metafile stage again, which only a reload runs. The keys the
    // registries list are gathered once per notification into listedKeys.
    private bool ChangesTheLoadOrder(string path, FileChangeType type, ref HashSet<string>? listedKeys)
    {
        var xmlRoots = _reloadService.LastWorkspaceConfig?.XmlDirectories;
        var xmlRoot = xmlRoots?.FirstOrDefault(root => GamePaths.Under(path, root));
        if (xmlRoot is null) return false;

        var key = GamePaths.Key(_fileHelper.FileSystem.Path.GetRelativePath(xmlRoot, path));
        if (_schema.AllMetafiles.Any(def =>
                def.MetafileType is MetafileType.FileRegistry or MetafileType.Special &&
                string.Equals(_fileHelper.FileSystem.Path.GetFileName(GamePaths.Key(def.Path)), key,
                    StringComparison.Ordinal)))
            return true;

        if (type is not (FileChangeType.Created or FileChangeType.Deleted)) return false;
        listedKeys ??= _walks.Current.SelectMany(walk => walk.Entries).Select(entry => entry.Key)
            .ToHashSet(StringComparer.Ordinal);
        return listedKeys.Contains(key);
    }

    protected override DidChangeWatchedFilesRegistrationOptions CreateRegistrationOptions(
        DidChangeWatchedFilesCapability capability, ClientCapabilities clientCapabilities)
    {
        return new DidChangeWatchedFilesRegistrationOptions
        {
            Watchers = new Container<LspFileSystemWatcher>(
                WatchedGlobs.Select(g => new LspFileSystemWatcher { GlobPattern = ((GlobPattern?)g)! }))
        };
    }
}
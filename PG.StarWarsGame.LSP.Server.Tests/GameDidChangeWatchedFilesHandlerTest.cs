// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Assets.Projection;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Caching;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Lua.Schema;
using PG.StarWarsGame.LSP.Server.Assets;
using PG.StarWarsGame.LSP.Server.Indexing;
using PG.StarWarsGame.LSP.Server.Preview;
using PG.StarWarsGame.LSP.Server.Project;
using PG.StarWarsGame.LSP.Server.Startup;

namespace PG.StarWarsGame.LSP.Server.Tests;

public sealed class GameDidChangeWatchedFilesHandlerTest
{
    private const string XmlUri = "file:///c:/data/units.xml";
    private const string LuaUri = "file:///c:/scripts/mission.lua";

    // ── helpers ────────────────────────────────────────────────────────────────

    private static DidChangeWatchedFilesParams Changed(params string[] uris)
    {
        return new DidChangeWatchedFilesParams
        {
            Changes = new Container<FileEvent>(uris.Select(u =>
                new FileEvent { Uri = DocumentUri.From(u), Type = FileChangeType.Changed }))
        };
    }

    private static DidChangeWatchedFilesParams Deleted(params string[] uris)
    {
        return new DidChangeWatchedFilesParams
        {
            Changes = new Container<FileEvent>(uris.Select(u =>
                new FileEvent { Uri = DocumentUri.From(u), Type = FileChangeType.Deleted }))
        };
    }

    private static DidChangeWatchedFilesParams Created(params string[] uris)
    {
        return new DidChangeWatchedFilesParams
        {
            Changes = new Container<FileEvent>(uris.Select(u =>
                new FileEvent { Uri = DocumentUri.From(u), Type = FileChangeType.Created }))
        };
    }

    private static GameDidChangeWatchedFilesHandler BuildHandler(
        FakeGameIndexService? index = null,
        FakeGameWorkspaceHost? host = null,
        MockFileSystem? fs = null,
        FakeReloadService? reload = null,
        ISchemaProvider? schema = null,
        IRegistryWalkStore? walks = null,
        IPreviewAssetFingerprints? previewAssets = null,
        IPreviewCacheBuilder? previewCache = null,
        IMegArchiveSet? archives = null,
        IAssetFileCache? fileCache = null,
        IWorkspaceIndexer? workspaceIndexer = null,
        ILogger<GameDidChangeWatchedFilesHandler>? logger = null)
    {
        var fileSystem = fs ?? new MockFileSystem();
        var fileHelper = new FileHelper(fileSystem);
        var idx = index ?? new FakeGameIndexService();
        var schemaProvider = schema ?? new SchemaProviderBuilder().Build();
        var registry = new FileTypeRegistry();
        var context = new EaWXmlContext(fileHelper);
        var reloadService = reload ?? new FakeReloadService();
        // As a load leaves it: the XML context knows the project's XML directories.
        context.SetDirectories(reloadService.LastWorkspaceConfig?.XmlDirectories ?? []);
        var walkStore = walks ?? new RegistryWalkStore();
        var indexer = new WorkspaceIndexer(
            idx,
            new MetafileRegistrar(fileHelper, registry, schemaProvider, context, new StoryChainProblemStore(),
                walkStore, NullLogger<MetafileRegistrar>.Instance),
            new DocumentIndexer(fileHelper, idx, new NullProjectIndexCache(),
                new ParseableFiles(fileHelper, [], context),
                new IndexFingerprints(schemaProvider, new LuaApiSchemaProvider([]), registry, fileHelper),
                NullLogger<DocumentIndexer>.Instance, new FakeGameWorkspaceHost()),
            new AssetCatalogBuilder(fileHelper, idx, new FakeLspConfigurationProvider(), NoMegEntries.Instance,
                NoMegaTextureNames.Instance,
                new MegArchiveLoadOrder(fileHelper), NullLogger<AssetCatalogBuilder>.Instance),
            new ModelCatalogBuilder(fileHelper, idx, new NullModelBoneCatalogCache(),
                NullLogger<ModelCatalogBuilder>.Instance),
            new DynamicEnumCatalogBuilder(fileHelper, idx, schemaProvider,
                NullLogger<DynamicEnumCatalogBuilder>.Instance));
        return new GameDidChangeWatchedFilesHandler(
            idx,
            host ?? new FakeGameWorkspaceHost(),
            fileHelper,
            workspaceIndexer ?? indexer,
            reloadService,
            schemaProvider,
            walkStore,
            new OpenStartupGate(),
            previewAssets ?? new ForgottenAssets(),
            previewCache ?? new ToldBuilder(),
            archives ?? EmptyArchives.Instance,
            fileCache is null ? [] : [fileCache],
            logger ?? NullLogger<GameDidChangeWatchedFilesHandler>.Instance,
            new ParseableFiles(fileHelper, [new ByExtension(".xml"), new ByExtension(".lua")], context));
    }

    /// <summary>A parser that says which files it takes and parses none: the index double records the text.</summary>
    private sealed class ByExtension(string extension) : IGameDocumentParser
    {
        public bool CanParse(string fileExtension)
        {
            return fileExtension.Equals(extension, StringComparison.OrdinalIgnoreCase);
        }

        public ValueTask<DocumentIndex> ParseAsync(string documentUri, string text, int version,
            CancellationToken ct)
        {
            throw new NotSupportedException("Nothing is parsed in this test.");
        }
    }

    /// <summary>A project whose XML is below <c>c:\data</c> and whose scripts are below <c>c:\scripts</c>.</summary>
    private static FakeReloadService Project()
    {
        return new FakeReloadService
        {
            LastWorkspaceConfig = new WorkspaceConfiguration(["c:/data"], ["c:/scripts"], [], [], null)
        };
    }

    /// <summary>A cache of what files hold, as a record of the files the handler said had changed.</summary>
    private sealed class ToldFileCache : IAssetFileCache
    {
        public List<IReadOnlyCollection<string>> Calls { get; } = [];

        public void Forget(IReadOnlyCollection<string> changedPaths)
        {
            Calls.Add(changedPaths);
        }
    }

    /// <summary>
    ///     A model written over on disk reaches the model catalog the checks read, and every cache of what a
    ///     file holds is told. Before, the asset list was refreshed alone: bone, part and texture checks stayed
    ///     wrong until the project was loaded again, and clip checks until a restart.
    /// </summary>
    [Fact]
    public async Task Handle_AModelWrittenOver_ReachesTheModelCatalogAndTheFileCaches()
    {
        const string model = @"c:\mod\data\art\models\my_frigate.alo";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [model] = new([0x00, 0x02, 0x00, 0x00])
        });
        var index = new FakeGameIndexService();
        var reload = new FakeReloadService
        {
            LastWorkspaceConfig = WorkspaceConfiguration.Empty with { AssetRoots = [@"c:\mod\data\art"] }
        };
        var fileCache = new ToldFileCache();
        var handler = BuildHandler(index, fs: fs, reload: reload, fileCache: fileCache);
        await handler.Handle(Changed("file:///c:/mod/data/art/models/my_frigate.alo"), CancellationToken.None);
        Assert.Empty(index.Current.ParticleSystems);

        fs.File.WriteAllBytes(model, [0x00, 0x09, 0x00, 0x00]);
        await handler.Handle(Changed("file:///c:/mod/data/art/models/my_frigate.alo"), CancellationToken.None);

        Assert.Equal(["my_frigate.alo"], index.Current.ParticleSystems);
        Assert.Equal(2, fileCache.Calls.Count);
        Assert.Equal([model], fileCache.Calls[1]);
    }

    /// <summary>The background build as a record of the files the handler said had changed.</summary>
    private sealed class ToldBuilder : IPreviewCacheBuilder
    {
        public List<IReadOnlyCollection<string>> Calls { get; } = [];

        public void StartUnlessBuilt()
        {
        }

        public void Prioritise(IReadOnlyList<PreviewBuildItem> items)
        {
        }

        public void FilesChanged(IReadOnlyCollection<string> paths)
        {
            Calls.Add(paths);
        }

        public void Cancel()
        {
        }
    }

    private sealed class CountedArchives : IMegArchiveSet
    {
        public int Invalidations { get; private set; }

        public int ArchiveCount => 0;

        public byte[]? TryRead(string normalizedPath)
        {
            return null;
        }

        public void Invalidate()
        {
            Invalidations++;
        }
    }

    /// <summary>The preview's fingerprints as a record of what the handler told them to forget.</summary>
    private sealed class ForgottenAssets : IPreviewAssetFingerprints
    {
        public List<IReadOnlyCollection<string>> Calls { get; } = [];

#pragma warning disable CS0067 // Raised by the real one; nothing here listens.
        public event Action? Changed;
#pragma warning restore CS0067

        public PreviewAssetIdentity? Identify(string gameRelativePath)
        {
            return null;
        }

        public PreviewAssetIdentity? Identify(GameAssetLocation location)
        {
            return null;
        }

        public bool Stands(PreviewAssetOrigin origin)
        {
            return true;
        }

        public void Forget(IReadOnlyCollection<string> paths)
        {
            Calls.Add(paths);
        }
    }

    /// <summary>
    ///     Every watched-file event on an asset - changed, created or deleted - has the preview
    ///     forget that file BY PATH, once per notification (#436). The preview's stamps cannot be
    ///     trusted to have moved: a copy over a file keeps the source's write time.
    /// </summary>
    [Fact]
    public async Task Handle_AssetChanges_HaveThePreviewForgetEachFileOncePerNotification()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\data\art\textures\a.dds"] = new(""),
            [@"c:\data\art\models\c.alo"] = new(""),
            [@"c:\data\xml\units.xml"] = new("<Units/>")
        });
        var forgotten = new ForgottenAssets();
        var told = new ToldBuilder();

        var handler = BuildHandler(fs: fs, previewAssets: forgotten, previewCache: told);
        await handler.Handle(new DidChangeWatchedFilesParams
        {
            Changes = new Container<FileEvent>(
                new FileEvent
                    { Uri = DocumentUri.From("file:///c:/data/art/textures/a.dds"), Type = FileChangeType.Changed },
                new FileEvent
                    { Uri = DocumentUri.From("file:///c:/data/art/models/c.alo"), Type = FileChangeType.Created },
                new FileEvent
                    { Uri = DocumentUri.From("file:///c:/data/art/models/gone.ala"), Type = FileChangeType.Deleted },
                new FileEvent
                    { Uri = DocumentUri.From("file:///c:/data/xml/units.xml"), Type = FileChangeType.Changed })
        }, CancellationToken.None);

        var call = Assert.Single(forgotten.Calls);
        Assert.Equal(
            ["c:/data/art/models/c.alo", "c:/data/art/models/gone.ala", "c:/data/art/textures/a.dds"],
            call.Select(p => p.Replace('\\', '/').ToLowerInvariant()).Order());

        // And the background build is told the same files, to convert their models again (FR-12).
        Assert.Same(call, Assert.Single(told.Calls));
    }

    /// <summary>
    ///     A changed archive is a change to its models (FR-12): the archives are read again, the
    ///     preview is told, and the archive is never read as a document.
    /// </summary>
    [Fact]
    public async Task Handle_AChangedArchive_HasTheArchivesReadAgain_AndCountsAsAChangeToThePreview()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mod\data\Models.meg"] = new(new byte[] { 0xff, 0xfe, 0x00, 0x01 })
        });
        var index = new FakeGameIndexService();
        var forgotten = new ForgottenAssets();
        var told = new ToldBuilder();
        var archives = new CountedArchives();

        var handler = BuildHandler(index, fs: fs, previewAssets: forgotten, previewCache: told, archives: archives);
        await handler.Handle(Changed("file:///c:/mod/data/Models.meg"), CancellationToken.None);

        Assert.Equal(1, archives.Invalidations);
        Assert.Equal(["c:/mod/data/models.meg"],
            Assert.Single(forgotten.Calls).Select(p => p.Replace('\\', '/').ToLowerInvariant()));
        Assert.Single(told.Calls);
        Assert.Empty(index.Current.Documents);
    }

    [Fact]
    public async Task Handle_WithNoAssetAmongTheChanges_TellsThePreviewNothing()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\data\xml\units.xml"] = new("<Units/>")
        });
        var forgotten = new ForgottenAssets();

        var handler = BuildHandler(fs: fs, previewAssets: forgotten);
        await handler.Handle(Changed("file:///c:/data/xml/units.xml"), CancellationToken.None);

        Assert.Empty(forgotten.Calls);
    }

    /// <summary>
    ///     The asset catalog lists scripts, sounds and maps as well, and the preview draws none of
    ///     them. A change to one is no change to any preview: nothing is forgotten, so no open
    ///     preview is told to ask for its assets again, and the background build hears nothing.
    /// </summary>
    [Theory]
    [InlineData("file:///c:/data/scripts/story.lua")]
    [InlineData("file:///c:/data/scripts/story.lc")]
    [InlineData("file:///c:/data/audio/sfx/blast.wav")]
    [InlineData("file:///c:/data/audio/music/theme.mp3")]
    [InlineData("file:///c:/data/art/maps/_land_planet_hoth_00.ted")]
    public async Task Handle_AnAssetThePreviewDoesNotDraw_TellsThePreviewNothing(string uri)
    {
        var forgotten = new ForgottenAssets();
        var told = new ToldBuilder();

        var handler = BuildHandler(previewAssets: forgotten, previewCache: told);
        await handler.Handle(Changed(uri), CancellationToken.None);

        Assert.Empty(forgotten.Calls);
        Assert.Empty(told.Calls);
    }

    /// <summary>What the preview draws: models, clips and textures.</summary>
    [Theory]
    [InlineData("file:///c:/data/art/models/hull.alo")]
    [InlineData("file:///c:/data/art/models/hull_idle_00.ala")]
    [InlineData("file:///c:/data/art/textures/hull.dds")]
    [InlineData("file:///c:/data/art/textures/hull.tga")]
    public async Task Handle_AnAssetThePreviewDraws_HasThePreviewForgetIt(string uri)
    {
        var forgotten = new ForgottenAssets();

        var handler = BuildHandler(previewAssets: forgotten);
        await handler.Handle(Changed(uri), CancellationToken.None);

        Assert.Single(Assert.Single(forgotten.Calls));
    }

    // ── registry and load order changes ──────────────────────────────────────

    private const string ModXml = @"c:\mods\mymod\data\xml";

    private static FakeReloadService ModReload()
    {
        return new FakeReloadService
        {
            LastWorkspaceConfig = new WorkspaceConfiguration([ModXml], [], [], [], null)
        };
    }

    private static ISchemaProvider ObjectRegistrySchema()
    {
        return new SchemaProviderBuilder().WithMetafiles(
                new MetafileDefinition("data/xml/gameobjectfiles.xml", MetafileType.FileRegistry, ["GameObjectType"]))
            .Build();
    }

    private static RegistryWalkStore WalkListing(string key)
    {
        var walks = new RegistryWalkStore();
        walks.Replace([new RegistryWalk("data/xml/gameobjectfiles.xml", null, [new RegistryWalkEntry(key, null)])]);
        return walks;
    }

    // A registry decides which files load and in which order, so editing it re-runs the metafile
    // stage through a full reload. It used to change nothing until the next project reload.
    [Fact]
    public async Task Handle_ChangedRegistryFile_ReloadsTheProject()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [ModXml + @"\GameObjectFiles.xml"] = new("<Game_Object_Files/>")
        });
        var reload = ModReload();
        var handler = BuildHandler(fs: fs, reload: reload, schema: ObjectRegistrySchema());

        await handler.Handle(Changed("file:///c:/mods/mymod/data/xml/GameObjectFiles.xml"), CancellationToken.None);

        Assert.Equal(1, reload.ReloadCount);
    }

    // A new copy of a listed file can win over a dependency's or the shipped one, and a deleted one
    // can hand the entry back to them: the winner changes, so the metafile stage runs again.
    [Fact]
    public async Task Handle_CreatedOrDeletedFileARegistryLists_ReloadsTheProject()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [ModXml + @"\Units\Alpha.xml"] = new("<Units/>")
        });
        var created = ModReload();
        var deleted = ModReload();

        await BuildHandler(fs: fs, reload: created, walks: WalkListing("units/alpha.xml"))
            .Handle(Created("file:///c:/mods/mymod/data/xml/Units/Alpha.xml"), CancellationToken.None);
        await BuildHandler(fs: fs, reload: deleted, walks: WalkListing("units/alpha.xml"))
            .Handle(Deleted("file:///c:/mods/mymod/data/xml/Units/Alpha.xml"), CancellationToken.None);

        Assert.Equal(1, created.ReloadCount);
        Assert.Equal(1, deleted.ReloadCount);
    }

    // Editing a listed file changes its definitions, not which copy loads: it is re-indexed, never
    // reloaded. Nor does a new file no registry lists change the load order.
    [Fact]
    public async Task Handle_ChangedListedFile_OrCreatedUnlistedFile_DoesNotReload()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [ModXml + @"\Units\Alpha.xml"] = new("<Units/>"),
            [ModXml + @"\Notes.xml"] = new("<Notes/>")
        });
        var reload = ModReload();
        var handler = BuildHandler(fs: fs, reload: reload, walks: WalkListing("units/alpha.xml"));

        await handler.Handle(Changed("file:///c:/mods/mymod/data/xml/Units/Alpha.xml"), CancellationToken.None);
        await handler.Handle(Created("file:///c:/mods/mymod/data/xml/Notes.xml"), CancellationToken.None);

        Assert.Equal(0, reload.ReloadCount);
    }

    // ── changed file not open in editor ──────────────────────────────────────

    [Fact]
    public async Task Handle_ChangedFile_NotInWorkspaceHost_ReIndexesFromDisk()
    {
        const string path = @"c:\data\units.xml";
        const string freshContent = "<GameObjectFiles><Unit Name=\"NEW_UNIT\"/></GameObjectFiles>";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [path] = new(freshContent)
        });
        var spy = new FakeGameIndexService();

        var handler = BuildHandler(spy, fs: fs, reload: Project());
        await handler.Handle(Changed(XmlUri), CancellationToken.None);

        Assert.Contains(spy.Updates, u => u is { Uri: "file:///c:/data/units.xml", Text: freshContent });
    }

    // Read at version 0, the changed file lost against the version an editor had left in the index.
    [Fact]
    public async Task Handle_ChangedFile_ThatAnEditorHadOpen_ReplacesWhatTheEditorLeft()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\data\units.xml"] = new("<Fresh/>")
        });
        var spy = new FakeGameIndexService();
        await spy.UpdateDocumentAsync("file:///c:/data/units.xml", "<Edited/>", 5, CancellationToken.None);

        var handler = BuildHandler(spy, fs: fs, reload: Project());
        await handler.Handle(Changed(XmlUri), CancellationToken.None);

        Assert.Equal(("file:///c:/data/units.xml", "<Fresh/>", 5), spy.Updates[^1]);
    }

    // ── the scan's question ────────────────────────────────────────────────────
    //
    // The client watches every XML and script file of the folder. A changed file a fresh start would
    // not read entered the index all the same, and its references counted until the server stopped.

    [Theory]
    [InlineData(@"c:\.idea\workspace.xml", "file:///c:/.idea/workspace.xml")] // an editor's own file
    [InlineData(@"c:\data\ai\goals.xml", "file:///c:/data/ai/goals.xml")] // the scan leaves the AI files out
    [InlineData(@"c:\tools\build.lua", "file:///c:/tools/build.lua")] // a script outside the script roots
    public async Task Handle_ChangedFileTheScanWouldNotTake_IsNotIndexed(string path, string uri)
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData> { [path] = new("<a/>") });
        var spy = new FakeGameIndexService();

        var handler = BuildHandler(spy, fs: fs, reload: Project());
        await handler.Handle(Changed(uri), CancellationToken.None);
        await handler.Handle(Created(uri), CancellationToken.None);

        Assert.Empty(spy.Updates);
    }

    [Fact]
    public async Task Handle_ChangedFileBelowAnXmlDirectory_IsIndexed()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\data\units\fighters.xml"] = new("<a/>")
        });
        var spy = new FakeGameIndexService();

        var handler = BuildHandler(spy, fs: fs, reload: Project());
        await handler.Handle(Changed("file:///c:/data/units/fighters.xml"), CancellationToken.None);

        Assert.Equal("file:///c:/data/units/fighters.xml", Assert.Single(spy.Updates).Uri);
    }

    [Fact]
    public async Task Handle_ChangedFile_OpenInEditor_DoesNotReIndex()
    {
        const string path = @"c:\scripts\mission.lua";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [path] = new("-- stale disk content")
        });
        var host = new FakeGameWorkspaceHost();
        host.AddOrUpdate(LuaUri, "-- live editor content", 5);
        var spy = new FakeGameIndexService();

        var handler = BuildHandler(spy, host, fs);
        await handler.Handle(Changed(LuaUri), CancellationToken.None);

        Assert.Empty(spy.Updates);
    }

    // ── deleted file ──────────────────────────────────────────────────────────

    [Fact]
    public async Task Handle_DeletedFile_RemovesFromIndex()
    {
        var spy = new FakeGameIndexService();

        var handler = BuildHandler(spy);
        await handler.Handle(Deleted(XmlUri), CancellationToken.None);

        Assert.Contains(spy.Removals, r => r == "file:///c:/data/units.xml");
        Assert.Empty(spy.Updates);
    }

    // ── file not found on disk ────────────────────────────────────────────────

    [Fact]
    public async Task Handle_ChangedFile_NotOnDisk_IsIgnored()
    {
        var spy = new FakeGameIndexService();

        var handler = BuildHandler(spy, fs: new MockFileSystem()); // empty fs
        await handler.Handle(Changed(XmlUri), CancellationToken.None);

        Assert.Empty(spy.Updates);
        Assert.Empty(spy.Removals);
    }

    // ── multiple changes ──────────────────────────────────────────────────────

    [Fact]
    public async Task Handle_MultipleChanges_AllClosedFilesReIndexed()
    {
        const string xmlPath = @"c:\data\units.xml";
        const string luaPath = @"c:\scripts\mission.lua";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [xmlPath] = new("<root/>"),
            [luaPath] = new("-- script")
        });
        var spy = new FakeGameIndexService();

        var request = new DidChangeWatchedFilesParams
        {
            Changes = new Container<FileEvent>(
                new FileEvent { Uri = DocumentUri.From(XmlUri), Type = FileChangeType.Changed },
                new FileEvent { Uri = DocumentUri.From(LuaUri), Type = FileChangeType.Changed })
        };
        var handler = BuildHandler(spy, fs: fs, reload: Project());
        await handler.Handle(request, CancellationToken.None);

        Assert.Equal(2, spy.Updates.Count);
    }

    // ── .pgproj changes ────────────────────────────────────────────────────────

    [Fact]
    public async Task Handle_PgprojChanged_TriggersReload_AndDoesNotReIndex()
    {
        const string pgprojUri = "file:///c:/mods/mymod/mymod.pgproj";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\mymod.pgproj"] = new("{}")
        });
        var spy = new FakeGameIndexService();
        var reload = new FakeReloadService();

        var handler = BuildHandler(spy, fs: fs, reload: reload);
        await handler.Handle(Changed(pgprojUri), CancellationToken.None);

        Assert.Equal(1, reload.ReloadCount);
        Assert.Empty(spy.Updates);
    }

    [Fact]
    public async Task Handle_PgprojDeleted_TriggersReload()
    {
        const string pgprojUri = "file:///c:/mods/mymod/mymod.pgproj";
        var spy = new FakeGameIndexService();
        var reload = new FakeReloadService();

        var handler = BuildHandler(spy, reload: reload);
        await handler.Handle(Deleted(pgprojUri), CancellationToken.None);

        Assert.Equal(1, reload.ReloadCount);
        Assert.Empty(spy.Removals);
    }

    // ── asset changes ──────────────────────────────────────────────────────────

    [Fact]
    public async Task Handle_AssetFileChanged_DoesNotReIndexAsDocument()
    {
        const string assetUri = "file:///c:/data/art/textures/foo.tga";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\data\art\textures\foo.tga"] = new("")
        });
        var spy = new FakeGameIndexService();

        var handler = BuildHandler(spy, fs: fs);
        await handler.Handle(Changed(assetUri), CancellationToken.None);

        Assert.Empty(spy.Updates);
    }

    /// <summary>
    ///     A script is both a document and a catalog entry: an edit re-indexes it, and the catalog
    ///     a <c>Lua_Script</c> resolves against is re-globbed.
    /// </summary>
    [Fact]
    public async Task Handle_ScriptChanged_ReIndexesAndReglobsTheCatalog()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\scripts\mission.lua"] = new("-- script")
        });
        var spy = new FakeGameIndexService();

        var handler = BuildHandler(spy, fs: fs, reload: Project());
        await handler.Handle(Changed(LuaUri), CancellationToken.None);

        Assert.Single(spy.Updates);
        Assert.Equal(1, spy.AssetApplications);
    }

    /// <summary>
    ///     The catalog answers whether a file exists, so a deleted one has to leave it - or a
    ///     reference to it keeps resolving.
    /// </summary>
    [Theory]
    [InlineData(LuaUri)]
    [InlineData("file:///c:/data/art/textures/foo.tga")]
    public async Task Handle_AssetDeleted_ReglobsTheCatalog(string uri)
    {
        var spy = new FakeGameIndexService();

        var handler = BuildHandler(spy, fs: new MockFileSystem());
        await handler.Handle(Deleted(uri), CancellationToken.None);

        Assert.Equal(1, spy.AssetApplications);
    }

    [Fact]
    public async Task Handle_ScriptDeleted_RemovesItFromTheIndex()
    {
        var spy = new FakeGameIndexService();

        var handler = BuildHandler(spy, fs: new MockFileSystem());
        await handler.Handle(Deleted(LuaUri), CancellationToken.None);

        Assert.Contains(spy.Removals, r => r == LuaUri);
    }

    // ── watched globs ────────────────────────────────────────────────────────────

    /// <summary>
    ///     Every file kind the server reacts to on disk has to be watched, or that reaction is
    ///     simply dead: the handler can only run for a notification the client was asked to send.
    /// </summary>
    /// <remarks>
    ///     Inherited from a test on the old <c>ProjectFileWatcherRegistrar</c>, which built a second
    ///     copy of this list that nothing used - and had already drifted, missing <c>**/*.dat</c>.
    ///     That class is gone; this asserts the list that is actually registered.
    /// </remarks>
    [Theory]
    [InlineData("**/*.xml")] // game data AND dynamic enum sources
    [InlineData("**/*.lua")] // story scripts
    [InlineData("**/*.pgproj")] // project file - a change re-derives the whole configuration
    [InlineData("**/*.csv")] // localisation
    [InlineData("**/*.properties")]
    [InlineData("**/*.dat")] // the engine's own localisation format
    // Loose assets: the handler re-globs the asset catalog for one, but for a long time nothing
    // sent it the event - a texture or a model dropped into the workspace was unknown until a reload.
    [InlineData("**/*.tga")]
    [InlineData("**/*.dds")]
    [InlineData("**/*.alo")]
    [InlineData("**/*.ala")]
    [InlineData("**/*.wav")]
    [InlineData("**/*.mp3")]
    [InlineData("**/*.ted")]
    [InlineData("**/*.meg")]
    public void WatchedGlobs_CoversEveryFileKindTheServerReactsTo(string glob)
    {
        Assert.Contains(glob, GameDidChangeWatchedFilesHandler.WatchedGlobs);
    }

    /// <summary>
    ///     The asset globs are the catalog's own extension list, so an extension the catalog learns
    ///     is watched without anyone remembering this list.
    /// </summary>
    [Fact]
    public void WatchedGlobs_CoverEveryExtensionTheAssetCatalogRecords()
    {
        foreach (var extension in MegAssetCatalogBuilder.KnownAssetExtensions)
            Assert.Contains($"**/*{extension}", GameDidChangeWatchedFilesHandler.WatchedGlobs);
    }

    /// <summary>
    ///     The client's list is the one that creates the watchers, so a pattern only the server has is a
    ///     file kind nothing reports, and one only the client has is a notification nothing answers.
    /// </summary>
    [Fact]
    public void WatchedGlobs_AreTheOnesTheClientWatches()
    {
        var client = File.ReadAllText(Path.Combine(RepositoryFiles.ClientSources, "extension.ts"));
        var list = Regex.Match(client, @"const WATCHED_GLOBS = \[(?<globs>[^\]]*)\]");
        Assert.True(list.Success, "extension.ts no longer declares WATCHED_GLOBS as a list of patterns.");

        var watched = Regex.Matches(list.Groups["globs"].Value, """["'](?<glob>[^"']+)["']""")
            .Select(m => m.Groups["glob"].Value);

        Assert.Equal(GameDidChangeWatchedFilesHandler.WatchedGlobs.Order(StringComparer.Ordinal),
            watched.Order(StringComparer.Ordinal));
    }

    // ── dynamic enum source file changes ─────────────────────────────────────────

    /// <summary>
    ///     A changed enum source file refreshes the enum catalog and is indexed again: <c>gameconstants.xml</c> is
    ///     a document of its own, whose values - encyclopedia offsets, ship name files - the index serves. It was
    ///     left out of the index, and kept the values it had before the change.
    /// </summary>
    [Fact]
    public async Task Handle_DynamicEnumSourceFileChanged_RefreshesEnumCatalogAndTheDocument()
    {
        const string xmlUri = "file:///c:/mods/mymod/data/xml/gameconstants.xml";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\data\xml\gameconstants.xml"] =
                new("<GameConstants><Armor_Types>Armor_Structure ArmourG_Structure</Armor_Types></GameConstants>")
        });
        var spy = new FakeGameIndexService();
        var schema = new SchemaProviderBuilder().WithEnums(new EnumDefinition
        {
            Name = "ArmorType", Kind = EnumKind.DynamicXml,
            SourceFile = "data/xml/gameconstants.xml$Armor_Types", Values = []
        }).Build();
        var reload = new FakeReloadService
        {
            LastWorkspaceConfig = new WorkspaceConfiguration(["c:/mods/mymod/data/xml"], [], [], [], "csv")
        };

        var handler = BuildHandler(spy, fs: fs, reload: reload, schema: schema);
        await handler.Handle(Changed(xmlUri), CancellationToken.None);

        var applied = Assert.Single(spy.DynamicEnumApplications);
        Assert.Contains("ArmourG_Structure", applied["ArmorType"]);
        Assert.Equal(xmlUri, Assert.Single(spy.Updates).Uri);
    }

    [Fact]
    public async Task Handle_DynamicEnumSourceFileChanged_NoWorkspaceConfigYet_DoesNotThrow()
    {
        const string xmlUri = "file:///c:/mods/mymod/data/xml/gameconstants.xml";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\data\xml\gameconstants.xml"] = new("<GameConstants/>")
        });
        var spy = new FakeGameIndexService();
        var schema = new SchemaProviderBuilder().WithEnums(new EnumDefinition
        {
            Name = "ArmorType", Kind = EnumKind.DynamicXml,
            SourceFile = "data/xml/gameconstants.xml$Armor_Types", Values = []
        }).Build();

        var handler = BuildHandler(spy, fs: fs, reload: new FakeReloadService(), schema: schema);
        var ex = await Record.ExceptionAsync(() => handler.Handle(Changed(xmlUri), CancellationToken.None));

        Assert.Null(ex);
    }

    /// <summary>The schema may write the source with either slash; the changed file is found either way.</summary>
    [Theory]
    [InlineData("data/xml/gameconstants.xml$Armor_Types")]
    [InlineData(@"data\xml\gameconstants.xml$Armor_Types")]
    public async Task Handle_DynamicEnumSourceWrittenWithEitherSlash_RefreshesEnumCatalog(string sourceFile)
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\data\xml\gameconstants.xml"] =
                new("<GameConstants><Armor_Types>Armor_Structure</Armor_Types></GameConstants>")
        });
        var spy = new FakeGameIndexService();
        var schema = new SchemaProviderBuilder().WithEnums(new EnumDefinition
        {
            Name = "ArmorType", Kind = EnumKind.DynamicXml, SourceFile = sourceFile, Values = []
        }).Build();
        var reload = new FakeReloadService
        {
            LastWorkspaceConfig = new WorkspaceConfiguration(["c:/mods/mymod/data/xml"], [], [], [], "csv")
        };

        await BuildHandler(spy, fs: fs, reload: reload, schema: schema)
            .Handle(Changed("file:///c:/mods/mymod/data/xml/gameconstants.xml"), CancellationToken.None);

        Assert.Contains("Armor_Structure", Assert.Single(spy.DynamicEnumApplications)["ArmorType"]);
    }

    /// <summary>
    ///     A deleted source file takes its values with it. The delete returned before the enum check, so the
    ///     values stayed until the project was loaded again.
    /// </summary>
    [Fact]
    public async Task Handle_DynamicEnumSourceFileDeleted_RefreshesEnumCatalog()
    {
        var spy = new FakeGameIndexService();
        var schema = new SchemaProviderBuilder().WithEnums(new EnumDefinition
        {
            Name = "ArmorType", Kind = EnumKind.DynamicXml,
            SourceFile = "data/xml/gameconstants.xml$Armor_Types", Values = []
        }).Build();
        var reload = new FakeReloadService
        {
            LastWorkspaceConfig = new WorkspaceConfiguration(["c:/mods/mymod/data/xml"], [], [], [], "csv")
        };

        await BuildHandler(spy, fs: new MockFileSystem(), reload: reload, schema: schema).Handle(
            new DidChangeWatchedFilesParams
            {
                Changes = new Container<FileEvent>(new FileEvent
                {
                    Uri = DocumentUri.From("file:///c:/mods/mymod/data/xml/gameconstants.xml"),
                    Type = FileChangeType.Deleted
                })
            }, CancellationToken.None);

        Assert.False(Assert.Single(spy.DynamicEnumApplications).ContainsKey("ArmorType"));
    }

    // ── localisation text-root changes ───────────────────────────────────────────

    [Fact]
    public async Task Handle_CsvUnderTextRoot_TriggersLocalisationReload_NotDocumentIndex()
    {
        const string csvUri = "file:///c:/mods/mymod/data/text/mastertextfile.csv";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\data\text\mastertextfile.csv"] = new("key,ENGLISH\r\nTEXT_A,Hello\r\n")
        });
        var spy = new FakeGameIndexService();
        var reload = new FakeReloadService
        {
            LastWorkspaceConfig = new WorkspaceConfiguration([], [], ["c:/mods/mymod/data/text"], [], "csv")
        };

        var handler = BuildHandler(spy, fs: fs, reload: reload);
        await handler.Handle(Changed(csvUri), CancellationToken.None);

        Assert.Equal(1, reload.LocalisationReloadCount);
        Assert.Empty(spy.Updates);
    }

    [Fact]
    public async Task Handle_PropertiesUnderTextRoot_TriggersLocalisationReload()
    {
        const string propsUri = "file:///c:/mods/mymod/data/text/mastertextfile.properties";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\data\text\mastertextfile.properties"] = new("TEXT_A=Hello")
        });
        var spy = new FakeGameIndexService();
        var reload = new FakeReloadService
        {
            LastWorkspaceConfig = new WorkspaceConfiguration([], [], ["c:/mods/mymod/data/text"], [], "nls")
        };

        var handler = BuildHandler(spy, fs: fs, reload: reload);
        await handler.Handle(Changed(propsUri), CancellationToken.None);

        Assert.Equal(1, reload.LocalisationReloadCount);
    }

    [Fact]
    public async Task Handle_XmlUnderTextRoot_RoutesToLocalisationReload_NotDocumentParser()
    {
        // A localisation XML file matches the blanket **/*.xml watcher too - it must be routed to
        // the localisation reload, not the game-XML document parser (no parser understands it).
        const string xmlUri = "file:///c:/mods/mymod/data/text/mastertextfile.xml";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\data\text\mastertextfile.xml"] = new("<LocalisationData/>")
        });
        var spy = new FakeGameIndexService();
        var reload = new FakeReloadService
        {
            LastWorkspaceConfig = new WorkspaceConfiguration([], [], ["c:/mods/mymod/data/text"], [], "xml")
        };

        var handler = BuildHandler(spy, fs: fs, reload: reload);
        await handler.Handle(Changed(xmlUri), CancellationToken.None);

        Assert.Equal(1, reload.LocalisationReloadCount);
        Assert.Empty(spy.Updates);
    }

    [Fact]
    public async Task Handle_DeletedCsvUnderTextRoot_TriggersLocalisationReload_NotRemoveDocument()
    {
        const string csvUri = "file:///c:/mods/mymod/data/text/mastertextfile.csv";
        var spy = new FakeGameIndexService();
        var reload = new FakeReloadService
        {
            LastWorkspaceConfig = new WorkspaceConfiguration([], [], ["c:/mods/mymod/data/text"], [], "csv")
        };

        var handler = BuildHandler(spy, reload: reload);
        await handler.Handle(Deleted(csvUri), CancellationToken.None);

        Assert.Equal(1, reload.LocalisationReloadCount);
        Assert.Empty(spy.Removals);
    }

    [Fact]
    public async Task Handle_MultipleTextRootChanges_TriggersExactlyOneLocalisationReload()
    {
        const string csvUri = "file:///c:/mods/mymod/data/text/a.csv";
        const string propsUri = "file:///c:/mods/mymod/data/text/b.properties";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\data\text\a.csv"] = new("key,ENGLISH"),
            [@"c:\mods\mymod\data\text\b.properties"] = new("")
        });
        var spy = new FakeGameIndexService();
        var reload = new FakeReloadService
        {
            LastWorkspaceConfig = new WorkspaceConfiguration([], [], ["c:/mods/mymod/data/text"], [], "csv")
        };

        var request = new DidChangeWatchedFilesParams
        {
            Changes = new Container<FileEvent>(
                new FileEvent { Uri = DocumentUri.From(csvUri), Type = FileChangeType.Changed },
                new FileEvent { Uri = DocumentUri.From(propsUri), Type = FileChangeType.Changed })
        };
        var handler = BuildHandler(spy, fs: fs, reload: reload);
        await handler.Handle(request, CancellationToken.None);

        Assert.Equal(1, reload.LocalisationReloadCount);
    }

    [Fact]
    public async Task Handle_CsvOutsideAnyTextRoot_NotRoutedToLocalisationReload()
    {
        const string csvUri = "file:///c:/mods/mymod/notes/scratch.csv";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\notes\scratch.csv"] = new("a,b")
        });
        var spy = new FakeGameIndexService();
        var reload = new FakeReloadService
        {
            LastWorkspaceConfig = new WorkspaceConfiguration([], [], ["c:/mods/mymod/data/text"], [], "csv")
        };

        var handler = BuildHandler(spy, fs: fs, reload: reload);
        await handler.Handle(Changed(csvUri), CancellationToken.None);

        Assert.Equal(0, reload.LocalisationReloadCount);
    }

    /// <summary>
    ///     A file in a subfolder of a text root is not the loader's business, so it must not force a
    ///     rebuild.
    ///     <para>
    ///         The text-root test was a recursive prefix match while
    ///         <c>LocalisationLoader.EnumerateFromTextRoots</c> globs <c>TopDirectoryOnly</c>, so a
    ///         change below the root paid for a full localisation reload that could not load the file
    ///         that triggered it.
    ///     </para>
    /// </summary>
    [Fact]
    public async Task Handle_CsvInASubfolderOfATextRoot_NotRoutedToLocalisationReload()
    {
        const string csvUri = "file:///c:/mods/mymod/data/text/archive/old.csv";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\data\text\archive\old.csv"] = new("key,ENGLISH")
        });
        var spy = new FakeGameIndexService();
        var reload = new FakeReloadService
        {
            LastWorkspaceConfig = new WorkspaceConfiguration([], [], ["c:/mods/mymod/data/text"], [], "csv")
        };

        var handler = BuildHandler(spy, fs: fs, reload: reload);
        await handler.Handle(Changed(csvUri), CancellationToken.None);

        Assert.Equal(0, reload.LocalisationReloadCount);
    }

    /// <summary>A text root written in another spelling than the changed file's folder is the same folder.</summary>
    [Fact]
    public async Task Handle_CsvInATextRootWrittenInAnotherSpelling_IsRoutedToLocalisationReload()
    {
        const string csvUri = "file:///c:/mods/mymod/data/text/strings.csv";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\data\text\strings.csv"] = new("key,ENGLISH")
        });
        var reload = new FakeReloadService
        {
            LastWorkspaceConfig = new WorkspaceConfiguration([], [], ["c:/Mods/MyMod/Data/Text"], [], "csv")
        };

        var handler = BuildHandler(new FakeGameIndexService(), fs: fs, reload: reload);
        await handler.Handle(Changed(csvUri), CancellationToken.None);

        Assert.Equal(1, reload.LocalisationReloadCount);
    }

    /// <summary>
    ///     DAT is a localisation format a project can declare, and the engine's own files are DAT -
    ///     it went unwatched entirely, so the one format that is genuinely split per language never
    ///     noticed a change on disk.
    /// </summary>
    [Fact]
    public async Task Handle_DatInATextRoot_IsRoutedToLocalisationReload()
    {
        const string datUri = "file:///c:/mods/mymod/data/text/mastertextfile_english.dat";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\data\text\mastertextfile_english.dat"] = new([1, 2, 3])
        });
        var spy = new FakeGameIndexService();
        var reload = new FakeReloadService
        {
            LastWorkspaceConfig = new WorkspaceConfiguration([], [], ["c:/mods/mymod/data/text"], [], "dat")
        };

        var handler = BuildHandler(spy, fs: fs, reload: reload);
        await handler.Handle(Changed(datUri), CancellationToken.None);

        Assert.Equal(1, reload.LocalisationReloadCount);
    }

    [Fact]
    public async Task Handle_CsvChanged_NoWorkspaceConfigYet_NotRoutedToLocalisationReload()
    {
        // LastWorkspaceConfig is null before the first successful LoadAsync - the handler must not
        // throw, and the change is simply ignored as an unrecognised document.
        const string csvUri = "file:///c:/mods/mymod/data/text/mastertextfile.csv";
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\data\text\mastertextfile.csv"] = new("key,ENGLISH")
        });
        var spy = new FakeGameIndexService();
        var reload = new FakeReloadService();

        var handler = BuildHandler(spy, fs: fs, reload: reload);
        var ex = await Record.ExceptionAsync(() => handler.Handle(Changed(csvUri), CancellationToken.None));

        Assert.Null(ex);
        Assert.Equal(0, reload.LocalisationReloadCount);
    }

    // ── batching: expensive reactions run once per notification ────────────────

    [Fact]
    public async Task Handle_MultipleAssetChanges_ReglobsAssetCatalogOnce()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\data\art\textures\a.tga"] = new(""),
            [@"c:\data\art\textures\b.dds"] = new(""),
            [@"c:\data\art\models\c.alo"] = new("")
        });
        var spy = new FakeGameIndexService();

        var handler = BuildHandler(spy, fs: fs);
        await handler.Handle(Changed(
            "file:///c:/data/art/textures/a.tga",
            "file:///c:/data/art/textures/b.dds",
            "file:///c:/data/art/models/c.alo"), CancellationToken.None);

        Assert.Equal(1, spy.AssetApplications);
    }

    [Fact]
    public async Task Handle_MultipleDynamicEnumChanges_RescansEnumCatalogOnce()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\data\xml\gameconstants.xml"] =
                new("<GameConstants><Armor_Types>Armor_Structure</Armor_Types></GameConstants>"),
            [@"c:\mods\mymod\data\xml\surfacefxtriggertype.xml"] =
                new("<Enum><Entry>Dirt</Entry></Enum>")
        });
        var spy = new FakeGameIndexService();
        var schema = new SchemaProviderBuilder().WithEnums(
            new EnumDefinition
            {
                Name = "ArmorType", Kind = EnumKind.DynamicXml,
                SourceFile = "data/xml/gameconstants.xml$Armor_Types", Values = []
            },
            new EnumDefinition
            {
                Name = "SurfaceFXTriggerType", Kind = EnumKind.DynamicXml,
                SourceFile = "data/xml/surfacefxtriggertype.xml", Values = []
            }).Build();
        var reload = new FakeReloadService
        {
            LastWorkspaceConfig = new WorkspaceConfiguration(["c:/mods/mymod/data/xml"], [], [], [], "csv")
        };

        var handler = BuildHandler(spy, fs: fs, reload: reload, schema: schema);
        await handler.Handle(Changed(
            "file:///c:/mods/mymod/data/xml/gameconstants.xml",
            "file:///c:/mods/mymod/data/xml/surfacefxtriggertype.xml"), CancellationToken.None);

        Assert.Single(spy.DynamicEnumApplications);
    }

    [Fact]
    public async Task Handle_MultiplePgprojChanges_ReloadsOnce()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\mymod.pgproj"] = new("{}"),
            [@"c:\mods\dep\dep.pgproj"] = new("{}")
        });
        var reload = new FakeReloadService();

        var handler = BuildHandler(fs: fs, reload: reload);
        await handler.Handle(Changed(
            "file:///c:/mods/mymod/mymod.pgproj",
            "file:///c:/mods/dep/dep.pgproj"), CancellationToken.None);

        Assert.Equal(1, reload.ReloadCount);
    }

    [Fact]
    public async Task Handle_PgprojAndAssetChanged_ReloadSubsumesAssetReglob()
    {
        // The full project reload re-runs every catalog itself - a separate asset re-glob in the
        // same notification would be redundant work on the old configuration.
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\mymod.pgproj"] = new("{}"),
            [@"c:\data\art\textures\a.tga"] = new("")
        });
        var spy = new FakeGameIndexService();
        var reload = new FakeReloadService();

        var handler = BuildHandler(spy, fs: fs, reload: reload);
        await handler.Handle(Changed(
            "file:///c:/mods/mymod/mymod.pgproj",
            "file:///c:/data/art/textures/a.tga"), CancellationToken.None);

        Assert.Equal(1, reload.ReloadCount);
        Assert.Equal(0, spy.AssetApplications);
    }

    [Fact]
    public async Task Handle_PgprojAndCsvChanged_ReloadSubsumesLocalisationReload()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\mymod.pgproj"] = new("{}"),
            [@"c:\mods\mymod\data\text\mastertextfile.csv"] = new("key,ENGLISH")
        });
        var reload = new FakeReloadService
        {
            LastWorkspaceConfig = new WorkspaceConfiguration([], [], ["c:/mods/mymod/data/text"], [], "csv")
        };

        var handler = BuildHandler(fs: fs, reload: reload);
        await handler.Handle(Changed(
            "file:///c:/mods/mymod/mymod.pgproj",
            "file:///c:/mods/mymod/data/text/mastertextfile.csv"), CancellationToken.None);

        Assert.Equal(1, reload.ReloadCount);
        Assert.Equal(0, reload.LocalisationReloadCount);
    }

    // The watcher's reload names the project files that changed, so the service can tell the echo of a
    // write it has already loaded from a change.
    [Fact]
    public async Task Handle_PgprojChanged_AsksWithTheProjectFilesThatChanged()
    {
        var reload = new FakeReloadService();
        var handler = BuildHandler(reload: reload);

        await handler.Handle(Changed(
            "file:///c:/mods/mymod/mymod.pgproj",
            "file:///c:/mods/dep/dep.pgproj"), CancellationToken.None);

        var asked = Assert.Single(reload.ProjectFilesAsked);
        Assert.Equal(["c:/mods/dep/dep.pgproj", "c:/mods/mymod/mymod.pgproj"], asked.Select(GamePaths.Key).Order());
    }

    // A project file that holds what was loaded asks for no reload, and the other changes of the same
    // notification are still handled: the reload that would have covered them did not run.
    [Fact]
    public async Task Handle_PgprojHoldsWhatWasLoaded_StillHandlesTheOtherChanges()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\mymod.pgproj"] = new("{}"),
            [@"c:\data\art\textures\a.tga"] = new(""),
            [@"c:\mods\mymod\data\text\mastertextfile.csv"] = new("key,ENGLISH")
        });
        var spy = new FakeGameIndexService();
        var reload = new FakeReloadService
        {
            ProjectFilesChanged = false,
            LastWorkspaceConfig = new WorkspaceConfiguration([], [], ["c:/mods/mymod/data/text"], [], "csv")
        };

        var handler = BuildHandler(spy, fs: fs, reload: reload);
        await handler.Handle(Changed(
            "file:///c:/mods/mymod/mymod.pgproj",
            "file:///c:/data/art/textures/a.tga",
            "file:///c:/mods/mymod/data/text/mastertextfile.csv"), CancellationToken.None);

        Assert.Equal(0, reload.ReloadCount);
        Assert.Equal(1, spy.AssetApplications);
        Assert.Equal(1, reload.LocalisationReloadCount);
    }

    // A change to the load order reloads whatever the project file holds: only a project file's own
    // change is a question.
    [Fact]
    public async Task Handle_RegistryAndPgprojChanged_ReloadsWithoutAsking()
    {
        var fs = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\mymod.pgproj"] = new("{}"),
            [ModXml + @"\GameObjectFiles.xml"] = new("<Game_Object_Files/>")
        });
        var reload = new FakeReloadService
        {
            ProjectFilesChanged = false,
            LastWorkspaceConfig = new WorkspaceConfiguration([ModXml], [], [], [], null)
        };
        var handler = BuildHandler(fs: fs, reload: reload, schema: ObjectRegistrySchema());

        await handler.Handle(Changed(
            "file:///c:/mods/mymod/mymod.pgproj",
            "file:///c:/mods/mymod/data/xml/GameObjectFiles.xml"), CancellationToken.None);

        Assert.Equal(1, reload.ReloadCount);
        Assert.Empty(reload.ProjectFilesAsked);
    }

    // ── fakes ─────────────────────────────────────────────────────────────────

    private sealed class FakeReloadService : IModProjectReloadService
    {
        /// <summary>The reloads that ran, the watcher's included when the files had changed.</summary>
        public int ReloadCount { get; private set; }

        public int LocalisationReloadCount { get; private set; }

        /// <summary>What the watcher's reload finds: whether a project file no longer holds what was loaded.</summary>
        public bool ProjectFilesChanged { get; init; } = true;

        /// <summary>The project files of each of the watcher's reloads.</summary>
        public List<IReadOnlyCollection<string>> ProjectFilesAsked { get; } = [];

        public WorkspaceConfiguration? LastWorkspaceConfig { get; init; }
        public IReadOnlyList<string>? LastWorkspaceRoots => null;

        public Task LoadAsync(IEnumerable<string> workspaceRoots, CancellationToken ct)
        {
            return Task.CompletedTask;
        }

        public Task ReloadAsync(CancellationToken ct)
        {
            ReloadCount++;
            return Task.CompletedTask;
        }

        public Task<bool> ReloadIfProjectFilesChangedAsync(IReadOnlyCollection<string> projectFiles,
            CancellationToken ct)
        {
            ProjectFilesAsked.Add(projectFiles);
            if (ProjectFilesChanged) ReloadCount++;
            return Task.FromResult(ProjectFilesChanged);
        }

        public Task ReloadLocalisationAsync(CancellationToken ct)
        {
            LocalisationReloadCount++;
            return Task.CompletedTask;
        }
    }

    // ── a step of the replay that fails ──────────────────────────

    private static readonly string[] ReplayChanges =
    [
        "file:///c:/mods/mymod/data/art/models/hull.alo",
        "file:///c:/mods/mymod/data/xml/gameconstants.xml",
        "file:///c:/mods/mymod/data/text/mastertextfile.csv"
    ];

    /// <summary>A workspace where one notification reaches every step of the replay: a model, an enum source and a text file.</summary>
    private static (MockFileSystem Files, ISchemaProvider Schema, FakeReloadService Reload) ReplayWorkspace()
    {
        var files = new MockFileSystem(new Dictionary<string, MockFileData>
        {
            [@"c:\mods\mymod\data\art\models\hull.alo"] = new(""),
            [@"c:\mods\mymod\data\xml\gameconstants.xml"] = new("<GameConstants/>"),
            [@"c:\mods\mymod\data\text\mastertextfile.csv"] = new("")
        });
        var schema = new SchemaProviderBuilder().WithEnums(new EnumDefinition
        {
            Name = "ArmorType", Kind = EnumKind.DynamicXml,
            SourceFile = "data/xml/gameconstants.xml$Armor_Types", Values = []
        }).Build();
        var reload = new FakeReloadService
        {
            LastWorkspaceConfig = new WorkspaceConfiguration(
                ["c:/mods/mymod/data/xml"], [], ["c:/mods/mymod/data/text"], ["c:/mods/mymod/data/art"], "csv")
        };
        return (files, schema, reload);
    }

    /// <summary>
    ///     A step of the replay that fails does not take the steps after it along. A model folder that
    ///     could not be listed left the enum catalog, the texts and the preview's conversion as they
    ///     were, and during startup the failure went on into the gate's drain.
    /// </summary>
    [Theory]
    [InlineData("assets")]
    [InlineData("models")]
    [InlineData("enums")]
    public async Task Handle_WhenAStepOfTheReplayFails_TheOtherStepsStillRun_AndTheFailureIsLogged(string failing)
    {
        var (files, schema, reload) = ReplayWorkspace();
        var indexer = new FaultyIndexer(failing);
        var preview = new ToldBuilder();
        var logger = new RecordingLogger<GameDidChangeWatchedFilesHandler>();
        var handler = BuildHandler(fs: files, reload: reload, schema: schema, previewCache: preview,
            workspaceIndexer: indexer, logger: logger);

        await handler.Handle(Changed(ReplayChanges), CancellationToken.None);

        string[] steps = ["assets", "models", "enums"];
        Assert.Equal(steps.Where(step => step != failing), indexer.Ran);
        Assert.Equal(1, reload.LocalisationReloadCount);
        Assert.Single(preview.Calls);
        var line = Assert.Single(logger.Lines, logged => logged.Level == LogLevel.Warning);
        Assert.Contains(failing, Assert.IsType<IOException>(line.Exception).Message);
    }

    [Fact]
    public async Task Handle_WhenThePreviewConversionFails_TheNotificationStillEnds_AndTheFailureIsLogged()
    {
        var (files, schema, reload) = ReplayWorkspace();
        var indexer = new FaultyIndexer(null);
        var logger = new RecordingLogger<GameDidChangeWatchedFilesHandler>();
        var handler = BuildHandler(fs: files, reload: reload, schema: schema, previewCache: new FaultyBuilder(),
            workspaceIndexer: indexer, logger: logger);

        await handler.Handle(Changed(ReplayChanges), CancellationToken.None);

        Assert.Equal(["assets", "models", "enums"], indexer.Ran);
        var line = Assert.Single(logger.Lines, logged => logged.Level == LogLevel.Warning);
        Assert.IsType<IOException>(line.Exception);
    }

    /// <summary>An indexer that keeps the steps of the replay that ran, and fails in the one it is told to.</summary>
    private sealed class FaultyIndexer(string? failing) : IWorkspaceIndexer
    {
        public List<string> Ran { get; } = [];

        public void PreScanMetafiles(WorkspaceConfiguration config, IReadOnlyList<string> roots)
        {
        }

        public Task<int> IndexDocumentsAsync(WorkspaceConfiguration config, CancellationToken ct,
            Action<int, int>? progress = null)
        {
            return Task.FromResult(0);
        }

        public void ApplyAssetCatalog(WorkspaceConfiguration config)
        {
            Step("assets");
        }

        public void ApplyModelBoneCatalog(WorkspaceConfiguration config)
        {
        }

        public void RefreshModels(IReadOnlyCollection<string> changedPaths, WorkspaceConfiguration config)
        {
            Step("models");
        }

        public void ApplyDynamicEnumCatalog(IReadOnlyList<string> xmlRoots)
        {
            Step("enums");
        }

        private void Step(string step)
        {
            if (step == failing)
                throw new IOException($"The {step} step cannot read its folder.");
            Ran.Add(step);
        }
    }

    /// <summary>A preview cache builder that cannot take a changed file.</summary>
    private sealed class FaultyBuilder : IPreviewCacheBuilder
    {
        public void StartUnlessBuilt()
        {
        }

        public void Prioritise(IReadOnlyList<PreviewBuildItem> items)
        {
        }

        public void FilesChanged(IReadOnlyCollection<string> paths)
        {
            throw new IOException("The preview cache folder cannot be written.");
        }

        public void Cancel()
        {
        }
    }

    /// <summary>
    ///     A gate that is already open, so a change is handled on the spot. The buffering path is the
    ///     startup pipeline's own concern and is covered by <c>StartupGateTest</c>.
    /// </summary>
    private sealed class OpenStartupGate : IStartupGate
    {
        public bool IsOpen => true;

        public event Action? Opened
        {
            add { }
            remove { }
        }

        public Task RunOrBufferAsync(string name, Func<CancellationToken, Task> action, CancellationToken ct)
        {
            return action(ct);
        }

        public Task OpenAsync()
        {
            return Task.CompletedTask;
        }
    }
}
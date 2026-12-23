// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using System.Reflection;
using System.Runtime.CompilerServices;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;
using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Diagnostics.Suppression;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using LspRange = OmniSharp.Extensions.LanguageServer.Protocol.Models.Range;

namespace PG.StarWarsGame.LSP.Core.Tests.Diagnostics;

public sealed class DiagnosticsPublisherBaseTest
{
    // ── origin ────────────────────────────────────────────────────────────────
    //
    // One server per open project means a Problems view fed by several servers. Every diagnostic
    // names the project that raised it, and a diagnostic on a dependency's file names the layer,
    // so "which project said this" is answered where the diagnostic is read. Applied in the base,
    // once, rather than at every site that builds a Diagnostic.

    private static string DriveRoot => Path.GetPathRoot(Path.GetFullPath("."))!;
    // ── helpers ──────────────────────────────────────────────────────────────

    private static GameIndex IndexWithDoc(string uri)
    {
        var doc = new DocumentIndex(uri, 1, ImmutableArray<GameSymbol>.Empty,
            ImmutableArray<GameReference>.Empty);
        return new GameIndex(
            BaselineIndex.Empty,
            ImmutableDictionary<string, DocumentIndex>.Empty.Add(uri, doc),
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty,
            ImmutableDictionary<string, ImmutableArray<GameReference>>.Empty);
    }

    // ReSharper disable once UnusedTupleComponentInReturnValue - the helper returns everything a test might need; some tests ignore a part
    private static (ConcretePublisher publisher,
        List<PublishDiagnosticsParams> published,
        FakeGameIndexService indexService,
        FakeGameWorkspaceHost workspaceHost) Build(string extension = ".xml", int debounceMs = 0, bool enabled = true,
            TimeProvider? clock = null)
    {
        var published = new List<PublishDiagnosticsParams>();
        var indexService = new FakeGameIndexService();
        var workspaceHost = new FakeGameWorkspaceHost();
        var publisher = new ConcretePublisher(p =>
        {
            // A run a moved clock released publishes on another thread than the one that counts.
            lock (published)
            {
                published.Add(p);
            }
        }, indexService, workspaceHost, extension, debounceMs, enabled, clock: clock);
        return (publisher, published, indexService, workspaceHost);
    }

    /// <summary>A debounce window no test waits out: only a clock that is moved ends it.</summary>
    private const int LongWindowMs = 600_000;

    /// <summary>Waits for the run a moved clock released, which publishes on another thread.</summary>
    private static async Task PublishedAsync(List<PublishDiagnosticsParams> published)
    {
        var deadline = DateTime.UtcNow + TimeSpan.FromSeconds(10);
        while (DateTime.UtcNow < deadline)
        {
            lock (published)
            {
                if (published.Count > 0) return;
            }

            await Task.Delay(5, TestContext.Current.CancellationToken);
        }
    }

    /// <summary>
    ///     How many publishes the runs a moved clock released come to. Each of them runs on a thread of its
    ///     own, so the count is taken once none has been added for a while and not at the first.
    /// </summary>
    private static async Task<int> PublishedInAllAsync(List<PublishDiagnosticsParams> published)
    {
        await PublishedAsync(published);
        var count = -1;
        while (true)
        {
            lock (published)
            {
                if (published.Count == count) return count;
                count = published.Count;
            }

            await Task.Delay(200, TestContext.Current.CancellationToken);
        }
    }

    private static (ProjectLayerMap Map, string DepXml, string ModXml) LayeredMap()
    {
        var depXml = Path.Combine(DriveRoot, "dep", "data", "xml");
        var modXml = Path.Combine(DriveRoot, "mod", "data", "xml");
        var map = new ProjectLayerMap(new FileHelper(new MockFileSystem()));
        map.SetLayers([
            new ProjectLayer(0, "Core Library", [depXml], [], [], [], null, "/dep/dep.pgproj"),
            new ProjectLayer(1, "My Mod", [modXml], [], [], [], null, "/mod/mod.pgproj")
        ]);
        return (map, depXml, modXml);
    }

    public static TheoryData<string, int> SetupsAndRanks()
    {
        var data = new TheoryData<string, int>();
        foreach (var (name, rank) in ProjectSetup.NamesAndRanks) data.Add(name, rank);
        return data;
    }

    // Every shape, a file in every layer (#280): the project the server runs for raises it, and a
    // file of a lower layer names that layer.
    [Theory]
    [MemberData(nameof(SetupsAndRanks))]
    public void Publish_InEveryShape_StampsTheLeaf_AndNamesALowerLayer(string name, int rank)
    {
        var setup = ProjectSetup.Named(name);
        var map = new ProjectLayerMap(new FileHelper(new MockFileSystem()));
        map.SetLayers(setup.Layers);
        var uri = setup.Uri(rank, "Xml/Units.xml");
        var (published, indexService, host) = BuildWithOrigin(map, Problem());
        host.With(uri, "<Root/>");

        indexService.Raise(IndexWithDoc(uri));

        var diagnostic = Assert.Single(Assert.Single(published).Diagnostics);
        Assert.Equal("aetswg (Mod)", diagnostic.Source);
        if (rank == setup.LeafRank)
            Assert.Null(diagnostic.RelatedInformation);
        else
            Assert.Equal("Dependency - " + setup.Projects[rank], Assert.Single(diagnostic.RelatedInformation!).Message);
    }

    private static Diagnostic Problem(string? source = null)
    {
        return new Diagnostic
        {
            Range = new LspRange(new Position(0, 0),
                new Position(0, 1)),
            Message = "a problem",
            Code = new DiagnosticCode("AET-001-0001"),
            Source = source
        };
    }

    private static (List<PublishDiagnosticsParams> published, FakeGameIndexService indexService, FakeGameWorkspaceHost
        host)
        BuildWithOrigin(IProjectLayerMap? layerMap, params Diagnostic[] diagnostics)
    {
        var published = new List<PublishDiagnosticsParams>();
        var indexService = new FakeGameIndexService();
        var host = new FakeGameWorkspaceHost();
        _ = new ConcretePublisher(p => published.Add(p), indexService, host, ".xml", 0, true,
            diagnostics, null, null, layerMap);
        return (published, indexService, host);
    }

    [Fact]
    public void Publish_StampsTheProjectNameAsTheSource()
    {
        var (map, _, modXml) = LayeredMap();
        var uri = new FileHelper(new MockFileSystem()).PathToFileUri(Path.Combine(modXml, "units.xml"));
        var (published, indexService, host) = BuildWithOrigin(map, Problem());
        host.With(uri, "<Root/>");

        indexService.Raise(IndexWithDoc(uri));

        var diagnostic = Assert.Single(Assert.Single(published).Diagnostics);
        Assert.Equal("aetswg (My Mod)", diagnostic.Source);
        Assert.Null(diagnostic.RelatedInformation);
    }

    // A folder that is really named %41 is %2541 in the address. Decoded once too often it read as A:
    // the file lay in no layer, and a problem in a library's file read as one of the project's own.
    [Fact]
    public void Publish_OnALibrarysFileInAFolderWithAPercentSign_NamesTheLibrary()
    {
        var files = new FileHelper(new MockFileSystem());
        var libraryXml = Path.Combine(DriveRoot, "%41", "library", "data", "xml");
        var map = new ProjectLayerMap(files);
        map.SetLayers([
            new ProjectLayer(0, "Core Library", [libraryXml], [], [], [], null, "/%41/library/library.pgproj"),
            new ProjectLayer(1, "My Mod", [Path.Combine(DriveRoot, "mod", "data", "xml")], [], [], [], null,
                "/mod/mod.pgproj")
        ]);
        var uri = files.PathToFileUri(Path.Combine(libraryXml, "units.xml"));
        var (published, indexService, host) = BuildWithOrigin(map, Problem());
        host.With(uri, "<Root/>");

        indexService.Raise(IndexWithDoc(uri));

        var diagnostic = Assert.Single(Assert.Single(published).Diagnostics);
        Assert.Equal("Dependency - Core Library", Assert.Single(diagnostic.RelatedInformation!).Message);
    }

    [Fact]
    public void Publish_WithoutLayers_StampsTheBareSource()
    {
        var (published, indexService, host) = BuildWithOrigin(null, Problem());
        host.With("file:///a.xml", "<Root/>");

        indexService.Raise(IndexWithDoc("file:///a.xml"));

        Assert.Equal("aetswg", Assert.Single(Assert.Single(published).Diagnostics).Source);
    }

    [Fact]
    public void Publish_ReplacesTheServersOwnSourceWithTheProjectTag()
    {
        // Every producer stamps the server id today; that is the one the tag replaces.
        var (map, _, modXml) = LayeredMap();
        var uri = new FileHelper(new MockFileSystem()).PathToFileUri(Path.Combine(modXml, "units.xml"));
        var (published, indexService, host) = BuildWithOrigin(map, Problem(AppProperties.LspServerId));
        host.With(uri, "<Root/>");

        indexService.Raise(IndexWithDoc(uri));

        Assert.Equal("aetswg (My Mod)", Assert.Single(Assert.Single(published).Diagnostics).Source);
    }

    [Fact]
    public void Publish_KeepsASourceADiagnosticAlreadyHas()
    {
        var (map, _, modXml) = LayeredMap();
        var uri = new FileHelper(new MockFileSystem()).PathToFileUri(Path.Combine(modXml, "units.xml"));
        var (published, indexService, host) = BuildWithOrigin(map, Problem("someone-else"));
        host.With(uri, "<Root/>");

        indexService.Raise(IndexWithDoc(uri));

        Assert.Equal("someone-else", Assert.Single(Assert.Single(published).Diagnostics).Source);
    }

    [Fact]
    public void Publish_OnADependencyDocument_NamesItsLayer()
    {
        var (map, depXml, _) = LayeredMap();
        var uri = new FileHelper(new MockFileSystem()).PathToFileUri(Path.Combine(depXml, "infantry.xml"));
        var (published, indexService, host) = BuildWithOrigin(map, Problem());
        host.With(uri, "<Root/>");

        indexService.Raise(IndexWithDoc(uri));

        var diagnostic = Assert.Single(Assert.Single(published).Diagnostics);
        // Raised by the project, about a file of its dependency: both are named.
        Assert.Equal("aetswg (My Mod)", diagnostic.Source);
        var related = Assert.Single(diagnostic.RelatedInformation!);
        Assert.Equal("Dependency - Core Library", related.Message);
        Assert.Equal(DocumentUri.From(uri), related.Location.Uri);
    }

    // ── tests ─────────────────────────────────────────────────────────────────

    [Fact]
    public void OnIndexChanged_PublishesForMatchingOpenDocuments()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With("file:///a.xml", "content");
        workspaceHost.With("file:///b.lua", "content");

        indexService.Raise(IndexWithDoc("file:///a.xml"));

        Assert.Single(published);
        Assert.Equal("file:///a.xml", published[0].Uri.ToString());
    }

    [Fact]
    public void OnIndexChanged_SkipsDocumentsWithWrongExtension()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With("file:///b.lua", "content");

        indexService.Raise(GameIndex.Empty);

        Assert.Empty(published);
    }

    [Fact]
    public void OnIndexChanged_ClearsStaleUrisOnClose()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With("file:///a.xml", "content");
        indexService.Raise(IndexWithDoc("file:///a.xml"));
        published.Clear();

        // Remove doc from workspace host - next fire should clear it
        workspaceHost.Remove("file:///a.xml");
        indexService.Raise(GameIndex.Empty);

        Assert.Single(published);
        Assert.Equal("file:///a.xml", published[0].Uri.ToString());
        Assert.Empty(published[0].Diagnostics);
    }

    [Fact]
    public void OnIndexChanged_DoesNotClearUrisThatRemainsOpen()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With("file:///a.xml", "text1");
        indexService.Raise(IndexWithDoc("file:///a.xml"));
        var countAfterFirst = published.Count;

        // Doc remains open - fire again; no stale-clear publish expected for it
        indexService.Raise(IndexWithDoc("file:///a.xml"));

        // Second fire: 1 publish for the open doc, no extra stale-clear
        Assert.Equal(countAfterFirst + 1, published.Count);
    }

    // ── debounce tests ─────────────────────────────────────────────────────────

    [Fact]
    public async Task OnIndexChanged_ManyRapidChanges_BatchesToSinglePublish()
    {
        var clock = new FakeTimeProvider();
        var (_, published, indexService, workspaceHost) = Build(debounceMs: LongWindowMs, clock: clock);
        workspaceHost.With("file:///a.xml", "content");

        for (var i = 0; i < 10; i++)
            indexService.Raise(IndexWithDoc("file:///a.xml"));

        clock.Advance(TimeSpan.FromMilliseconds(LongWindowMs));

        Assert.Equal(1, await PublishedInAllAsync(published));
        // The runs and not only what they publish: a second one finds the index of the first and has
        // nothing to publish, so the count above alone holds without any batching.
        Assert.Equal(1, indexService.CurrentReads);
    }

    [Fact]
    public async Task OnIndexChanged_SingleChange_NotPublishedImmediately_ThenPublishedAfterDebounce()
    {
        var clock = new FakeTimeProvider();
        var (_, published, indexService, workspaceHost) = Build(debounceMs: LongWindowMs, clock: clock);
        workspaceHost.With("file:///a.xml", "content");

        indexService.Raise(IndexWithDoc("file:///a.xml"));

        clock.Advance(TimeSpan.FromMilliseconds(LongWindowMs - 1));
        Assert.Empty(published); // not yet - one millisecond short of the window

        clock.Advance(TimeSpan.FromMilliseconds(1));
        await PublishedAsync(published);

        Assert.Single(published); // published after debounce
    }

    // A writer reads the index and then raises the event, and another writer can do both in between: the
    // snapshot handed over last is then the older one. The delayed run reads the index as it is by then.
    [Fact]
    public async Task OnIndexChanged_HandedAnOlderIndexLast_TheDelayedRunPublishesAgainstTheCurrentOne()
    {
        var (publisher, _, indexService, workspaceHost) = Build(debounceMs: 20);
        workspaceHost.With("file:///a.xml", "content");
        var older = IndexWithDoc("file:///a.xml");
        var newer = IndexWithDoc("file:///a.xml");
        indexService.Current = newer;

        indexService.Raise(newer);
        indexService.Raise(older);
        var deadline = DateTime.UtcNow + TimeSpan.FromSeconds(30);
        while (publisher.Analysed == 0 && DateTime.UtcNow < deadline)
            await Task.Delay(10, TestContext.Current.CancellationToken);

        Assert.Same(newer, publisher.LastIndex);
    }

    [Fact]
    public void OnIndexChanged_DiagnosticsDisabled_PublishesNothing()
    {
        var (_, published, indexService, workspaceHost) = Build(enabled: false);
        workspaceHost.With("file:///a.xml", "content");

        indexService.Raise(IndexWithDoc("file:///a.xml"));

        Assert.Empty(published);
    }

    [Fact]
    public void OnIndexChanged_SkipsDocumentsWithPublishDiagnosticsFalse()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.AddOrUpdate("file:///a.xml", "content", 1, false);

        indexService.Raise(IndexWithDoc("file:///a.xml"));

        Assert.Empty(published);
    }

    // ── scoped re-publish (content-only edits touch only the edited doc) ──────

    [Fact]
    public void IndexChanged_OnlyOneDocumentEntryChanged_RepublishesOnlyThatDocument()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With("file:///a.xml", "content");
        workspaceHost.With("file:///b.xml", "content");

        var docA = new DocumentIndex("file:///a.xml", 1, ImmutableArray<GameSymbol>.Empty,
            ImmutableArray<GameReference>.Empty);
        var docB = new DocumentIndex("file:///b.xml", 1, ImmutableArray<GameSymbol>.Empty,
            ImmutableArray<GameReference>.Empty);
        var index1 = GameIndex.Empty with
        {
            Documents = ImmutableDictionary<string, DocumentIndex>.Empty
                .Add("file:///a.xml", docA).Add("file:///b.xml", docB)
        };
        indexService.Raise(index1);
        published.Clear();

        // Content-only edit of a.xml: only its Documents entry is replaced; the workspace symbol
        // dictionaries (and all other index fields) keep their references.
        var index2 = index1 with
        {
            Documents = index1.Documents.SetItem("file:///a.xml", docA with { Version = 2 })
        };
        indexService.Raise(index2);

        Assert.Single(published);
        Assert.Equal("file:///a.xml", published[0].Uri.ToString());
    }

    [Fact]
    public void IndexChanged_WorkspaceDefinitionsChanged_RepublishesAllOpenDocuments()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With("file:///a.xml", "content");
        workspaceHost.With("file:///b.xml", "content");

        var index1 = IndexWithDoc("file:///a.xml");
        indexService.Raise(index1);
        published.Clear();

        // A symbol-shape change can invalidate cross-document diagnostics everywhere.
        var sym = new GameSymbol("UNIT_A", GameSymbolKind.XmlObject, "Unit",
            new FileOrigin("file:///a.xml", 1, null), null);
        var index2 = index1 with
        {
            WorkspaceDefinitions = index1.WorkspaceDefinitions.Add("UNIT_A", [sym])
        };
        indexService.Raise(index2);

        Assert.Equal(2, published.Count);
    }

    // A rule may read another document's tags: a hardpoint file is checked against the units that
    // attach it, a variant against its base. A content-only edit of one of them changes nothing the
    // index shares, yet the other's findings change with it.
    private static (GameIndex Before, GameIndex After) RelatedEdit(bool editedReferencesTheOther)
    {
        var unit = new DocumentIndex("file:///units.xml", 1,
            [
                new GameSymbol("Frigate", GameSymbolKind.XmlObject, "Unit",
                    new FileOrigin("file:///units.xml", 1, null), null)
            ],
            [new GameReference("HP_Salvo", null, null, "file:///units.xml", 2, 0, 8)]);
        var hardpoints = new DocumentIndex("file:///hardpoints.xml", 1,
            [
                new GameSymbol("HP_Salvo", GameSymbolKind.XmlObject, "HardPoint",
                    new FileOrigin("file:///hardpoints.xml", 1, null), null)
            ],
            []);
        var before = GameIndex.Empty with
        {
            Documents = ImmutableDictionary<string, DocumentIndex>.Empty
                .Add(unit.DocumentUri, unit).Add(hardpoints.DocumentUri, hardpoints).Add("file:///other.xml",
                    new DocumentIndex("file:///other.xml", 1, [], []))
        };
        var edited = editedReferencesTheOther ? unit : hardpoints;
        return (before, before with
        {
            Documents = before.Documents.SetItem(edited.DocumentUri, edited with { Version = 2 })
        });
    }

    [Theory]
    [InlineData(true, "file:///hardpoints.xml")]
    [InlineData(false, "file:///units.xml")]
    public void IndexChanged_AContentOnlyEdit_AlsoRepublishesTheDocumentsItIsRelatedTo(bool editUnits, string other)
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With("file:///units.xml", "content");
        workspaceHost.With("file:///hardpoints.xml", "content");
        workspaceHost.With("file:///other.xml", "content");
        var (before, after) = RelatedEdit(editUnits);
        indexService.Raise(before);
        published.Clear();

        indexService.Raise(after);

        Assert.Contains(published, p => p.Uri.ToString() == other);
        Assert.DoesNotContain(published, p => p.Uri.ToString() == "file:///other.xml");
    }

    // The load order decides which definition counts: a new one changes findings anywhere.
    [Fact]
    public void IndexChanged_LoadOrderChanged_RepublishesAllOpenDocuments()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With("file:///a.xml", "content");
        workspaceHost.With("file:///b.xml", "content");
        var index = IndexWithDoc("file:///a.xml");
        indexService.Raise(index);
        published.Clear();

        indexService.Raise(index with { LoadOrder = LoadOrder.From([], [], ["musicevents.xml"]) });

        Assert.Equal(2, published.Count);
    }

    /// <summary>The parts of the index a run does not compare as a whole, and what it does instead.</summary>
    private static readonly HashSet<string> ComparedOtherwise = new(StringComparer.Ordinal)
    {
        // Entry by entry: a document is published again for its own entry or a related document's.
        nameof(GameIndex.Documents)
    };

    public static TheoryData<string> PartsComparedAsAWhole()
    {
        return
        [
            .. typeof(GameIndex).GetProperties(BindingFlags.Public | BindingFlags.Instance)
                .Where(p => p.SetMethod is not null && !ComparedOtherwise.Contains(p.Name))
                .Select(p => p.Name)
        ];
    }

    // A rule may read any part of the index, so a part that changes alone changes findings anywhere. A
    // part added to the index fails here until a run compares it.
    [Theory]
    [MemberData(nameof(PartsComparedAsAWhole))]
    public void IndexChanged_OnePartReplaced_RepublishesAllOpenDocuments(string part)
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With("file:///a.xml", "content");
        workspaceHost.With("file:///b.xml", "content");
        var index = IndexWithDoc("file:///a.xml");
        indexService.Raise(index);
        published.Clear();

        var replaced = index with { };
        var property = typeof(GameIndex).GetProperty(part)!;
        // A run compares references, so another object of the same class is enough, with nothing in it.
        property.SetValue(replaced, RuntimeHelpers.GetUninitializedObject(property.GetValue(index)!.GetType()));
        indexService.Raise(replaced);

        Assert.Equal(2, published.Count);
    }

    [Fact]
    public void IndexChanged_NewlyOpenedDocument_PublishedEvenWhenIndexIsIdentical()
    {
        var (_, published, indexService, workspaceHost) = Build();
        workspaceHost.With("file:///a.xml", "content");

        var index = IndexWithDoc("file:///a.xml");
        indexService.Raise(index);
        published.Clear();

        // didOpen of an unedited, already-indexed file re-fires IndexChanged with the same index
        // (the unchanged-content fast path) - the newly opened doc still needs its diagnostics.
        workspaceHost.With("file:///b.xml", "content");
        indexService.Raise(index);

        Assert.Single(published);
        Assert.Equal("file:///b.xml", published[0].Uri.ToString());
    }

    // ── error isolation ───────────────────────────────────────────────────────

    [Fact]
    public void PublishForDocument_Throws_DoesNotAbortOtherDocuments()
    {
        var published = new List<PublishDiagnosticsParams>();
        var indexService = new FakeGameIndexService();
        var workspaceHost = new FakeGameWorkspaceHost();
        // a.xml throws; b.xml should still receive diagnostics
        _ = new ThrowingPublisher(p => published.Add(p), indexService, workspaceHost,
            "file:///a.xml");
        workspaceHost.With("file:///a.xml", "content");
        workspaceHost.With("file:///b.xml", "content");

        indexService.Raise(GameIndex.Empty);

        Assert.True(published.Any(p => p.Uri.ToString() == "file:///b.xml"),
            "b.xml should receive diagnostics even though a.xml threw");
    }

    [Fact]
    public void PublishForDocument_Throws_EmptyDiagnosticsPublishedForFailedDocument()
    {
        var published = new List<PublishDiagnosticsParams>();
        var indexService = new FakeGameIndexService();
        var workspaceHost = new FakeGameWorkspaceHost();
        _ = new ThrowingPublisher(p => published.Add(p), indexService, workspaceHost,
            "file:///a.xml");
        workspaceHost.With("file:///a.xml", "content");

        indexService.Raise(GameIndex.Empty);

        var forA = published.FirstOrDefault(p => p.Uri.ToString() == "file:///a.xml");
        Assert.NotNull(forA);
        Assert.Empty(forA.Diagnostics);
    }

    // ── suppression (applied in the base, so every language gets it) ──────────

    private static Diagnostic Diag(string? code, int line)
    {
        return new Diagnostic
        {
            Range = new LspRange(new Position(line, 0), new Position(line, 5)),
            Message = "problem",
            Code = code is null ? (DiagnosticCode?)null : new DiagnosticCode(code)
        };
    }

    private static (List<PublishDiagnosticsParams> published, FakeGameIndexService indexService)
        BuildSuppressing(
            IReadOnlyList<Diagnostic> diagnostics,
            IReadOnlyList<SuppressionRange>? ranges = null,
            IReadOnlyList<SuppressionMatcher>? global = null)
    {
        var published = new List<PublishDiagnosticsParams>();
        var indexService = new FakeGameIndexService();
        var workspaceHost = new FakeGameWorkspaceHost();
        _ = new ConcretePublisher(p => published.Add(p), indexService, workspaceHost, ".xml",
            0, true, diagnostics, ranges,
            global is null ? null : new FakeGlobalSuppressionStore(global));
        workspaceHost.With("file:///a.xml", "content");
        return (published, indexService);
    }

    private static IReadOnlyList<Diagnostic> PublishedDiagnostics(
        IReadOnlyList<Diagnostic> diagnostics,
        IReadOnlyList<SuppressionRange>? ranges = null,
        IReadOnlyList<SuppressionMatcher>? global = null)
    {
        var (published, indexService) = BuildSuppressing(diagnostics, ranges, global);
        indexService.Raise(IndexWithDoc("file:///a.xml"));
        return published.Single().Diagnostics.ToList();
    }

    [Fact]
    public void Publish_DropsADiagnosticCoveredByADocumentRange()
    {
        var range = new SuppressionRange(
            SuppressionMatcher.ForId(new DiagnosticId(4, 1)), SuppressionScope.Node, 2, 4, 1);

        var result = PublishedDiagnostics([Diag("aetswg-004-0001", 3)], [range]);

        Assert.Empty(result);
    }

    // The range is a line window: the same id reported outside it is a different occurrence and
    // must survive.
    [Fact]
    public void Publish_KeepsTheSameIdReportedOutsideTheRange()
    {
        var range = new SuppressionRange(
            SuppressionMatcher.ForId(new DiagnosticId(4, 1)), SuppressionScope.Node, 2, 4, 1);

        var result = PublishedDiagnostics([Diag("aetswg-004-0001", 9)], [range]);

        Assert.Single(result);
    }

    [Fact]
    public void Publish_DropsADiagnosticMatchedByAGlobalSuppression()
    {
        var result = PublishedDiagnostics(
            [Diag("aetswg-004-0001", 3)],
            global: [SuppressionMatcher.ForGroup(DiagnosticGroup.Assets)]);

        Assert.Empty(result);
    }

    // A diagnostic that cannot be named by a suppression must stay visible - never silently
    // dropped because it happens to lack a parseable code.
    [Theory]
    [InlineData(null)]
    [InlineData("story-chain")]
    [InlineData("not-an-id")]
    public void Publish_KeepsDiagnosticsThatNoSuppressionCouldName(string? code)
    {
        var range = new SuppressionRange(
            SuppressionMatcher.ForGroup(DiagnosticGroup.Assets), SuppressionScope.File, 0, int.MaxValue, 0);

        var result = PublishedDiagnostics([Diag(code, 3)], [range]);

        Assert.Single(result);
    }

    [Fact]
    public void Publish_WithNoSuppressionsInForce_PassesEverythingThrough()
    {
        var result = PublishedDiagnostics([Diag("aetswg-004-0001", 3), Diag(null, 4)]);

        Assert.Equal(2, result.Count);
    }

    // A suppression added while documents are open changes which of their diagnostics are shown,
    // never what was found: the published set is filtered again, and nothing is analysed again.
    [Fact]
    public async Task ApplyGlobalSuppressions_DropsTheNewlySuppressed_WithoutAnalysingAgain()
    {
        var published = new List<PublishDiagnosticsParams>();
        var indexService = new FakeGameIndexService();
        var workspaceHost = new FakeGameWorkspaceHost();
        var store = new FakeGlobalSuppressionStore([]);
        var publisher = new ConcretePublisher(p => published.Add(p), indexService, workspaceHost, ".xml",
            0, true, [Diag("aetswg-004-0001", 3), Diag("aetswg-005-0001", 4)], null, store);
        workspaceHost.With("file:///a.xml", "content");
        indexService.Raise(IndexWithDoc("file:///a.xml"));

        store.Add(SuppressionMatcher.ForId(new DiagnosticId(4, 1)));
        await publisher.ApplyGlobalSuppressionsAsync(TestContext.Current.CancellationToken);

        Assert.Equal(2, published.Count);
        Assert.Equal("aetswg-005-0001", Assert.Single(published[^1].Diagnostics).Code?.String);
        Assert.Equal(1, publisher.Analysed);
    }

    [Fact]
    public async Task ApplyGlobalSuppressions_SendsNothingForADocumentItDoesNotChange()
    {
        var published = new List<PublishDiagnosticsParams>();
        var indexService = new FakeGameIndexService();
        var workspaceHost = new FakeGameWorkspaceHost();
        var store = new FakeGlobalSuppressionStore([]);
        var publisher = new ConcretePublisher(p => published.Add(p), indexService, workspaceHost, ".xml",
            0, true, [Diag("aetswg-005-0001", 4)], null, store);
        workspaceHost.With("file:///a.xml", "content");
        indexService.Raise(IndexWithDoc("file:///a.xml"));

        store.Add(SuppressionMatcher.ForId(new DiagnosticId(4, 1)));
        await publisher.ApplyGlobalSuppressionsAsync(TestContext.Current.CancellationToken);

        Assert.Single(published);
    }

    // ── fakes ─────────────────────────────────────────────────────────────────

    private sealed class ConcretePublisher : DiagnosticsPublisherBase
    {
        private readonly IReadOnlyList<Diagnostic> _diagnostics;
        private readonly IReadOnlyList<SuppressionRange> _ranges;

        public ConcretePublisher(
            Action<PublishDiagnosticsParams> publish,
            IGameIndexService indexService,
            IGameWorkspaceHost workspaceHost,
            string extension,
            int debounceMs = 0,
            bool enabled = true,
            IReadOnlyList<Diagnostic>? diagnostics = null,
            IReadOnlyList<SuppressionRange>? ranges = null,
            IGlobalSuppressionStore? globalSuppressions = null,
            IProjectLayerMap? layerMap = null,
            TimeProvider? clock = null)
            : base(new DelegateSink(publish), indexService, workspaceHost,
                ServerOptions.Default with
                {
                    DiagnosticsDebounce = TimeSpan.FromMilliseconds(debounceMs), Clock = clock ?? TimeProvider.System
                },
                NullLogger.Instance, globalSuppressions ?? new FakeGlobalSuppressionStore(),
                layerMap ?? new ProjectLayerMap(new FileHelper(new MockFileSystem())), TestCatalogues.English)
        {
            FileExtension = extension;
            DiagnosticsEnabled = enabled;
            _diagnostics = diagnostics ?? [];
            _ranges = ranges ?? [];
        }

        protected override string FileExtension { get; }

        protected override bool DiagnosticsEnabled { get; }

        /// <summary>How many times a document was analysed - the work a suppression must not repeat.</summary>
        public int Analysed { get; private set; }

        /// <summary>The index the last analysis was handed.</summary>
        public GameIndex? LastIndex { get; private set; }

        protected override void PublishForDocument(string uri, string text, GameIndex index)
        {
            LastIndex = index;
            Analysed++;
            // Where a real publisher applies it: with the diagnostics and the parsed document it
            // built them from both in hand.
            Publish(new PublishDiagnosticsParams
            {
                Uri = DocumentUri.From(uri),
                Diagnostics = new Container<Diagnostic>(FilterSuppressed(_diagnostics, _ranges))
            });
        }
    }

    /// <summary>The tests hand the base a delegate, as the publishers once did; the sink carries it.</summary>
    private sealed class DelegateSink(Action<PublishDiagnosticsParams> publish) : IDiagnosticsSink
    {
        public void Publish(PublishDiagnosticsParams diagnostics)
        {
            publish(diagnostics);
        }
    }

    private sealed class ThrowingPublisher : DiagnosticsPublisherBase
    {
        private readonly string _throwingUri;

        public ThrowingPublisher(
            Action<PublishDiagnosticsParams> publish,
            IGameIndexService indexService,
            IGameWorkspaceHost workspaceHost,
            string throwingUri)
            : base(new DelegateSink(publish), indexService, workspaceHost, TestServerOptions.Immediate,
                NullLogger.Instance, new FakeGlobalSuppressionStore(),
                new ProjectLayerMap(new FileHelper(new MockFileSystem())), TestCatalogues.English)
        {
            _throwingUri = throwingUri;
        }

        protected override string FileExtension => ".xml";

        protected override void PublishForDocument(string uri, string text, GameIndex index)
        {
            if (uri == _throwingUri)
                throw new InvalidOperationException("Simulated document processing failure");

            Publish(new PublishDiagnosticsParams
            {
                Uri = DocumentUri.From(uri),
                Diagnostics = new Container<Diagnostic>()
            });
        }
    }
}

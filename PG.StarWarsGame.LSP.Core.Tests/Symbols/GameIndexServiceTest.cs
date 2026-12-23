// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Localisation;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Testing;

namespace PG.StarWarsGame.LSP.Core.Tests.Symbols;

public sealed class GameIndexServiceTest
{
    // ── helpers / fakes ──────────────────────────────────────────────────────

    private static GameSymbol Symbol(string id, string uri = "file:///f.xml")
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, "Unit", new FileOrigin(uri, 1, null), null);
    }

    private static GameReference Reference(string targetId, string docUri = "file:///f.xml")
    {
        return new GameReference(targetId, null, null, docUri, 1, 0, 4);
    }

    private static DocumentGroupMembership GroupMembership(string groupKey, string memberUri = "file:///f.xml")
    {
        return new DocumentGroupMembership(
            new GroupMembership(groupKey, "SFXEvent", new FileOrigin(memberUri, 1, null)),
            2, 4, groupKey.Length);
    }

    private static DocumentIndex Doc(string uri, int version,
        GameSymbol[]? symbols = null, GameReference[]? refs = null,
        DocumentGroupMembership[]? groupMemberships = null)
    {
        return new DocumentIndex(uri, version,
            (symbols ?? []).ToImmutableArray(),
            (refs ?? []).ToImmutableArray(),
            GroupMemberships: (groupMemberships ?? []).ToImmutableArray());
    }

    private static IGameIndexService Build(params IGameDocumentParser[] parsers)
    {
        return new GameIndexService(new FileHelper(new MockFileSystem()), parsers,
            NullLogger<GameIndexService>.Instance, new ProjectLayerMap(new FileHelper(new MockFileSystem())),
            DistinctObjectNameHash.Instance);
    }

    // ── ApplyBaseline ────────────────────────────────────────────────────────

    [Fact]
    public void ApplyBaseline_Updates_Current_Baseline()
    {
        var svc = Build();
        var baseline = new BaselineIndex(
            ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty.Add("A", [Symbol("A")]),
            DateTimeOffset.UtcNow, "h",
            ImmutableDictionary<string, ImmutableArray<string>>.Empty,
            ImmutableDictionary<string, ImmutableArray<string>>.Empty);

        svc.ApplyBaseline(baseline);

        Assert.Equal(baseline, svc.Current.Baseline);
    }

    [Fact]
    public void ApplyBaseline_Fires_IndexChanged()
    {
        var svc = Build();
        GameIndex? fired = null;
        svc.IndexChanged += idx => fired = idx;

        svc.ApplyBaseline(BaselineIndex.Empty);

        Assert.NotNull(fired);
    }

    // ── ApplyLoadOrder ───────────────────────────────────────────────────────

    // The load order decides which shipped definitions count, so publishing it changes what every
    // lookup answers, and every consumer of the index is told.
    [Fact]
    public void ApplyLoadOrder_PublishesTheOrder_AndFiresIndexChanged()
    {
        var svc = Build();
        GameIndex? fired = null;
        svc.IndexChanged += idx => fired = idx;
        var order = LoadOrder.From([], [], ["musicevents.xml"]);

        svc.ApplyLoadOrder(order);

        Assert.Same(order, svc.Current.LoadOrder);
        Assert.Same(order, fired?.LoadOrder);
    }

    // ── ApplyModelBones ──────────────────────────────────────────────────────

    [Fact]
    public void ApplyModelBones_Updates_Current_ModelBones()
    {
        var svc = Build();
        var bones = ImmutableDictionary.Create<string, ImmutableArray<string>>(StringComparer.OrdinalIgnoreCase)
            .Add("data/art/models/unit.alo", ["root", "turret_bone"]);

        svc.ApplyModelBones(bones);

        Assert.Equal(["root", "turret_bone"], svc.Current.ModelBones["data/art/models/unit.alo"].ToArray());
    }

    [Fact]
    public void ApplyModelBones_Fires_IndexChanged()
    {
        var svc = Build();
        GameIndex? fired = null;
        svc.IndexChanged += idx => fired = idx;

        svc.ApplyModelBones(
            ImmutableDictionary.Create<string, ImmutableArray<string>>(StringComparer.OrdinalIgnoreCase));

        Assert.NotNull(fired);
    }

    // ── DynamicEnumChanged (scoped event for dynamic-enum caches) ───────────────

    [Fact]
    public void ApplyBaseline_Fires_DynamicEnumChanged()
    {
        var svc = Build();
        GameIndex? fired = null;
        svc.DynamicEnumChanged += idx => fired = idx;

        svc.ApplyBaseline(BaselineIndex.Empty);

        Assert.NotNull(fired);
    }

    [Fact]
    public void ApplyWorkspaceDynamicEnumValues_Fires_DynamicEnumChanged()
    {
        var svc = Build();
        GameIndex? fired = null;
        svc.DynamicEnumChanged += idx => fired = idx;
        var values = ImmutableDictionary<string, ImmutableArray<string>>.Empty.Add("DamageType", ["MOD_DMG"]);

        svc.ApplyWorkspaceDynamicEnumValues(values);

        Assert.NotNull(fired);
        Assert.Equal(values, fired!.WorkspaceDynamicEnumValues);
    }

    [Fact]
    public void ApplyModelBones_DoesNotFire_DynamicEnumChanged()
    {
        var svc = Build();
        var fired = false;
        svc.DynamicEnumChanged += _ => fired = true;

        svc.ApplyModelBones(
            ImmutableDictionary.Create<string, ImmutableArray<string>>(StringComparer.OrdinalIgnoreCase));

        Assert.False(fired);
    }

    [Fact]
    public void ApplyLocalisation_DoesNotFire_DynamicEnumChanged()
    {
        var svc = Build();
        var fired = false;
        svc.DynamicEnumChanged += _ => fired = true;

        svc.ApplyLocalisation(new StubLocalisationIndex());

        Assert.False(fired);
    }

    // ── URI normalization - canonical form at the index boundary ────────────

    [Fact]
    public async Task UpdateDocumentAsync_MixedCaseUri_KeepsTheCaseAndIsFoundByEitherSpelling()
    {
        // The key keeps the case the client or scanner sent, because that case is the file's real
        // name and the only copy of it we hold. Finding it regardless of spelling is the
        // dictionary's comparer, not a flattened key - see DocumentUris.
        var svc = Build(new FakeParser(Doc("", 0)));

        await svc.UpdateDocumentAsync("file:///C:/Data/Units.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        Assert.Equal("file:///C:/Data/Units.xml", Assert.Single(svc.Current.Documents).Key);
        Assert.True(svc.Current.Documents.ContainsKey("file:///c:/data/units.xml"));
        Assert.True(svc.Current.Documents.ContainsKey("file:///C:/Data/Units.xml"));
    }

    [Fact]
    public async Task UpdateDocumentAsync_SameFileDifferentUriCase_SingleDocument()
    {
        // An LSP sync event (mixed case) followed by a scanner re-index (canonical) must
        // not create two entries for the same file.
        var svc = Build(new FakeParser(Doc("", 0)));

        await svc.UpdateDocumentAsync("file:///C:/Data/Units.xml", "<X/>", 1, TestContext.Current.CancellationToken);
        await svc.UpdateDocumentAsync("file:///c:/data/units.xml", "<Y/>", 2, TestContext.Current.CancellationToken);

        Assert.Single(svc.Current.Documents);
    }

    [Fact]
    public async Task RemoveDocument_MixedCaseUri_RemovesCanonicalEntry()
    {
        var sym = Symbol("UNIT_A");
        var svc = Build(new FakeParser(Doc("", 0, [sym])));
        await svc.UpdateDocumentAsync("file:///c:/data/units.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        svc.RemoveDocument("file:///C:/DATA/UNITS.XML");

        Assert.False(svc.Current.Documents.ContainsKey("file:///c:/data/units.xml"));
        Assert.False(svc.Current.WorkspaceDefinitions.ContainsKey("UNIT_A"));
    }

    // ── UpdateDocumentAsync - basic ──────────────────────────────────────────

    [Fact]
    public async Task UpdateDocumentAsync_BarePathAndFileUri_TreatedAsSameDocument()
    {
        var sym = Symbol("UNIT_A");
        var svc = Build(new FakeParser(Doc("", 0, [sym])));

        await svc.UpdateDocumentAsync(@"d:\data\units.xml", "<X/>", 1, TestContext.Current.CancellationToken);
        await svc.UpdateDocumentAsync("file:///d:/data/units.xml", "<X/>", 2, TestContext.Current.CancellationToken);

        Assert.Single(svc.Current.Documents);
        Assert.Single(svc.Current.WorkspaceDefinitions["UNIT_A"]);
    }

    [Fact]
    public async Task UpdateDocumentAsync_Populates_WorkspaceDefinitions()
    {
        var sym = Symbol("UNIT_A");
        var svc = Build(new FakeParser(Doc("", 0, [sym])));

        await svc.UpdateDocumentAsync("file:///units.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        Assert.True(svc.Current.WorkspaceDefinitions.ContainsKey("UNIT_A"));
    }

    [Fact]
    public async Task UpdateDocumentAsync_Populates_WorkspaceReferences()
    {
        var reference = Reference("TARGET");
        var svc = Build(new FakeParser(Doc("", 0, refs: [reference])));

        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        Assert.True(svc.Current.WorkspaceReferences.ContainsKey("TARGET"));
    }

    [Fact]
    public async Task UpdateDocumentAsync_Populates_WorkspaceGroupMemberships()
    {
        var gm = GroupMembership("MY_GROUP");
        var svc = Build(new FakeParser(Doc("", 0, groupMemberships: [gm])));

        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        Assert.True(svc.Current.WorkspaceGroupMemberships.ContainsKey("MY_GROUP"));
        Assert.Single(svc.Current.WorkspaceGroupMemberships["MY_GROUP"]);
        Assert.Equal("MY_GROUP", svc.Current.WorkspaceGroupMemberships["MY_GROUP"][0].GroupKey);
    }

    [Fact]
    public async Task RemoveDocument_Strips_WorkspaceGroupMemberships()
    {
        var gm = GroupMembership("MY_GROUP");
        var svc = Build(new FakeParser(Doc("", 0, groupMemberships: [gm])));
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        svc.RemoveDocument("file:///f.xml");

        Assert.Empty(svc.Current.WorkspaceGroupMemberships);
    }

    [Fact]
    public async Task UpdateDocumentAsync_TwoDocsSameGroupKey_MembersAreAggregated()
    {
        var gm1 = GroupMembership("SHARED_GROUP", "file:///a.xml");
        var gm2 = GroupMembership("SHARED_GROUP", "file:///b.xml");
        var parserA = new FakeParser(Doc("", 0, groupMemberships: [gm1]));
        var parserB = new FakeParser(Doc("", 0, groupMemberships: [gm2]));
        var svc = Build(new MultiParser(parserA, parserB));

        await svc.UpdateDocumentAsync("file:///a.xml", "<X/>", 1, TestContext.Current.CancellationToken);
        await svc.UpdateDocumentAsync("file:///b.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        Assert.Equal(2, svc.Current.WorkspaceGroupMemberships["SHARED_GROUP"].Length);
    }

    [Fact]
    public async Task UpdateDocumentAsync_Fires_IndexChanged()
    {
        var svc = Build(new FakeParser(Doc("", 0)));
        GameIndex? fired = null;
        svc.IndexChanged += idx => fired = idx;

        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        Assert.NotNull(fired);
    }

    [Fact]
    public async Task UpdateDocumentAsync_Is_NoOp_When_No_Parser_Matches()
    {
        var svc = Build(new FakeParser(Doc("", 0, [Symbol("A")])));
        svc.IndexChanged += _ => throw new Exception("should not fire");

        // .lua extension - FakeParser only handles .xml
        await svc.UpdateDocumentAsync("file:///script.lua", "fn()", 1, TestContext.Current.CancellationToken);

        Assert.Empty(svc.Current.WorkspaceDefinitions);
    }

    // ── UpdateDocumentAsync - stale-version guard ────────────────────────────

    [Fact]
    public async Task UpdateDocumentAsync_Drops_Strictly_Older_Version()
    {
        var svc = Build(new FakeParser(Doc("", 0, [Symbol("UNIT_V2")])));
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 2, TestContext.Current.CancellationToken);

        // A strictly older version must not overwrite a newer committed version.
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        Assert.Equal(2, svc.Current.Documents["file:///f.xml"].Version);
    }

    [Fact]
    public async Task UpdateDocumentAsync_Same_Version_Fires_IndexChanged()
    {
        // Re-opening the same file at the same version (e.g. DidOpen after a scan at v0,
        // then DidOpen again at v1) must still fire IndexChanged so diagnostics are published.
        var svc = Build(new FakeParser(Doc("", 0)));
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        var fired = false;
        svc.IndexChanged += _ => fired = true;
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        Assert.True(fired);
    }

    // ── OpenDocumentAsync - didOpen version-epoch reset ──────────────────────
    // LSP client versions restart at 1 for every open session, but the committed version
    // survives a didClose re-index (deliberately, so an unsaved-edit revert is not dropped).
    // Without an epoch reset the NEXT session's didOpen/didChange at v1/v2 lose against the
    // previous session's v3 and are silently dropped as stale.

    [Fact]
    public async Task OpenDocumentAsync_LowerVersionChangedContent_AppliesNewContent()
    {
        var svc = Build(new TextSymbolParser());
        await svc.UpdateDocumentAsync("file:///f.xml", "OLD", 3, TestContext.Current.CancellationToken);

        await svc.OpenDocumentAsync("file:///f.xml", "NEW", 1, TestContext.Current.CancellationToken);

        Assert.Equal(1, svc.Current.Documents["file:///f.xml"].Version);
        Assert.True(svc.Current.WorkspaceDefinitions.ContainsKey("NEW"));
        Assert.False(svc.Current.WorkspaceDefinitions.ContainsKey("OLD"));
    }

    [Fact]
    public async Task OpenDocumentAsync_UnchangedContentLowerVersion_ResetsVersionWithoutReparse()
    {
        var counting = new CountingParser(Doc("", 0, [Symbol("A")]));
        var svc = Build(counting);
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 3, TestContext.Current.CancellationToken);

        await svc.OpenDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        Assert.Equal(1, svc.Current.Documents["file:///f.xml"].Version);
        Assert.Equal(1, counting.ParseCount);
    }

    [Fact]
    public async Task OpenDocumentAsync_EpochReset_ThenChangeAtLowerClientVersion_Applies()
    {
        // The full reported sequence: session 1 leaves v3 committed; session 2 opens at v1
        // (unchanged content) and edits at v2 - the edit must not be dropped as stale.
        var svc = Build(new TextSymbolParser());
        await svc.UpdateDocumentAsync("file:///f.xml", "OLD", 3, TestContext.Current.CancellationToken);

        await svc.OpenDocumentAsync("file:///f.xml", "OLD", 1, TestContext.Current.CancellationToken);
        await svc.UpdateDocumentAsync("file:///f.xml", "NEW", 2, TestContext.Current.CancellationToken);

        Assert.Equal(2, svc.Current.Documents["file:///f.xml"].Version);
        Assert.True(svc.Current.WorkspaceDefinitions.ContainsKey("NEW"));
        Assert.False(svc.Current.WorkspaceDefinitions.ContainsKey("OLD"));
    }

    [Fact]
    public async Task OpenDocumentAsync_InBulk_AppliesOverHigherCommittedVersion()
    {
        var svc = Build(new TextSymbolParser());
        await svc.UpdateDocumentAsync("file:///f.xml", "OLD", 3, TestContext.Current.CancellationToken);

        using (svc.BeginBulkUpdate())
        {
            await svc.OpenDocumentAsync("file:///f.xml", "NEW", 1, TestContext.Current.CancellationToken);
        }

        Assert.Equal(1, svc.Current.Documents["file:///f.xml"].Version);
        Assert.True(svc.Current.WorkspaceDefinitions.ContainsKey("NEW"));
        Assert.False(svc.Current.WorkspaceDefinitions.ContainsKey("OLD"));
    }

    [Fact]
    public async Task OpenDocumentAsync_SameVersionUnchangedContent_FiresIndexChanged()
    {
        // Mirrors UpdateDocumentAsync_Same_Version_Fires_IndexChanged for the open path:
        // diagnostics must re-publish on re-open even when nothing changed.
        var svc = Build(new FakeParser(Doc("", 0)));
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        var fired = false;
        svc.IndexChanged += _ => fired = true;
        await svc.OpenDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        Assert.True(fired);
    }

    // ── UpdateDocumentAsync - document replacement ───────────────────────────

    // A variable of a script means nothing to a name in the data: Empire = Find_Player("Empire") at the top
    // of a mod's script leaves the shipped faction the definition of Empire, in either way a file is indexed.
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task UpdateDocument_VariableOfAScript_IsNoDefinitionOfItsName(bool inBulk)
    {
        var faction = Symbol("Empire");
        var svc = Build(new VariableParser());
        svc.ApplyBaseline(BaselineIndex.Empty with
        {
            Symbols = ImmutableDictionary<string, ImmutableArray<GameSymbol>>.Empty.Add("Empire", [faction])
        });

        using (inBulk ? svc.BeginBulkUpdate() : null)
        {
            await svc.UpdateDocumentAsync("file:///s.lua", "EMPIRE", 1, TestContext.Current.CancellationToken);
        }

        Assert.Equal("EMPIRE", Assert.Single(svc.Current.Documents["file:///s.lua"].Symbols).Id);
        Assert.Same(faction, svc.Current.Resolve("Empire"));
        Assert.Equal([faction], svc.Current.ResolveAll("Empire"));
        Assert.Empty(svc.Current.WorkspaceDefinitions);
    }

    // Lua keeps names apart by case, so the table does too, and it follows the script.
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task UpdateDocument_VariablesOfAScript_AreInATableOfTheirOwn(bool inBulk)
    {
        var svc = Build(new VariableParser());

        await Index("Names names", 1);
        Assert.Equal(["Names", "names"], Variables());
        var table = svc.Current.WorkspaceLuaVariables;

        await Index("Names Other", 2);
        Assert.Equal(["Names", "Other"], Variables());
        Assert.NotSame(table, svc.Current.WorkspaceLuaVariables);

        using (inBulk ? svc.BeginBulkUpdate() : null)
        {
            svc.RemoveDocument("file:///s.lua");
        }

        Assert.Empty(Variables());
        return;

        async Task Index(string text, int version)
        {
            using (inBulk ? svc.BeginBulkUpdate() : null)
            {
                await svc.UpdateDocumentAsync("file:///s.lua", text, version, TestContext.Current.CancellationToken);
            }
        }

        IEnumerable<string> Variables()
        {
            return svc.Current.WorkspaceLuaVariables.Keys.Order(StringComparer.Ordinal);
        }
    }

    [Fact]
    public async Task UpdateDocumentAsync_Replaces_Old_Symbols_With_New_Ones()
    {
        var old = Symbol("OLD_UNIT");
        var updated = Symbol("NEW_UNIT");

        // First parse: returns OLD_UNIT
        var svc = Build(new FakeParser(Doc("", 0, [old])));
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        Assert.True(svc.Current.WorkspaceDefinitions.ContainsKey("OLD_UNIT"));

        // Second parse of same URI: FakeParser still returns OLD_UNIT but with version 2;
        // swap the parser to return NEW_UNIT
        var svc2 = new GameIndexService(new FileHelper(new MockFileSystem()),
            [new FakeParser(Doc("", 0, [updated]))], NullLogger<GameIndexService>.Instance,
            new ProjectLayerMap(new FileHelper(new MockFileSystem())), DistinctObjectNameHash.Instance);
        // Apply the first document manually then update
        await svc2.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);
        await svc2.UpdateDocumentAsync("file:///f.xml", "<Y/>", 2, TestContext.Current.CancellationToken);

        Assert.False(svc2.Current.WorkspaceDefinitions.ContainsKey("OLD_UNIT"));
        Assert.True(svc2.Current.WorkspaceDefinitions.ContainsKey("NEW_UNIT"));
    }

    [Fact]
    public async Task UpdateDocumentAsync_Strips_Old_References_On_Replace()
    {
        var oldRef = Reference("OLD_TARGET");
        var newRef = Reference("NEW_TARGET");

        var svc = Build(new FakeParser(Doc("", 0, refs: [oldRef])));
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        Assert.True(svc.Current.WorkspaceReferences.ContainsKey("OLD_TARGET"));

        var svc2 = new GameIndexService(new FileHelper(new MockFileSystem()),
            [new FakeParser(Doc("", 0, refs: [newRef]))], NullLogger<GameIndexService>.Instance,
            new ProjectLayerMap(new FileHelper(new MockFileSystem())), DistinctObjectNameHash.Instance);
        await svc2.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);
        await svc2.UpdateDocumentAsync("file:///f.xml", "<Y/>", 2, TestContext.Current.CancellationToken);

        Assert.False(svc2.Current.WorkspaceReferences.ContainsKey("OLD_TARGET"));
        Assert.True(svc2.Current.WorkspaceReferences.ContainsKey("NEW_TARGET"));
    }

    // ── InjectDocument ───────────────────────────────────────────────────────

    [Fact]
    public void InjectDocument_AddsDocumentToIndex()
    {
        var svc = Build();
        var sym = Symbol("UNIT_A");
        var doc = Doc("file:///f.xml", 0, [sym]);

        svc.InjectDocument(doc);

        Assert.True(svc.Current.Documents.ContainsKey("file:///f.xml"));
        Assert.True(svc.Current.WorkspaceDefinitions.ContainsKey("UNIT_A"));
    }

    [Fact]
    public void InjectDocument_FiresIndexChanged()
    {
        var svc = Build();
        GameIndex? fired = null;
        svc.IndexChanged += idx => fired = idx;

        svc.InjectDocument(Doc("file:///f.xml", 0));

        Assert.NotNull(fired);
    }

    [Fact]
    public void InjectDocument_NormalizesUri()
    {
        var svc = Build();

        svc.InjectDocument(Doc("file:///F.XML", 0, [Symbol("A")]));

        // Normalizing is about the scheme and the separators; the name keeps its case, and either
        // spelling finds it.
        Assert.True(svc.Current.Documents.ContainsKey("file:///f.xml"));
        Assert.True(svc.Current.Documents.ContainsKey("file:///F.XML"));
    }

    [Fact]
    public async Task InjectDocument_OverTheVersionAnEditorLeft_ReplacesTheDocumentAndKeepsTheVersion()
    {
        var sym = Symbol("UNIT_A");
        var svc = Build(new FakeParser(Doc("", 0, [sym])));
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 5, TestContext.Current.CancellationToken);

        // A snapshot's document has no version of its own. The load injects it for a file that no
        // editor has open, so what an editor left behind is the older of the two.
        svc.InjectDocument(Doc("file:///f.xml", 0, [Symbol("UNIT_B")]));

        Assert.False(svc.Current.WorkspaceDefinitions.ContainsKey("UNIT_A"));
        Assert.True(svc.Current.WorkspaceDefinitions.ContainsKey("UNIT_B"));
        Assert.Equal(5, svc.Current.Documents["file:///f.xml"].Version);
    }

    // ── RemoveDocument ───────────────────────────────────────────────────────

    [Fact]
    public async Task RemoveDocument_Removes_Document_And_Its_Symbols()
    {
        var sym = Symbol("UNIT_A");
        var svc = Build(new FakeParser(Doc("", 0, [sym])));
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        svc.RemoveDocument("file:///f.xml");

        Assert.False(svc.Current.Documents.ContainsKey("file:///f.xml"));
        Assert.False(svc.Current.WorkspaceDefinitions.ContainsKey("UNIT_A"));
    }

    [Fact]
    public async Task RemoveDocument_Removes_References()
    {
        var reference = Reference("TARGET");
        var svc = Build(new FakeParser(Doc("", 0, refs: [reference])));
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        svc.RemoveDocument("file:///f.xml");

        Assert.False(svc.Current.WorkspaceReferences.ContainsKey("TARGET"));
    }

    [Fact]
    public async Task RemoveDocument_Fires_IndexChanged()
    {
        var svc = Build(new FakeParser(Doc("", 0)));
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        var fired = false;
        svc.IndexChanged += _ => fired = true;
        svc.RemoveDocument("file:///f.xml");

        Assert.True(fired);
    }

    [Fact]
    public void RemoveDocument_Unknown_Uri_Is_NoOp()
    {
        var svc = Build();
        svc.IndexChanged += _ => throw new Exception("should not fire");

        svc.RemoveDocument("file:///never-added.xml"); // must not throw or fire event
    }

    // ── Multi-document / symbol sharing ─────────────────────────────────────

    [Fact]
    public async Task RemoveDocument_Preserves_Same_Symbol_Id_From_Other_Document()
    {
        // Two documents each define the same ID (duplicate - flagged as error in diagnostics,
        // but the index must still track both and survive individual removal correctly).
        var symA = Symbol("DUP", "file:///a.xml");
        var symB = Symbol("DUP", "file:///b.xml");

        var svcA = Build(new FakeParser(Doc("", 0, [symA])));
        await svcA.UpdateDocumentAsync("file:///a.xml", "", 1, TestContext.Current.CancellationToken);

        var svcB = new GameIndexService(new FileHelper(new MockFileSystem()),
            [new FakeParser(Doc("", 0, [symB]))], NullLogger<GameIndexService>.Instance,
            new ProjectLayerMap(new FileHelper(new MockFileSystem())), DistinctObjectNameHash.Instance);
        await svcB.UpdateDocumentAsync("file:///a.xml", "", 1, TestContext.Current.CancellationToken);
        await svcB.UpdateDocumentAsync("file:///b.xml", "", 1, TestContext.Current.CancellationToken);

        svcB.RemoveDocument("file:///a.xml");

        // b.xml's contribution must survive
        Assert.True(svcB.Current.WorkspaceDefinitions.ContainsKey("DUP"));
        Assert.Single(svcB.Current.WorkspaceDefinitions["DUP"]);
    }

    // ── unchanged-content re-parse skip ──────────────────────────────────────

    [Fact]
    public async Task UpdateDocument_SameContent_SkipsReparse_ButStillFiresIndexChanged()
    {
        var parser = new CountingParser(Doc("", 0, [Symbol("UNIT_A")]));
        var svc = Build(parser);

        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);
        Assert.Equal(1, parser.ParseCount);

        var fired = 0;
        svc.IndexChanged += _ => fired++;

        // Re-opening the same content (e.g. didOpen after the workspace scan) must NOT re-parse the
        // (potentially huge) document, but must still notify so diagnostics re-publish.
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 2, TestContext.Current.CancellationToken);

        Assert.Equal(1, parser.ParseCount);
        Assert.Equal(1, fired);
    }

    [Fact]
    public async Task UpdateDocument_ChangedContent_Reparses()
    {
        var parser = new CountingParser(Doc("", 0, [Symbol("UNIT_A")]));
        var svc = Build(parser);

        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);
        await svc.UpdateDocumentAsync("file:///f.xml", "<Y/>", 2, TestContext.Current.CancellationToken);

        Assert.Equal(2, parser.ParseCount);
    }

    // What a document defines depends on its text and on what its parser reads besides: for XML, the
    // types a registry gives the file. A reload changes those and leaves the text as it was.
    [Fact]
    public async Task UpdateDocument_SameContentOtherParseInputs_ParsesAgain()
    {
        var parser = new CountingParser(Doc("", 0, [Symbol("UNIT_A")]));
        var svc = Build(parser);
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 0, TestContext.Current.CancellationToken);

        parser.Inputs = 7;
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 0, TestContext.Current.CancellationToken);

        Assert.Equal(2, parser.ParseCount);
    }

    // As a reload indexes: every file inside one bulk scope.
    [Fact]
    public async Task UpdateDocument_InBulk_SameContentOtherParseInputs_ParsesAgain()
    {
        var parser = new CountingParser(Doc("", 0, [Symbol("UNIT_A")]));
        var svc = Build(parser);
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 0, TestContext.Current.CancellationToken);

        parser.Inputs = 7;
        using (svc.BeginBulkUpdate())
        {
            await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 0, TestContext.Current.CancellationToken);
        }

        Assert.Equal(2, parser.ParseCount);
        Assert.Equal(7, svc.Current.Documents["file:///f.xml"].ParseInputs);
    }

    [Fact]
    public async Task UpdateDocument_SameContentSameParseInputs_SkipsTheParse()
    {
        var parser = new CountingParser(Doc("", 0, [Symbol("UNIT_A")])) { Inputs = 7 };
        var svc = Build(parser);

        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 0, TestContext.Current.CancellationToken);
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 0, TestContext.Current.CancellationToken);

        Assert.Equal(1, parser.ParseCount);
    }

    // The skip returned before the layer was stamped: after a project file gained or lost a dependency, a
    // document that had not changed kept the rank of the old order.
    [Fact]
    public async Task UpdateDocument_SameContentOtherLayer_TakesTheNewLayerWithoutAParse()
    {
        var rank = 0;
        var parser = new CountingParser(Doc("", 0, [Symbol("UNIT_A")]));
        // ReSharper disable once AccessToModifiedClosure - the test moves the layer between two updates
        var svc = new GameIndexService(new FileHelper(new MockFileSystem()), [parser],
            NullLogger<GameIndexService>.Instance,
            new StubLayerMap(_ => rank, r => r == 0 ? "Alone" : "Over a library"), DistinctObjectNameHash.Instance);
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 0, TestContext.Current.CancellationToken);

        rank = 1;
        using (svc.BeginBulkUpdate())
        {
            await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 0, TestContext.Current.CancellationToken);
        }

        var document = svc.Current.Documents["file:///f.xml"];
        Assert.Equal((1, "Over a library"), (document.LayerRank, document.LayerName));
        Assert.Equal(1, parser.ParseCount);
    }

    // A reload indexes at version 0, and a document that was opened and edited holds a higher one: the
    // new layer must not be dropped as an older parse, nor the version lost.
    [Fact]
    public async Task UpdateDocument_SameContentOtherLayer_KeepsTheVersionTheDocumentHas()
    {
        var rank = 0;
        var parser = new CountingParser(Doc("", 0, [Symbol("UNIT_A")]));
        // ReSharper disable once AccessToModifiedClosure - the test moves the layer between two updates
        var svc = new GameIndexService(new FileHelper(new MockFileSystem()), [parser],
            NullLogger<GameIndexService>.Instance, new StubLayerMap(_ => rank), DistinctObjectNameHash.Instance);
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 5, TestContext.Current.CancellationToken);

        rank = 1;
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 0, TestContext.Current.CancellationToken);

        var document = svc.Current.Documents["file:///f.xml"];
        Assert.Equal(1, document.LayerRank);
        Assert.Equal(5, document.Version);
    }

    // ── text from disk ───────────────────────────────────────────────────────
    //
    // A load, a watched change and a close give the index the text of a file no editor has open, which
    // has no version. Given as version 0 it lost against whatever version an editor had left: a file
    // opened once in the session was read again neither when a registry listed it nor when it changed
    // on disk.

    private const string OnDisk = "file:///f.xml";

    /// <summary>The version and the text of the one document, as <see cref="TextSymbolParser" /> keeps them.</summary>
    private static (int Version, string Text) Held(IGameIndexService svc)
    {
        var document = svc.Current.Documents[OnDisk];
        return (document.Version, Assert.Single(document.Symbols).Id);
    }

    private static Func<CancellationToken, Task<string>> Text(string text)
    {
        return _ => Task.FromResult(text);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task UpdateFromDisk_ReplacesWhatAnEditorLeft_AndKeepsItsVersion(bool inBulk)
    {
        var svc = Build(new TextSymbolParser());
        await svc.UpdateDocumentAsync(OnDisk, "EDITED", 5, TestContext.Current.CancellationToken);

        using (inBulk ? svc.BeginBulkUpdate() : null)
        {
            await svc.UpdateFromDiskAsync(OnDisk, Text("SAVED"), TestContext.Current.CancellationToken);
        }

        Assert.Equal((5, "SAVED"), Held(svc));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task UpdateFromDisk_SameTextOtherParseInputs_ParsesAgain(bool inBulk)
    {
        var parser = new CountingParser(Doc("", 0, [Symbol("UNIT_A")]));
        var svc = Build(parser);
        await svc.UpdateDocumentAsync(OnDisk, "<X/>", 5, TestContext.Current.CancellationToken);

        parser.Inputs = 7;
        using (inBulk ? svc.BeginBulkUpdate() : null)
        {
            await svc.UpdateFromDiskAsync(OnDisk, Text("<X/>"), TestContext.Current.CancellationToken);
        }

        Assert.Equal(7, svc.Current.Documents[OnDisk].ParseInputs);
        Assert.Equal(5, svc.Current.Documents[OnDisk].Version);
    }

    // An editor's versions start at 1 again with every open. The file's text, applied over that open at
    // the version it replaced, would have every edit up to that version dropped as an older one.
    [Fact]
    public async Task UpdateFromDisk_WhenAnEditorOpensTheFileDuringTheParse_IsDropped()
    {
        var parser = new HeldParser("SAVED");
        var svc = Build(parser);
        await svc.UpdateDocumentAsync(OnDisk, "CLOSED", 5, TestContext.Current.CancellationToken);

        var fromDisk = svc.UpdateFromDiskAsync(OnDisk, Text("SAVED"), TestContext.Current.CancellationToken);
        await svc.OpenDocumentAsync(OnDisk, "OPENED", 1, TestContext.Current.CancellationToken);
        parser.Release();
        await fromDisk;
        Assert.Equal((1, "OPENED"), Held(svc));

        await svc.UpdateDocumentAsync(OnDisk, "EDITED", 2, TestContext.Current.CancellationToken);
        Assert.Equal((2, "EDITED"), Held(svc));
    }

    // The same while the file is still being read: what it held is older than what the editor hands in.
    [Fact]
    public async Task UpdateFromDisk_WhenAnEditorWritesWhileTheFileIsRead_IsDropped()
    {
        var svc = Build(new TextSymbolParser());
        var file = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);

        var fromDisk = svc.UpdateFromDiskAsync(OnDisk, _ => file.Task, TestContext.Current.CancellationToken);
        await svc.OpenDocumentAsync(OnDisk, "SAVED", 1, TestContext.Current.CancellationToken);
        await svc.UpdateDocumentAsync(OnDisk, "EDITED", 2, TestContext.Current.CancellationToken);
        file.SetResult("SAVED");
        await fromDisk;

        Assert.Equal((2, "EDITED"), Held(svc));
    }

    // And it does not end the parse of that edit: a newer text ends the parse of an older one, and with
    // both gone the index would keep what was there before either.
    [Fact]
    public async Task UpdateFromDisk_WhenAnEditorsTextIsBeingParsed_LeavesThatParseAlone()
    {
        var parser = new HeldParser("EDITED", true);
        var svc = Build(parser);
        var file = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);

        var fromDisk = svc.UpdateFromDiskAsync(OnDisk, _ => file.Task, TestContext.Current.CancellationToken);
        var edited = svc.OpenDocumentAsync(OnDisk, "EDITED", 1, TestContext.Current.CancellationToken);
        file.SetResult("SAVED");
        await fromDisk;
        parser.Release();
        await edited;

        Assert.Equal((1, "EDITED"), Held(svc));
    }

    // A document closed with unsaved edits while a load runs: the edit still waits in the load's bulk
    // scope, and the saved file has to replace it all the same.
    [Fact]
    public async Task UpdateFromDisk_AfterAnEditThatStillWaitsInABulk_ReplacesIt()
    {
        var svc = Build(new TextSymbolParser());

        using (svc.BeginBulkUpdate())
        {
            await svc.OpenDocumentAsync(OnDisk, "SAVED", 1, TestContext.Current.CancellationToken);
            await svc.UpdateDocumentAsync(OnDisk, "UNSAVED", 2, TestContext.Current.CancellationToken);
            await svc.UpdateFromDiskAsync(OnDisk, Text("SAVED"), TestContext.Current.CancellationToken);
        }

        Assert.Equal("SAVED", Held(svc).Text);
    }

    // ── Layer rank stamping ──────────────────────────────────────────────────

    [Fact]
    public async Task UpdateDocument_StampsLayerRank_AndHigherLayerWinsResolve()
    {
        var layerMap = new StubLayerMap(uri => uri.Contains("/rev/", StringComparison.Ordinal) ? 1 : 0);
        var svc = new GameIndexService(new FileHelper(new MockFileSystem()),
            [new PerUriParser("UNIT_A")], NullLogger<GameIndexService>.Instance, layerMap,
            DistinctObjectNameHash.Instance);

        await svc.UpdateDocumentAsync("file:///core/u.xml", "<X/>", 1, TestContext.Current.CancellationToken);
        await svc.UpdateDocumentAsync("file:///rev/u.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        Assert.Equal(0, svc.Current.Documents["file:///core/u.xml"].LayerRank);
        Assert.Equal(1, svc.Current.Documents["file:///rev/u.xml"].LayerRank);

        var winner = svc.Current.Resolve("UNIT_A");
        Assert.Equal("file:///rev/u.xml", ((FileOrigin)winner!.Origin).Uri);
    }

    public static TheoryData<string> Setups => new(ProjectSetup.Names);

    // Every shape (#280): each layer defines the object, each file is stamped with its layer, and the
    // leaf's definition wins - through the real layer map and the URI as the editor sends it.
    [Theory]
    [MemberData(nameof(Setups))]
    public async Task UpdateDocument_InEveryShape_StampsEachLayer_AndTheLeafWins(string name)
    {
        var setup = ProjectSetup.Named(name);
        var fileHelper = new FileHelper(new MockFileSystem());
        var layerMap = new ProjectLayerMap(fileHelper);
        layerMap.SetLayers(setup.Layers);
        var svc = new GameIndexService(fileHelper, [new PerUriParser("UNIT_A")], NullLogger<GameIndexService>.Instance,
            layerMap, DistinctObjectNameHash.Instance);

        foreach (var layer in setup.Layers)
            await svc.UpdateDocumentAsync(setup.Uri(layer.Rank, "Xml/Units.xml"), "<X/>", 1,
                TestContext.Current.CancellationToken);

        foreach (var layer in setup.Layers)
        {
            var document = svc.Current.Documents[fileHelper.NormalizeUri(setup.Uri(layer.Rank, "Xml/Units.xml"))];
            Assert.Equal(layer.Rank, document.LayerRank);
            Assert.Equal(layer.Name, document.LayerName);
        }

        var winner = (FileOrigin)svc.Current.Resolve("UNIT_A")!.Origin;
        Assert.True(DocumentUris.Same(setup.Uri(setup.LeafRank, "Xml/Units.xml"), winner.Uri));
    }

    [Fact]
    public void InjectDocument_WithLiveLayerMap_RestampsLayerRankAndName()
    {
        // Snapshots persist the LayerRank at WRITE time; when the dependency graph changes
        // between sessions the ranks renumber, and a stale injected rank silently breaks the
        // leaf-ownership gates (IsLeafOwned, LayerRankOfUri == LeafLayerRank). The live layer
        // map is authoritative.
        var layerMap = new StubLayerMap(_ => 3, _ => "Leaf");
        var svc = new GameIndexService(new FileHelper(new MockFileSystem()),
            [new FakeParser(Doc("", 0))], NullLogger<GameIndexService>.Instance, layerMap,
            DistinctObjectNameHash.Instance);

        svc.InjectDocument(Doc("file:///f.xml", 0) with { LayerRank = 1, LayerName = "Stale" });

        Assert.Equal(3, svc.Current.Documents["file:///f.xml"].LayerRank);
        Assert.Equal("Leaf", svc.Current.Documents["file:///f.xml"].LayerName);
    }

    // A rank and its name are one read of the layer map: two lookups can straddle a reload.
    [Fact]
    public async Task TheLayerStamp_IsOneReadOfTheLayerMap()
    {
        var svc = new GameIndexService(new FileHelper(new MockFileSystem()),
            [new FakeParser(Doc("", 0))], NullLogger<GameIndexService>.Instance, new PairedLayerMap(),
            DistinctObjectNameHash.Instance);

        await svc.UpdateDocumentAsync("file:///parsed.xml", "<a/>", 1, CancellationToken.None);
        svc.InjectDocument(Doc("file:///injected.xml", 0));

        foreach (var document in svc.Current.Documents.Values)
            Assert.Equal((2, "one read"), (document.LayerRank, document.LayerName));
    }

    /// <summary>A layer map whose single read answers differently from its two lookups.</summary>
    private sealed class PairedLayerMap : IProjectLayerMap
    {
        public IReadOnlyList<ProjectLayer> Layers => [];

        public void SetLayers(IReadOnlyList<ProjectLayer> layers)
        {
        }

        public int GetRank(string fileUri)
        {
            return 1;
        }

        public string? GetLayerName(int rank)
        {
            return "two lookups";
        }

        public (int Rank, string? Name) GetLayer(string fileUri)
        {
            return (2, "one read");
        }
    }

    [Fact]
    public void InjectDocument_InBulk_WithLiveLayerMap_RestampsLayerRank()
    {
        var layerMap = new StubLayerMap(_ => 3, _ => "Leaf");
        var svc = new GameIndexService(new FileHelper(new MockFileSystem()),
            [new FakeParser(Doc("", 0))], NullLogger<GameIndexService>.Instance, layerMap,
            DistinctObjectNameHash.Instance);

        using (svc.BeginBulkUpdate())
        {
            svc.InjectDocument(Doc("file:///f.xml", 0) with { LayerRank = 1, LayerName = "Stale" });
        }

        Assert.Equal(3, svc.Current.Documents["file:///f.xml"].LayerRank);
        Assert.Equal("Leaf", svc.Current.Documents["file:///f.xml"].LayerName);
    }

    // ── BeginBulkUpdate ──────────────────────────────────────────────────────

    [Fact]
    public async Task BeginBulkUpdate_Suppresses_IndexChanged_During_Scope()
    {
        var svc = Build(new FakeParser(Doc("", 0)));
        var fired = 0;
        svc.IndexChanged += _ => fired++;

        using (svc.BeginBulkUpdate())
        {
            await svc.UpdateDocumentAsync("file:///a.xml", "<X/>", 1, TestContext.Current.CancellationToken);
            await svc.UpdateDocumentAsync("file:///b.xml", "<X/>", 1, TestContext.Current.CancellationToken);
            Assert.Equal(0, fired); // still suppressed mid-scope
        }

        Assert.Equal(1, fired); // exactly one fire on dispose
    }

    [Fact]
    public async Task BeginBulkUpdate_Fires_IndexChanged_Exactly_Once_For_Many_Updates()
    {
        var svc = Build(new FakeParser(Doc("", 0)));
        var fireCount = 0;
        svc.IndexChanged += _ => fireCount++;

        using (svc.BeginBulkUpdate())
        {
            for (var i = 0; i < 10; i++)
                await svc.UpdateDocumentAsync($"file:///{i}.xml", "<X/>", 1, TestContext.Current.CancellationToken);
        }

        Assert.Equal(1, fireCount);
    }

    [Fact]
    public void BeginBulkUpdate_No_Updates_Does_Not_Fire_IndexChanged()
    {
        var svc = Build();
        var fired = false;
        svc.IndexChanged += _ => fired = true;

        using (svc.BeginBulkUpdate())
        {
            /* no updates */
        }

        Assert.False(fired);
    }

    [Fact]
    public async Task BeginBulkUpdate_Final_IndexChanged_Reflects_All_Updates()
    {
        var sym = Symbol("UNIT_A");
        var svc = Build(new FakeParser(Doc("", 0, [sym])));
        GameIndex? captured = null;
        svc.IndexChanged += idx => captured = idx;

        using (svc.BeginBulkUpdate())
        {
            await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);
        }

        Assert.NotNull(captured);
        Assert.True(captured!.WorkspaceDefinitions.ContainsKey("UNIT_A"));
    }

    // ── Bulk merge semantics (builder-based bulk construction) ──────────────

    [Fact]
    public async Task BulkUpdate_DefersDocumentVisibility_UntilScopeEnds()
    {
        var svc = Build(new FakeParser(Doc("", 0)));

        using (svc.BeginBulkUpdate())
        {
            await svc.UpdateDocumentAsync("file:///a.xml", "<X/>", 1, TestContext.Current.CancellationToken);
            Assert.False(svc.Current.Documents.ContainsKey("file:///a.xml"));
        }

        Assert.True(svc.Current.Documents.ContainsKey("file:///a.xml"));
    }

    [Fact]
    public async Task BulkUpdate_MergedIndex_MatchesSequentialUpdates()
    {
        DocumentIndex DocFor(string uri, int version)
        {
            return Doc(uri, version,
                [Symbol($"UNIT_{uri[^5]}", uri)],
                [Reference("SHARED_TARGET", uri)],
                [GroupMembership("SHARED_GROUP", uri)]);
        }

        var bulkSvc = Build(new DelegateParser((uri, _, v, _) => ValueTask.FromResult(DocFor(uri, v))));
        var seqSvc = Build(new DelegateParser((uri, _, v, _) => ValueTask.FromResult(DocFor(uri, v))));

        using (bulkSvc.BeginBulkUpdate())
        {
            await bulkSvc.UpdateDocumentAsync("file:///a.xml", "<A/>", 1, TestContext.Current.CancellationToken);
            await bulkSvc.UpdateDocumentAsync("file:///b.xml", "<B/>", 1, TestContext.Current.CancellationToken);
        }

        await seqSvc.UpdateDocumentAsync("file:///a.xml", "<A/>", 1, TestContext.Current.CancellationToken);
        await seqSvc.UpdateDocumentAsync("file:///b.xml", "<B/>", 1, TestContext.Current.CancellationToken);

        Assert.Equal(seqSvc.Current.Documents.Keys.Order(), bulkSvc.Current.Documents.Keys.Order());
        Assert.Equal(2, bulkSvc.Current.WorkspaceReferences["SHARED_TARGET"].Length);
        Assert.Equal(2, bulkSvc.Current.WorkspaceGroupMemberships["SHARED_GROUP"].Length);
        Assert.True(bulkSvc.Current.WorkspaceDefinitions.ContainsKey("UNIT_A"));
        Assert.True(bulkSvc.Current.WorkspaceDefinitions.ContainsKey("UNIT_B"));
    }

    [Fact]
    public async Task BulkUpdate_ReindexOfExistingDocument_StripsOldEntries()
    {
        var svc = Build(new DelegateParser((uri, text, v, _) => ValueTask.FromResult(
            Doc(uri, v, [Symbol(text.Contains("v2") ? "UNIT_NEW" : "UNIT_OLD", uri)]))));

        await svc.UpdateDocumentAsync("file:///f.xml", "<X v1/>", 1, TestContext.Current.CancellationToken);
        Assert.True(svc.Current.WorkspaceDefinitions.ContainsKey("UNIT_OLD"));

        using (svc.BeginBulkUpdate())
        {
            await svc.UpdateDocumentAsync("file:///f.xml", "<X v2/>", 2, TestContext.Current.CancellationToken);
        }

        Assert.False(svc.Current.WorkspaceDefinitions.ContainsKey("UNIT_OLD"));
        Assert.True(svc.Current.WorkspaceDefinitions.ContainsKey("UNIT_NEW"));
    }

    [Fact]
    public async Task BulkUpdate_RemoveThenReaddSameContentInsideScope_KeepsDocument()
    {
        // Mirrors LuaTextDocumentSyncHandler.didClose: RemoveDocument + UpdateDocumentAsync with
        // the on-disk (identical) text inside one bulk scope. The unchanged-content fast path must
        // not swallow the re-add while the removal is still pending.
        var svc = Build(new DelegateParser((uri, _, v, _) => ValueTask.FromResult(
            Doc(uri, v, [Symbol("UNIT_A", uri)]))));

        await svc.UpdateDocumentAsync("file:///f.xml", "<same/>", 3, TestContext.Current.CancellationToken);

        using (svc.BeginBulkUpdate())
        {
            svc.RemoveDocument("file:///f.xml");
            await svc.UpdateDocumentAsync("file:///f.xml", "<same/>", 0, TestContext.Current.CancellationToken);
        }

        Assert.True(svc.Current.Documents.ContainsKey("file:///f.xml"));
        Assert.True(svc.Current.WorkspaceDefinitions.ContainsKey("UNIT_A"));
    }

    [Fact]
    public async Task BulkUpdate_UpdateThenRemoveInsideScope_RemovesDocument()
    {
        var svc = Build(new FakeParser(Doc("", 0, [Symbol("UNIT_A")])));

        using (svc.BeginBulkUpdate())
        {
            await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);
            svc.RemoveDocument("file:///f.xml");
        }

        Assert.False(svc.Current.Documents.ContainsKey("file:///f.xml"));
        Assert.False(svc.Current.WorkspaceDefinitions.ContainsKey("UNIT_A"));
    }

    [Fact]
    public async Task BulkUpdate_StaleVersionInsideScope_IsDropped()
    {
        var svc = Build(new DelegateParser((uri, text, v, _) => ValueTask.FromResult(
            Doc(uri, v, [Symbol(text.Contains("new") ? "UNIT_NEW" : "UNIT_OLD", uri)]))));

        using (svc.BeginBulkUpdate())
        {
            await svc.UpdateDocumentAsync("file:///f.xml", "<new/>", 2, TestContext.Current.CancellationToken);
            await svc.UpdateDocumentAsync("file:///f.xml", "<old/>", 1, TestContext.Current.CancellationToken);
        }

        Assert.Equal(2, svc.Current.Documents["file:///f.xml"].Version);
        Assert.True(svc.Current.WorkspaceDefinitions.ContainsKey("UNIT_NEW"));
        Assert.False(svc.Current.WorkspaceDefinitions.ContainsKey("UNIT_OLD"));
    }

    [Fact]
    public async Task RemoveDocument_DuringBulk_DefersRemovalUntilScopeEnds()
    {
        var svc = Build(new FakeParser(Doc("", 0, [Symbol("UNIT_A")])));
        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);

        using (svc.BeginBulkUpdate())
        {
            svc.RemoveDocument("file:///f.xml");
            Assert.True(svc.Current.Documents.ContainsKey("file:///f.xml"));
        }

        Assert.False(svc.Current.Documents.ContainsKey("file:///f.xml"));
    }

    [Fact]
    public void InjectDocument_DuringBulk_DefersAndMerges()
    {
        var svc = Build();
        var doc = Doc("file:///cached.xml", 0, [Symbol("UNIT_CACHED", "file:///cached.xml")]);

        using (svc.BeginBulkUpdate())
        {
            svc.InjectDocument(doc);
            Assert.False(svc.Current.Documents.ContainsKey("file:///cached.xml"));
        }

        Assert.True(svc.Current.Documents.ContainsKey("file:///cached.xml"));
        Assert.True(svc.Current.WorkspaceDefinitions.ContainsKey("UNIT_CACHED"));
    }

    // ── Content-only re-parse keeps workspace dictionaries reference-identical ──

    [Fact]
    public async Task UpdateDocumentAsync_SameSymbolsRefsGroups_KeepsWorkspaceDictionariesReferenceIdentical()
    {
        // A re-parse whose symbols/references/group memberships are value-identical (e.g. an edit
        // in a comment or non-indexed value) must not rebuild the workspace dictionaries - the
        // diagnostics publisher relies on their reference identity to scope re-publishing.
        var svc = Build(new DelegateParser((uri, _, v, _) => ValueTask.FromResult(
            Doc(uri, v, [Symbol("UNIT_A", uri)], [Reference("TARGET", uri)],
                [GroupMembership("GROUP", uri)]))));

        await svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, TestContext.Current.CancellationToken);
        var before = svc.Current;

        await svc.UpdateDocumentAsync("file:///f.xml", "<X edited/>", 2, TestContext.Current.CancellationToken);
        var after = svc.Current;

        Assert.Equal(2, after.Documents["file:///f.xml"].Version);
        Assert.True(ReferenceEquals(before.WorkspaceDefinitions, after.WorkspaceDefinitions));
        Assert.True(ReferenceEquals(before.WorkspaceReferences, after.WorkspaceReferences));
        Assert.True(ReferenceEquals(before.WorkspaceGroupMemberships, after.WorkspaceGroupMemberships));
    }

    [Fact]
    public async Task UpdateDocumentAsync_ChangedSymbols_RebuildsWorkspaceDefinitions()
    {
        var svc = Build(new DelegateParser((uri, text, v, _) => ValueTask.FromResult(
            Doc(uri, v, [Symbol(text.Contains("v2") ? "UNIT_B" : "UNIT_A", uri)]))));

        await svc.UpdateDocumentAsync("file:///f.xml", "<X v1/>", 1, TestContext.Current.CancellationToken);
        var before = svc.Current;

        await svc.UpdateDocumentAsync("file:///f.xml", "<X v2/>", 2, TestContext.Current.CancellationToken);
        var after = svc.Current;

        Assert.False(ReferenceEquals(before.WorkspaceDefinitions, after.WorkspaceDefinitions));
        Assert.True(after.WorkspaceDefinitions.ContainsKey("UNIT_B"));
        Assert.False(after.WorkspaceDefinitions.ContainsKey("UNIT_A"));
    }

    // ── Cancellation ─────────────────────────────────────────────────────────

    [Fact]
    public async Task UpdateDocumentAsync_Respects_Cancellation()
    {
        var svc = Build(new CancellingParser());
        using var cts = new CancellationTokenSource();
        await cts.CancelAsync();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            svc.UpdateDocumentAsync("file:///f.xml", "<X/>", 1, cts.Token));
    }

    [Fact]
    public async Task UpdateDocumentAsync_SecondEditForSameUri_CancelsInflightFirstParse()
    {
        using var firstParseStarted = new SemaphoreSlim(0, 1);
        var firstParseCancelled = false;

        var svc = Build(new DelegateParser(async (uri, _, version, ct) =>
        {
            if (version == 1)
            {
                // ReSharper disable once AccessToDisposedClosure - the test awaits the parse before the using scope ends
                firstParseStarted.Release();
                try
                {
                    await Task.Delay(Timeout.Infinite, ct);
                }
                catch (OperationCanceledException)
                {
                    firstParseCancelled = true;
                    throw;
                }
            }

            return Doc(uri, version);
        }));

        var firstTask = svc.UpdateDocumentAsync("file:///f.xml", "v1", 1, TestContext.Current.CancellationToken);

        // Wait for the first parse to actually be in-flight
        Assert.True(await firstParseStarted.WaitAsync(TimeSpan.FromSeconds(2), TestContext.Current.CancellationToken));

        // A newer edit for the same URI - should cancel the first parse
        await svc.UpdateDocumentAsync("file:///f.xml", "v2", 2, TestContext.Current.CancellationToken);

        // The first UpdateDocumentAsync must complete without throwing
        await firstTask;

        Assert.True(firstParseCancelled);
        Assert.Equal(2, svc.Current.Documents["file:///f.xml"].Version);
    }

    [Fact]
    public async Task UpdateDocumentAsync_NewEditForDifferentUri_DoesNotCancelInflightParse()
    {
        using var aStarted = new SemaphoreSlim(0, 1);
        using var aRelease = new SemaphoreSlim(0, 1);
        var aCancelled = false;

        var svc = Build(new DelegateParser(async (uri, _, version, ct) =>
        {
            if (uri.Contains("a.xml"))
            {
                // ReSharper disable once AccessToDisposedClosure - the test awaits the parse before the using scope ends
                aStarted.Release();
                try
                {
                    // ReSharper disable once AccessToDisposedClosure - the test awaits the parse before the using scope ends
                    await aRelease.WaitAsync(ct);
                }
                catch (OperationCanceledException)
                {
                    aCancelled = true;
                    throw;
                }
            }

            return Doc(uri, version);
        }));

        var aTask = svc.UpdateDocumentAsync("file:///a.xml", "v1", 1, TestContext.Current.CancellationToken);
        Assert.True(await aStarted.WaitAsync(TimeSpan.FromSeconds(2), TestContext.Current.CancellationToken));

        // Edit a different URI - must not cancel a.xml's in-flight parse
        await svc.UpdateDocumentAsync("file:///b.xml", "v1", 1, TestContext.Current.CancellationToken);

        aRelease.Release();
        await aTask;

        Assert.False(aCancelled);
    }

    // Emits one symbol of the given id whose origin is the document's own URI, so different files
    // produce distinct same-id definitions that can be ranked.
    private sealed class PerUriParser : IGameDocumentParser
    {
        private readonly string _symbolId;

        public PerUriParser(string symbolId)
        {
            _symbolId = symbolId;
        }

        public bool CanParse(string ext)
        {
            return ext == ".xml";
        }

        public ValueTask<DocumentIndex> ParseAsync(string uri, string text, int version, CancellationToken ct)
        {
            var symbol = new GameSymbol(_symbolId, GameSymbolKind.XmlObject, "Unit",
                new FileOrigin(uri, 1, null), null);
            return ValueTask.FromResult(new DocumentIndex(uri, version,
                ImmutableArray.Create(symbol), ImmutableArray<GameReference>.Empty));
        }
    }

    private sealed class StubLayerMap : IProjectLayerMap
    {
        private readonly Func<int, string?>? _name;
        private readonly Func<string, int> _rank;

        public StubLayerMap(Func<string, int> rank, Func<int, string?>? name = null)
        {
            _rank = rank;
            _name = name;
        }

        public IReadOnlyList<ProjectLayer> Layers => [];

        public void SetLayers(IReadOnlyList<ProjectLayer> layers)
        {
        }

        public int GetRank(string fileUri)
        {
            return _rank(fileUri);
        }

        public string? GetLayerName(int rank)
        {
            return _name?.Invoke(rank);
        }
    }

    // Like FakeParser but records how many times it actually parses, to assert the unchanged-content
    // fast path skips re-parsing.
    private sealed class CountingParser : IGameDocumentParser
    {
        private readonly DocumentIndex _result;

        public CountingParser(DocumentIndex result)
        {
            _result = result;
        }

        public int ParseCount { get; private set; }

        /// <summary>What this parser reads besides the text; a test changes it as a reload changes a file's types.</summary>
        public long Inputs { get; set; }

        public bool CanParse(string ext)
        {
            return ext == ".xml";
        }

        public long ParseInputs(string documentUri)
        {
            return Inputs;
        }

        public ValueTask<DocumentIndex> ParseAsync(string uri, string text, int version, CancellationToken ct)
        {
            ParseCount++;
            return ValueTask.FromResult(_result with { DocumentUri = uri, Version = version });
        }
    }

    // Derives the symbol id from the document text, so tests can assert which CONTENT won a
    // version race (FakeParser always returns the same symbols regardless of text).
    private sealed class TextSymbolParser : IGameDocumentParser
    {
        public bool CanParse(string ext)
        {
            return ext == ".xml";
        }

        public ValueTask<DocumentIndex> ParseAsync(string uri, string text, int version,
            CancellationToken ct)
        {
            var symbol = new GameSymbol(text, GameSymbolKind.XmlObject, "Unit",
                new FileOrigin(uri, 1, null), null);
            return ValueTask.FromResult(new DocumentIndex(uri, version,
                ImmutableArray.Create(symbol), ImmutableArray<GameReference>.Empty));
        }
    }

    /// <summary>
    ///     <see cref="TextSymbolParser" />, except that the parse of one text ends when the test says so. It
    ///     does not look at its token, as a parse that has passed its last look at it.
    /// </summary>
    private sealed class HeldParser(string heldText, bool canBeCancelled = false) : IGameDocumentParser
    {
        private readonly TaskCompletionSource _release = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly TextSymbolParser _texts = new();

        public bool CanParse(string ext)
        {
            return _texts.CanParse(ext);
        }

        public async ValueTask<DocumentIndex> ParseAsync(string uri, string text, int version, CancellationToken ct)
        {
            if (text == heldText) await _release.Task.WaitAsync(canBeCancelled ? ct : CancellationToken.None);
            return await _texts.ParseAsync(uri, text, version, CancellationToken.None);
        }

        public void Release()
        {
            _release.SetResult();
        }
    }

    /// <summary>Reads each word of a script as a variable it assigns.</summary>
    private sealed class VariableParser : IGameDocumentParser
    {
        public bool CanParse(string ext)
        {
            return ext == ".lua";
        }

        public ValueTask<DocumentIndex> ParseAsync(string uri, string text, int version,
            CancellationToken ct)
        {
            var symbols = text.Split(' ', StringSplitOptions.RemoveEmptyEntries)
                .Select(name =>
                    new GameSymbol(name, GameSymbolKind.LuaVariable, null, new FileOrigin(uri, 0, null), null));
            return ValueTask.FromResult(new DocumentIndex(uri, version, [.. symbols], []));
        }
    }

    private sealed class FakeParser : IGameDocumentParser
    {
        private readonly DocumentIndex _result;

        public FakeParser(DocumentIndex result)
        {
            _result = result;
        }

        public bool CanParse(string ext)
        {
            return ext == ".xml";
        }

        public ValueTask<DocumentIndex> ParseAsync(string uri, string text, int version,
            CancellationToken ct)
        {
            return ValueTask.FromResult(_result with { DocumentUri = uri, Version = version });
        }
    }

    private sealed class MultiParser : IGameDocumentParser
    {
        private readonly FakeParser _a;
        private readonly FakeParser _b;

        public MultiParser(FakeParser a, FakeParser b)
        {
            _a = a;
            _b = b;
        }

        public bool CanParse(string ext)
        {
            return true;
        }

        public ValueTask<DocumentIndex> ParseAsync(string uri, string text, int version, CancellationToken ct)
        {
            return uri.Contains("/a.")
                ? _a.ParseAsync(uri, text, version, ct)
                : _b.ParseAsync(uri, text, version, ct);
        }
    }

    private sealed class CancellingParser : IGameDocumentParser
    {
        public bool CanParse(string ext)
        {
            return true;
        }

        public ValueTask<DocumentIndex> ParseAsync(string uri, string text, int version,
            CancellationToken ct)
        {
            ct.ThrowIfCancellationRequested();
            return ValueTask.FromResult(Doc(uri, version));
        }
    }

    private sealed class DelegateParser : IGameDocumentParser
    {
        private readonly Func<string, string, int, CancellationToken, ValueTask<DocumentIndex>> _fn;

        public DelegateParser(Func<string, string, int, CancellationToken, ValueTask<DocumentIndex>> fn)
        {
            _fn = fn;
        }

        public bool CanParse(string ext)
        {
            return true;
        }

        public ValueTask<DocumentIndex> ParseAsync(string uri, string text, int version,
            CancellationToken ct)
        {
            return _fn(uri, text, version, ct);
        }
    }

    private sealed class StubLocalisationIndex : ILocalisationIndex
    {
        public bool ContainsKey(string key)
        {
            return false;
        }

        public IEnumerable<string> Keys => [];

        public string? GetValue(string key)
        {
            return null;
        }
    }
}

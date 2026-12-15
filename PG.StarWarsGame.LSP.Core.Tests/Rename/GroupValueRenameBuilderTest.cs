// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.Logging.Abstractions;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Rename;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Core.Tests.Rename;

public sealed class GroupValueRenameBuilderTest
{
    private const string DocA = "file:///mods/m/data/xml/campaigns_a.xml";
    private const string DocB = "file:///mods/m/data/xml/campaigns_b.xml";

    /// <summary>No document can be read, so the index's positions stand unchecked.</summary>
    private static readonly IDocumentTextSource Unreadable = new DocumentTextSource(new FakeGameWorkspaceHost(),
        new FileHelper(new MockFileSystem()), NullLogger<DocumentTextSource>.Instance);

    /// <summary>A member whose line no longer holds the value: nothing is renamed, in no document.</summary>
    [Fact]
    public void Build_AMemberThatMoved_RefusesTheWholeRename()
    {
        var host = new FakeGameWorkspaceHost();
        host.AddOrUpdate(DocA, "<Campaign_Set>Story_Test_Set</Campaign_Set>", 1);
        host.AddOrUpdate(DocB, "<Campaign>\n<Campaign_Set>Story_Test_Set</Campaign_Set>\n</Campaign>", 1);
        var source = new DocumentTextSource(host, new FileHelper(new MockFileSystem()),
            NullLogger<DocumentTextSource>.Instance);
        var column = "<Campaign_Set>".Length;

        var refused = Assert.Throws<RenameRefusedException>(() => GroupValueRenameBuilder.Build("Story_Test_Set", "New",
            IndexWith((DocA, "Story_Test_Set", 0, column, 14), (DocB, "Story_Test_Set", 0, column, 14)), source,
            TestCatalogues.English, NullLogger.Instance));

        Assert.Equal("'Story_Test_Set' was not renamed: Line 1 of campaigns_b.xml does not hold this name.",
            refused.Message);
    }

    // (uri, groupKey, tagLine, tagColumn, tagLength) tuples become one DocumentGroupMembership each,
    // grouped by uri into per-document DocumentIndex entries. The parent Campaign origin is irrelevant
    // to the value rename (which rewrites the tag span), so it is left at column 0.
    private static GameIndex IndexWith(params (string Uri, string Key, int Line, int Col, int Len)[] members)
    {
        var docs = ImmutableDictionary<string, DocumentIndex>.Empty;
        foreach (var group in members.GroupBy(m => m.Uri))
        {
            var dgms = group
                .Select(m => new DocumentGroupMembership(
                    new GroupMembership(m.Key, "Campaign", new FileOrigin(m.Uri, m.Line, 0)),
                    m.Line, m.Col, m.Len))
                .ToImmutableArray();
            docs = docs.Add(group.Key, new DocumentIndex(group.Key, 1,
                ImmutableArray<GameSymbol>.Empty, ImmutableArray<GameReference>.Empty,
                GroupMemberships: dgms));
        }

        return GameIndex.Empty with { Documents = docs };
    }

    private static IReadOnlyList<(string Uri, TextEdit Edit)> Edits(WorkspaceEdit edit)
    {
        return edit.DocumentChanges!
            .Where(c => c.IsTextDocumentEdit)
            .SelectMany(c => c.TextDocumentEdit!.Edits
                .Select(e => (c.TextDocumentEdit!.TextDocument.Uri.ToString(), e)))
            .ToList();
    }

    [Fact]
    public void Build_RewritesGroupValue_AcrossAllMemberDocuments()
    {
        var index = IndexWith(
            (DocA, "Story_Test_Set", 5, 20, "Story_Test_Set".Length),
            (DocB, "Story_Test_Set", 9, 12, "Story_Test_Set".Length));

        var result = GroupValueRenameBuilder.Build("Story_Test_Set", "Story_Test_Set2",
            index, Unreadable, TestCatalogues.English, NullLogger.Instance);

        Assert.NotNull(result);
        var edits = Edits(result);
        Assert.Equal(2, edits.Count);
        Assert.All(edits, e => Assert.Equal("Story_Test_Set2", e.Edit.NewText));
        Assert.Contains(edits, e => e.Uri == DocA && e.Edit.Range.Start.Line == 5 &&
                                    e.Edit.Range.Start.Character == 20 &&
                                    e.Edit.Range.End.Character == 20 + "Story_Test_Set".Length);
        Assert.Contains(edits, e => e.Uri == DocB && e.Edit.Range.Start.Line == 9 &&
                                    e.Edit.Range.Start.Character == 12);
    }

    [Fact]
    public void Build_MultipleMembersInSameDocument_AllRewritten()
    {
        var index = IndexWith(
            (DocA, "MP_Set", 3, 15, "MP_Set".Length),
            (DocA, "MP_Set", 40, 15, "MP_Set".Length));

        var result = GroupValueRenameBuilder.Build("MP_Set", "MP_Set_New", index, Unreadable, TestCatalogues.English,
            NullLogger.Instance);

        var edits = Edits(result!);
        Assert.Equal(2, edits.Count);
        Assert.All(edits, e => Assert.Equal(DocA, e.Uri));
    }

    [Fact]
    public void Build_OnlyRewritesTheMatchingKey_NotOtherGroups()
    {
        var index = IndexWith(
            (DocA, "SetA", 1, 15, "SetA".Length),
            (DocA, "SetB", 2, 15, "SetB".Length));

        var result = GroupValueRenameBuilder.Build("SetA", "SetA2", index, Unreadable, TestCatalogues.English,
            NullLogger.Instance);

        var (_, edit) = Assert.Single(Edits(result!));
        Assert.Equal("SetA2", edit.NewText);
        Assert.Equal(1, edit.Range.Start.Line);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("Foo<Bar")]
    [InlineData("Foo&Bar")]
    [InlineData("Foo>Bar")]
    public void Build_InvalidNewValue_ReturnsNull(string newValue)
    {
        var index = IndexWith((DocA, "SetA", 1, 15, "SetA".Length));
        Assert.Null(GroupValueRenameBuilder.Build("SetA", newValue, index, Unreadable, TestCatalogues.English,
            NullLogger.Instance));
    }

    [Fact]
    public void Build_UnknownKey_ReturnsNull()
    {
        var index = IndexWith((DocA, "SetA", 1, 15, "SetA".Length));
        Assert.Null(GroupValueRenameBuilder.Build("Nope", "X", index, Unreadable, TestCatalogues.English,
            NullLogger.Instance));
    }

    [Fact]
    public void Build_RenameToSameValue_ReturnsNull()
    {
        var index = IndexWith((DocA, "SetA", 1, 15, "SetA".Length));
        Assert.Null(GroupValueRenameBuilder.Build("SetA", "SetA", index, Unreadable, TestCatalogues.English,
            NullLogger.Instance));
    }

    /// <summary>Puts <paramref name="uri" /> in the layer of that rank; the others stay at 0.</summary>
    private static GameIndex InLayer(GameIndex index, string uri, int rank)
    {
        return index with { Documents = index.Documents.SetItem(uri, index.Documents[uri] with { LayerRank = rank }) };
    }

    [Fact]
    public void Build_LeavesTheMembersOfADependencyAlone()
    {
        // A project that extends another, the set with a member in each. The dependency's file is
        // not this project's to write, which is the rule every other rename keeps.
        var index = InLayer(IndexWith(
            (DocA, "Story_Test_Set", 5, 20, "Story_Test_Set".Length),
            (DocB, "Story_Test_Set", 9, 12, "Story_Test_Set".Length)), DocA, 1);

        var result = GroupValueRenameBuilder.Build("Story_Test_Set", "Renamed", index, Unreadable,
            TestCatalogues.English, NullLogger.Instance);

        var (uri, edit) = Assert.Single(Edits(result!));
        Assert.Equal(DocA, uri);
        Assert.Equal("Renamed", edit.NewText);
    }

    [Fact]
    public void Build_ASetWithNoMemberInTheProject_HasNothingToRename()
    {
        // DocB alone holds the set and belongs to the dependency; DocA is the project's and holds another.
        var index = InLayer(IndexWith(
            (DocA, "Own_Set", 5, 20, "Own_Set".Length),
            (DocB, "Story_Test_Set", 9, 12, "Story_Test_Set".Length)), DocA, 1);

        Assert.Null(GroupValueRenameBuilder.Build("Story_Test_Set", "Renamed", index, Unreadable,
            TestCatalogues.English, NullLogger.Instance));
    }
}
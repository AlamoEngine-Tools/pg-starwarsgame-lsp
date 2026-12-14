// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.ModBrowser;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser;

/// <summary>
///     The Mod Browser's outlines come from sources (#383): the list of outlines is the sources' own,
///     in the sidebar's order, and a request goes to the source that owns its outline or its page. Which
///     pages an entry has is decided for the path it was reached on (#497).
/// </summary>
public sealed class ModBrowserOutlinesTest
{
    /// <summary>
    ///     A source of one outline, whose pages all start with one prefix. Its entries are of the kind
    ///     its outline names, and each lists one reference after whatever else it is given to list.
    /// </summary>
    private sealed class Source(
        string outline,
        string prefix,
        DossierPage[]? pages = null,
        SymbolRelation[]? lists = null) : ISymbolOutlineSource
    {
        public IReadOnlyList<string> Outlines => [outline];

        public IReadOnlyList<DossierPage> DossierPages => pages ?? [];

        public IReadOnlyList<SymbolPageSummary> Pages(string asked)
        {
            return asked == outline ? [new SymbolPageSummary(prefix + "a", 2)] : [];
        }

        public bool Owns(string page)
        {
            return page.StartsWith(prefix, StringComparison.Ordinal);
        }

        public GetSymbolPageResult Page(GetSymbolPageParams request)
        {
            return new GetSymbolPageResult([Row(request.Page, "entry")], 1);
        }

        public GetSymbolNodeResult Node(string page, string id)
        {
            return new GetSymbolNodeResult(Row(page, id), [.. lists ?? [], new SymbolRelation("refs", 1, null)]);
        }

        public IReadOnlyList<DossierBinding> Binds(string page, string id)
        {
            return [new DossierBinding(outline, id)];
        }

        private SymbolRow Row(string page, string id)
        {
            return new SymbolRow(id, outline, null, [], "game", null, [], page);
        }
    }

    private static ModBrowserOutlines TwoSources()
    {
        return new ModBrowserOutlines([new Source("first", "one:"), new Source("second", "two:")],
            DossierFilter.None);
    }

    /// <summary>
    ///     A page an entry of the second source has while an entry of the first is on its path. It
    ///     lists that entry, so a row says which path the page was asked for. No source lists it for
    ///     its entries: it is added to them.
    /// </summary>
    private sealed class OwnedPage : DossierPage
    {
        public override string Kind => "second";
        public override string Key => "owned";
        public override string Lists => "owned";
        public override IReadOnlyList<string> About => ["first"];

        public override IReadOnlyList<SymbolRow> Rows(IReadOnlyDictionary<string, string> bound)
        {
            return [new SymbolRow(bound["first"], "owned", null, [], "game", null, [])];
        }
    }

    /// <summary>
    ///     A page of the second source's entries whose rows are of the first's kind. The second source
    ///     lists it for its entries itself, with a count that is not the number of its rows.
    /// </summary>
    private sealed class BackPage : DossierPage
    {
        public override string Kind => "second";
        public override string Key => "back";
        public override string Lists => "first";

        public override IReadOnlyList<SymbolRow> Rows(IReadOnlyDictionary<string, string> bound)
        {
            return [new SymbolRow("Back_Row", "back", null, [], "game", null, [])];
        }
    }

    private static ModBrowserOutlines WithPages(DossierFilter? filter = null)
    {
        return new ModBrowserOutlines(
        [
            new Source("first", "one:"),
            new Source("second", "two:", [new OwnedPage(), new BackPage()],
                [new SymbolRelation("back", 5, null) { Role = SymbolRoles.Page }])
        ], filter ?? DossierFilter.None);
    }

    private static readonly SymbolStep[] s_beneathTheFirst = [new("one:a", "A")];

    [Fact]
    public void Keys_StandInTheSidebarsOrder_WhateverSourceServesThem()
    {
        var outlines = new ModBrowserOutlines(
        [
            new Source(SymbolOutlines.Schema, "a:"), new Source(SymbolOutlines.Localisation, "b:"),
            new Source(SymbolOutlines.Assets, "c:"), new Source(SymbolOutlines.GameData, "d:"),
            new Source(SymbolOutlines.Scripts, "e:"), new Source(SymbolOutlines.Story, "f:")
        ], DossierFilter.None);

        Assert.Equal(
        [
            SymbolOutlines.GameData, SymbolOutlines.Story, SymbolOutlines.Scripts, SymbolOutlines.Assets,
            SymbolOutlines.Localisation, SymbolOutlines.Schema
        ], outlines.Keys);
    }

    [Fact]
    public void Keys_TheOrderDoesNotName_StandLast_InSourceOrder()
    {
        var outlines = new ModBrowserOutlines(
        [
            new Source("first", "one:"), new Source("second", "two:"), new Source(SymbolOutlines.Schema, "three:")
        ], DossierFilter.None);

        Assert.Equal([SymbolOutlines.Schema, "first", "second"], outlines.Keys);
    }

    [Fact]
    public void Pages_ComeFromTheSourceThatServesTheOutline_AndNoneForAnOutlineNoSourceServes()
    {
        var outlines = TwoSources();

        Assert.Equal([new SymbolPageSummary("two:a", 2)], outlines.Pages("second"));
        Assert.Empty(outlines.Pages("third"));
    }

    [Fact]
    public void Page_GoesToTheSourceThatOwnsIt_AndIsEmptyForAPageNoSourceOwns()
    {
        var outlines = TwoSources();

        var owned = outlines.Page(new GetSymbolPageParams("two:a"));
        var unowned = outlines.Page(new GetSymbolPageParams("three:a"));

        // The row names the source that answered.
        Assert.Equal("second", Assert.Single(owned.Rows).Name);
        Assert.Equal(0, unowned.Total);
        Assert.Empty(unowned.Rows);
    }

    /// <summary>A relation is its entry's: the page of the entry decides the source, as it names the entry.</summary>
    [Fact]
    public void ARelationsPage_GoesToTheSourceThatOwnsItsParent()
    {
        var page = TwoSources().Page(new GetSymbolPageParams("one:a")
            { Parent = new SymbolParent("two:a", "Some_Entry", "relation") });

        Assert.Equal("second", Assert.Single(page.Rows).Name);
    }

    [Fact]
    public void Node_GoesToTheSourceThatOwnsItsPage_AndHasNoEntryForAPageNoSourceOwns()
    {
        var outlines = TwoSources();

        var owned = outlines.Node("one:a", "Some_Entry");
        var unowned = outlines.Node("three:a", "Some_Entry");

        Assert.Equal("first", owned.Entry?.Name);
        Assert.Equal("Some_Entry", owned.Entry?.Id);
        Assert.Null(unowned.Entry);
    }

    /// <summary>What is no page is a reference, and stays whatever the path (#497).</summary>
    [Fact]
    public void AReference_IsListed_OnEveryPath()
    {
        var outlines = WithPages();

        var atTheRoot = outlines.Node("two:a", "B").Relations.Single(r => r.Relation == "refs");
        var beneath = outlines.Node("two:a", "B", s_beneathTheFirst).Relations.Single(r => r.Relation == "refs");

        Assert.Equal(SymbolRoles.Reference, atTheRoot.Role);
        Assert.Equal(atTheRoot, beneath);
    }

    [Fact]
    public void ANode_ListsThePagesItsPathAnswers_BeforeItsReferences()
    {
        var node = WithPages().Node("two:a", "B", s_beneathTheFirst);

        Assert.Equal(["owned", "back", "refs"], node.Relations.Select(r => r.Relation));
        Assert.Equal([SymbolRoles.Page, SymbolRoles.Page, SymbolRoles.Reference], node.Relations.Select(r => r.Role));
        Assert.Equal(1, node.Relations[0].Count);
    }

    /// <summary>A page the entry's own source lists is that source's to count; the rules only decide whether it shows.</summary>
    [Fact]
    public void APageItsSourceLists_KeepsItsCount_WhileThePathShowsIt()
    {
        var node = WithPages().Node("two:a", "B");

        Assert.Equal(["back", "refs"], node.Relations.Select(r => r.Relation));
        Assert.Equal(5, node.Relations[0].Count);
    }

    /// <summary>The tree is recursive: a page whose rows are of a kind the path holds already is there, with its rows.</summary>
    [Fact]
    public void APageWhoseRowsAreOfAKindOnThePath_IsThere()
    {
        var outlines = WithPages();
        var back = new SymbolParent("two:a", "B", "back");

        var node = outlines.Node("two:a", "B", s_beneathTheFirst);
        var beneath = outlines.Page(new GetSymbolPageParams("two:a") { Parent = back, Path = s_beneathTheFirst });

        Assert.Equal(["back", "owned", "refs"], node.Relations.Select(r => r.Relation).Order(StringComparer.Ordinal));
        Assert.Equal("Back_Row", Assert.Single(beneath.Rows).Id);
    }

    /// <summary>Only the dossier's filter leaves a page out: it is not there, and lists nothing.</summary>
    [Fact]
    public void APageTheFilterExcludes_IsLeftOut_AndListsNothing()
    {
        var outlines = WithPages(new DossierFilter(
        [
            new DossierExclusion("first", "second", "back", "The first's dossier lists the second's back rows itself")
        ]));
        var back = new SymbolParent("two:a", "B", "back");

        var node = outlines.Node("two:a", "B", s_beneathTheFirst);
        var atTheRoot = outlines.Page(new GetSymbolPageParams("two:a") { Parent = back });
        var beneath = outlines.Page(new GetSymbolPageParams("two:a") { Parent = back, Path = s_beneathTheFirst });

        Assert.DoesNotContain(node.Relations, r => r.Relation == "back");
        Assert.Equal("Back_Row", Assert.Single(atTheRoot.Rows).Id);
        Assert.Empty(beneath.Rows);
        Assert.Equal(0, beneath.Total);
    }

    [Fact]
    public void APagesRows_AreAnsweredForThePath()
    {
        var page = WithPages().Page(new GetSymbolPageParams("two:a")
        {
            Parent = new SymbolParent("two:a", "B", "owned"), Path = s_beneathTheFirst
        });

        Assert.Equal("A", Assert.Single(page.Rows).Id);
        Assert.Equal(1, page.Total);
    }

    /// <summary>Asked for on a path that does not answer it, a page lists nothing: it is not there.</summary>
    [Fact]
    public void APageThePathDoesNotAnswer_ListsNothing()
    {
        var page = WithPages().Page(new GetSymbolPageParams("two:a")
            { Parent = new SymbolParent("two:a", "B", "owned") });

        Assert.Empty(page.Rows);
    }

    /// <summary>A reference is its entry's source's to answer, and is asked without regard to the path.</summary>
    [Fact]
    public void AReferencesRows_AreItsEntrysSources_WhateverThePath()
    {
        var page = WithPages().Page(new GetSymbolPageParams("two:a")
        {
            Parent = new SymbolParent("two:a", "B", "refs"), Path = s_beneathTheFirst
        });

        Assert.Equal("second", Assert.Single(page.Rows).Name);
    }

    [Fact]
    public async Task TheNodeRequest_CarriesItsPathToThePages()
    {
        var node = await new GetSymbolNodeHandler(WithPages()).Handle(
            new GetSymbolNodeParams("two:a", "B") { Path = s_beneathTheFirst }, CancellationToken.None);

        Assert.Contains(node.Relations, r => r.Relation == "owned");
    }
}
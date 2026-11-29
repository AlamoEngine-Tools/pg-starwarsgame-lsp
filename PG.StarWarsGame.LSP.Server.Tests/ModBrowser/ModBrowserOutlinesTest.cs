// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.ModBrowser;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser;

/// <summary>
///     The Mod Browser's outlines come from sources (#383): the list of outlines is the sources' own,
///     in their order, and a request goes to the source that owns its outline or its page.
/// </summary>
public sealed class ModBrowserOutlinesTest
{
    /// <summary>A source of one outline, whose pages all start with one prefix.</summary>
    private sealed class Source(string outline, string prefix) : ISymbolOutlineSource
    {
        public IReadOnlyList<string> Outlines => [outline];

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
            return new GetSymbolNodeResult(Row(page, id), []);
        }

        private SymbolRow Row(string page, string id)
        {
            return new SymbolRow(id, outline, null, [], "game", null, [], page);
        }
    }

    private static ModBrowserOutlines TwoSources()
    {
        return new ModBrowserOutlines([new Source("first", "one:"), new Source("second", "two:")]);
    }

    [Fact]
    public void Keys_AreEverySourcesOutlines_InSourceOrder()
    {
        Assert.Equal(["first", "second"], TwoSources().Keys);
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
}
// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.ModBrowser;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser;

/// <summary>How a Mod Browser list is cut into a page (#378): by what is asked for, and not at all when nothing is.</summary>
public sealed class SymbolPageFilterTest
{
    private const int Total = 6000;

    private static readonly IReadOnlyList<SymbolRow> s_rows =
    [
        .. Enumerable.Range(0, Total)
            .Select(i => new SymbolRow($"Row_{i:D4}", $"Row_{i:D4}", null, [], "game", null, []))
    ];

    private static GetSymbolPageResult Page(int? limit, int offset = 0)
    {
        return SymbolPageFilter.Apply(s_rows, new GetSymbolPageParams("models") { Limit = limit, Offset = offset }, []);
    }

    [Fact]
    public void NoLimit_SendsTheWholeList()
    {
        var page = Page(null);

        Assert.Equal(Total, page.Rows.Count);
        Assert.Equal(Total, page.Total);
    }

    [Fact]
    public void NoLimit_SendsWhatIsLeftFromAnOffset()
    {
        Assert.Equal(Total - 200, Page(null, 200).Rows.Count);
    }

    [Theory]
    [InlineData(200)]
    [InlineData(5000)]
    public void ALimit_IsTheMostRowsSent(int limit)
    {
        var page = Page(limit);

        Assert.Equal(limit, page.Rows.Count);
        Assert.Equal(Total, page.Total);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-5)]
    public void ALimitBelowOne_SendsOneRow(int limit)
    {
        Assert.Single(Page(limit).Rows);
    }
}
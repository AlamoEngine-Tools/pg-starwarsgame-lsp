// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.ModBrowser.Pages;
using PG.StarWarsGame.LSP.Server.Persistence;

namespace PG.StarWarsGame.LSP.Server.Tests.ModBrowser.Pages;

/// <summary>
///     The layout manager (#347): a page's default and a person's saved layout merged for the page,
///     the saved layout never rewritten, and a layout checked before it is kept.
/// </summary>
public sealed class TileLayoutsTest
{
    // A page whose catalogue is three tiles, the third left out of its default.
    private static readonly PreviewPage s_page = new("unit", "gameObject", new TileLayout
    {
        Columns = 3,
        Tiles =
        [
            Tile("identity", 0, 0, 1, 2), Tile("problems", 1, 0, 1, 2),
            Tile("models", 0, 0, 1, 2) with { Shown = false }
        ]
    });

    private static LayoutTile Tile(string id, int x, int y, int width, int height)
    {
        return new LayoutTile { Id = id, X = x, Y = y, Width = width, Height = height };
    }

    private static TileLayout Saved(params LayoutTile[] tiles)
    {
        return new TileLayout { Columns = 3, Tiles = [.. tiles] };
    }

    [Fact]
    public void WithNoSavedLayout_ThePageGetsItsDefault()
    {
        var merged = TileLayouts.Merge(s_page, null);

        Assert.Same(s_page.DefaultLayout, merged.Layout);
        Assert.Empty(merged.NewTiles);
        Assert.Empty(merged.RemovedTiles);
    }

    // The saved layout is the person's: a tile the default gained since is reported, never placed.
    [Fact]
    public void ATileTheCatalogueGained_IsReportedNew_AndTheSavedLayoutIsKeptAsItIs()
    {
        var saved = Saved(Tile("problems", 0, 0, 2, 2), Tile("identity", 2, 0, 1, 2));

        var merged = TileLayouts.Merge(s_page, saved);

        Assert.Same(saved, merged.Layout);
        Assert.Equal(["models"], merged.NewTiles);
    }

    // A tile hidden in the saved layout is one the person has seen: it is not new.
    [Fact]
    public void ATileTheSavedLayoutHides_IsNotNew()
    {
        var merged = TileLayouts.Merge(s_page, Saved(Tile("identity", 0, 0, 1, 2), Tile("problems", 1, 0, 1, 2),
            Tile("models", 0, 0, 1, 2) with { Shown = false }));

        Assert.Empty(merged.NewTiles);
    }

    // A tile whose kind went keeps its cells; the page shows a placeholder there.
    [Fact]
    public void ASavedTileTheCatalogueLost_IsReportedRemoved()
    {
        var merged = TileLayouts.Merge(s_page, Saved(Tile("identity", 0, 0, 1, 2), Tile("problems", 1, 0, 1, 2),
            Tile("models", 2, 0, 1, 2), Tile("crew", 0, 2, 3, 1), Tile("spacer:1", 2, 3, 1, 1)));

        Assert.Equal(["crew"], merged.RemovedTiles);
        Assert.Empty(merged.NewTiles);
    }

    // ── what a kept layout must be ──────────────────────────────────────────

    private static readonly Dictionary<string, TileLayout> s_broken = new()
    {
        ["no columns"] = new TileLayout { Columns = 0, Tiles = [Tile("identity", 0, 0, 1, 1)] },
        ["wider than the grid"] = Saved(Tile("identity", 2, 0, 2, 1)),
        ["before the grid"] = Saved(Tile("identity", -1, 0, 1, 1)),
        ["no size"] = Saved(Tile("identity", 0, 0, 0, 1)),
        ["overlapping"] = Saved(Tile("identity", 0, 0, 2, 2), Tile("problems", 1, 1, 1, 1)),
        ["twice"] = Saved(Tile("identity", 0, 0, 1, 1), Tile("identity", 1, 0, 1, 1)),
        ["not of the page"] = Saved(Tile("crew", 0, 0, 1, 1)),
        ["a hidden spacer"] = Saved(Tile("spacer:1", 0, 0, 1, 1) with { Shown = false }),
        ["no id"] = Saved(Tile("", 0, 0, 1, 1))
    };

    public static TheoryData<string> Broken()
    {
        return [.. s_broken.Keys];
    }

    [Theory]
    [MemberData(nameof(Broken))]
    public void ABrokenLayout_IsRefused(string why)
    {
        Assert.Throws<ArgumentException>(() => TileLayouts.Validate(s_page, null, s_broken[why]));
    }

    [Fact]
    public void ALayoutOfThePagesTilesAndSpacers_IsKept()
    {
        TileLayouts.Validate(s_page, null, Saved(Tile("problems", 0, 0, 2, 2), Tile("spacer:1", 2, 0, 1, 1),
            Tile("spacer:2", 2, 1, 1, 1), Tile("identity", 0, 2, 3, 1),
            // Hidden tiles take no cells.
            Tile("models", 0, 0, 1, 2) with { Shown = false }));
    }

    // A removed tile the person has not taken out yet may stay where it is.
    [Fact]
    public void ARemovedTileTheSavedLayoutHolds_MayStay()
    {
        var saved = Saved(Tile("identity", 0, 0, 1, 2), Tile("crew", 1, 0, 1, 2));

        TileLayouts.Validate(s_page, saved, saved with { Columns = 2 });
    }
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Diagnostics.CodeAnalysis;
using PG.StarWarsGame.LSP.Server.Persistence;

namespace PG.StarWarsGame.LSP.Server.ModBrowser.Pages;

/// <summary>A page's layout as it is drawn: the saved one or the default, and how it stands to the page.</summary>
/// <param name="Layout">The layout the page is drawn with, exactly as it was saved.</param>
/// <param name="NewTiles">The catalogue's tiles the saved layout does not hold: offered as New, never placed.</param>
/// <param name="RemovedTiles">The saved layout's tiles the catalogue no longer has: their cells show a placeholder.</param>
public sealed record MergedTileLayout(
    TileLayout Layout,
    IReadOnlyList<string> NewTiles,
    IReadOnlyList<string> RemovedTiles);

/// <summary>
///     The layout manager (#347): merges a page's default with a person's saved layout, and checks a
///     layout before it is kept.
/// </summary>
/// <remarks>
///     The merge never writes the saved layout - only the person's own actions do (C-2). A tile the
///     page's catalogue gained since is reported rather than placed, and a tile whose kind went keeps
///     its cells. A tile the saved layout holds hidden is one the person has seen, so dismissing a new
///     tile is saving it hidden, and placing it is saving it shown.
/// </remarks>
public static class TileLayouts
{
    /// <summary>The most columns a page may have.</summary>
    public const int MaxColumns = 12;

    /// <summary>The layout <paramref name="page" /> is drawn with, given the layout the person saved for it.</summary>
    public static MergedTileLayout Merge(PreviewPage page, TileLayout? saved)
    {
        if (saved is null) return new MergedTileLayout(page.DefaultLayout, [], []);

        var catalogue = Catalogue(page);
        var held = saved.Tiles.Where(t => !t.IsSpacer()).Select(t => t.Id).ToHashSet(StringComparer.Ordinal);
        // In the catalogue's order, which is the order Add tile lists them in.
        return new MergedTileLayout(saved,
            [.. page.DefaultLayout.Tiles.Where(t => !t.IsSpacer() && !held.Contains(t.Id)).Select(t => t.Id)],
            [.. saved.Tiles.Where(t => !t.IsSpacer() && !catalogue.Contains(t.Id)).Select(t => t.Id)]);
    }

    /// <summary>A page as it is sent: the shown tiles of its layout, each filled and in its place.</summary>
    /// <param name="page">The page definition.</param>
    /// <param name="saved">The layout the person saved for it; null for none.</param>
    /// <param name="fill">Fills a tile of the page by its id.</param>
    public static GetSymbolPreviewResult Compose(PreviewPage page, TileLayout? saved, Func<string, PreviewTile> fill)
    {
        var merged = Merge(page, saved);
        var layout = merged.Layout;
        List<PreviewTile> tiles =
        [
            .. layout.Tiles.Where(t => t.Shown && !t.IsSpacer())
                .Select(t => merged.RemovedTiles.Contains(t.Id, StringComparer.Ordinal)
                    // A tile whose kind went keeps its cells, as a placeholder naming it.
                    ? new PreviewTile(PreviewTileStates.Removed, t.X, t.Y, t.Width, t.Height)
                        { Id = t.Id, State = PreviewTileStates.Removed }
                    : fill(t.Id) with { Id = t.Id, X = t.X, Y = t.Y, Width = t.Width, Height = t.Height })
        ];
        return new GetSymbolPreviewResult(page.Adapter, tiles)
        {
            Columns = layout.Columns, Rows = layout.RowsTaken(), Page = page.Id, Layout = layout,
            NewTiles = merged.NewTiles, Saved = saved is not null, DefaultLayout = page.DefaultLayout
        };
    }

    /// <summary>
    ///     Refuses a layout that cannot be drawn: one that is not of <paramref name="page" />'s tiles and
    ///     spacers, or whose shown tiles leave the grid or overlap. A tile the catalogue lost may stay
    ///     while <paramref name="saved" /> still holds it.
    /// </summary>
    /// <exception cref="ArgumentException">The layout, saying why.</exception>
    public static void Validate(PreviewPage page, TileLayout? saved, TileLayout layout)
    {
        // l10n-exempt: every message below is a protocol misuse - the layout editor never builds such
        // a layout - read by the maintainers, never by an author.
        if (layout.Columns is < 1 or > MaxColumns)
            Refuse($"A layout has 1 to {MaxColumns} columns, not {layout.Columns}.");

        var allowed = Catalogue(page);
        allowed.UnionWith((saved?.Tiles ?? []).Select(t => t.Id));
        var ids = new HashSet<string>(StringComparer.Ordinal);
        var taken = new HashSet<(int X, int Y)>();

        foreach (var tile in layout.Tiles)
        {
            if (string.IsNullOrWhiteSpace(tile.Id)) Refuse("A layout's tile needs an id.");
            if (!ids.Add(tile.Id)) Refuse($"The tile '{tile.Id}' is in the layout twice.");
            if (!tile.IsSpacer() && !allowed.Contains(tile.Id))
                Refuse($"The page '{page.Id}' has no tile '{tile.Id}'.");
            if (tile.IsSpacer() && !tile.Shown)
                Refuse($"The spacer '{tile.Id}' is hidden; a spacer is removed instead.");
            if (tile.Width < 1 || tile.Height < 1)
                Refuse($"The tile '{tile.Id}' is {tile.Width} by {tile.Height} cells.");
            if (tile.X < 0 || tile.Y < 0 || tile.X + tile.Width > layout.Columns)
                Refuse($"The tile '{tile.Id}' leaves the grid of {layout.Columns} columns.");
            if (!tile.Shown) continue;

            for (var x = tile.X; x < tile.X + tile.Width; x++)
            for (var y = tile.Y; y < tile.Y + tile.Height; y++)
                if (!taken.Add((x, y)))
                    Refuse($"The tile '{tile.Id}' overlaps another at column {x}, row {y}.");
        }

        return;

        [DoesNotReturn]
        static void Refuse(string message)
        {
            // ReSharper disable once LocalizableElement - a protocol misuse, read by the maintainers
            throw new ArgumentException(message, nameof(layout));
        }
    }

    // Every tile id the page offers, spacers aside.
    private static HashSet<string> Catalogue(PreviewPage page)
    {
        return page.DefaultLayout.Tiles.Where(t => !t.IsSpacer()).Select(t => t.Id)
            .ToHashSet(StringComparer.Ordinal);
    }
}

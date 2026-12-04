// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Server.Symbols;

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>
///     How every Mod Browser list is searched, filtered, sorted and cut into a page - one way for
///     every outline's source (#383), so a list behaves the same whatever it lists.
/// </summary>
public static class SymbolPageFilter
{
    private const string GameObjectType = GameTypeNames.GameObjectType;

    /// <summary>
    ///     Rows filtered by the request's query, kinds and origins, and paged; with every kind counted
    ///     over the rows the query and origins leave, when the list holds a game object.
    /// </summary>
    /// <remarks>
    ///     Kinds narrow only a list that holds a game object: a pinned Behaves like pick (#381) is sent
    ///     with every list, and a list of textures is not emptied by a kind none of them can be.
    /// </remarks>
    /// <param name="rows">The list, in its own order.</param>
    /// <param name="request">What to match, how to sort and where to cut.</param>
    /// <param name="kinds">Every kind a game object can be, in the order the counts are listed.</param>
    public static GetSymbolPageResult Apply(IReadOnlyList<SymbolRow> rows, GetSymbolPageParams request,
        IReadOnlyList<string> kinds)
    {
        IEnumerable<SymbolRow> matching = rows;
        if (request.Origins is { Count: > 0 } origins)
            matching = matching.Where(r => origins.Contains(r.Origin, StringComparer.Ordinal));
        if (!string.IsNullOrWhiteSpace(request.Query))
        {
            var query = request.Query.Trim();
            var answers = NamePattern.Compile(query, request.QueryMode);
            matching = matching.Where(r => answers(r.Name));
            // Only plain text says how a name starts; the other two keep the list's own order.
            if (request.QueryMode is null or NamePattern.TextMode)
                matching = matching
                    .OrderBy(r => r.Name.StartsWith(query, StringComparison.OrdinalIgnoreCase) ? 0 : 1);
        }

        var unkinded = matching.ToList();
        var kinded = HoldsAGameObject(rows);
        var filtered = kinded && request.Kinds is { Count: > 0 } wanted
            ? [.. unkinded.Where(r => r.Kinds.Any(k => wanted.Contains(k, StringComparer.OrdinalIgnoreCase)))]
            : unkinded;
        if (request.Sort is { } column) filtered = Sorted(filtered, column, request.Descending);
        var slice = filtered
            .Skip(Math.Max(0, request.Offset))
            .Take(request.Limit is { } limit ? Math.Max(1, limit) : int.MaxValue)
            .ToList();
        return new GetSymbolPageResult(slice, filtered.Count) { Kinds = kinded ? KindCounts(unkinded, kinds) : [] };
    }

    private static bool HoldsAGameObject(IReadOnlyList<SymbolRow> rows)
    {
        return rows.Any(r => string.Equals(r.Type, GameObjectType, StringComparison.OrdinalIgnoreCase));
    }

    // A column's order, ties by name. Text columns sort in the plain character order, case folded -
    // the order a list opens with and its ids are kept in; a culture comparison let an underscore
    // slide past the letters, so a sorted column disagreed with the unsorted list (#382). Origins
    // run from the project's own layer down to the game's - the leafiest layer first - and a name
    // nothing defines last; an unknown column keeps the list's.
    private static List<SymbolRow> Sorted(List<SymbolRow> rows, string column, bool descending)
    {
        Func<SymbolRow, string>? text = column switch
        {
            "name" => r => r.Name,
            "type" => r => r.Type ?? string.Empty,
            "kinds" => r => string.Join(",", r.Kinds),
            "value" => r => r.Value ?? string.Empty,
            "group" => r => r.Group ?? string.Empty,
            _ => null
        };
        IOrderedEnumerable<SymbolRow> ordered;
        if (text is not null)
            ordered = descending
                ? rows.OrderByDescending(text, StringComparer.OrdinalIgnoreCase)
                : rows.OrderBy(text, StringComparer.OrdinalIgnoreCase);
        else if (column == "origin")
            ordered = descending
                ? rows.OrderByDescending(r => OriginRank(r.Origin))
                : rows.OrderBy(r => OriginRank(r.Origin));
        else
            return rows;
        return [.. ordered.ThenBy(r => r.Name, StringComparer.OrdinalIgnoreCase)];
    }

    private static int OriginRank(string origin)
    {
        return origin switch
        {
            "project" => int.MinValue,
            "game" => int.MaxValue - 1,
            "missing" => int.MaxValue,
            _ when origin.StartsWith("layer:", StringComparison.Ordinal) &&
                   int.TryParse(origin.AsSpan("layer:".Length), out var rank) => -rank,
            _ => int.MaxValue - 2
        };
    }

    private static IReadOnlyList<SymbolKindCount> KindCounts(List<SymbolRow> matching, IReadOnlyList<string> kinds)
    {
        var counts = matching
            .SelectMany(r => r.Kinds)
            .GroupBy(k => k, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.Count(), StringComparer.OrdinalIgnoreCase);
        return [.. kinds.Select(k => new SymbolKindCount(k, counts.GetValueOrDefault(k)))];
    }
}

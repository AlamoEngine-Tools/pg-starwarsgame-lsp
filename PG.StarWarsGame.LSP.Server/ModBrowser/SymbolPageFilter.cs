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
    ///     Rows filtered by the request's query, kinds, factions and origins, and paged; with every kind
    ///     and every faction counted over the rows every other filter leaves, when the list holds a
    ///     game object.
    /// </summary>
    /// <remarks>
    ///     Kinds and factions narrow only a list that holds a game object: a pinned Behaves like or
    ///     Faction pick (#381, #286) is sent with every list, and a list of textures is not emptied by
    ///     a kind none of them can be.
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

        var unpicked = matching.ToList();
        var kinded = HoldsAGameObject(rows);
        var ofKind = Picks(kinded, request.Kinds, r => r.Kinds);
        var ofFaction = Picks(kinded, request.Factions, r => r.Factions);
        var filtered = unpicked.Where(r => ofKind(r) && ofFaction(r)).ToList();
        if (request.Sort is { } column) filtered = Sorted(filtered, column, request.Descending);
        var slice = filtered
            .Skip(Math.Max(0, request.Offset))
            .Take(request.Limit is { } limit ? Math.Max(1, limit) : int.MaxValue)
            .ToList();
        return new GetSymbolPageResult(slice, filtered.Count)
        {
            Kinds = kinded ? KindCounts([.. unpicked.Where(ofFaction)], kinds) : [],
            Factions = kinded ? FactionCounts(rows, [.. unpicked.Where(ofKind)]) : []
        };
    }

    // Whether a row holds one of the values picked, compared without case; every row does while
    // nothing is picked or the list holds no game object.
    private static Func<SymbolRow, bool> Picks(bool kinded, IReadOnlyList<string>? picked,
        Func<SymbolRow, IReadOnlyList<string>> values)
    {
        if (!kinded || picked is not { Count: > 0 }) return _ => true;
        var wanted = picked.ToHashSet(StringComparer.OrdinalIgnoreCase);
        return r => values(r).Any(wanted.Contains);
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
            "factions" => r => string.Join(",", r.Factions),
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

    // Every faction a row of the whole list names, by name and spelled as the first row to name it
    // spells it, so a filter that leaves none of a faction still offers it; counted over the rows given.
    private static IReadOnlyList<SymbolFactionCount> FactionCounts(IReadOnlyList<SymbolRow> rows,
        List<SymbolRow> matching)
    {
        var counts = matching
            .SelectMany(r => r.Factions)
            .GroupBy(f => f, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.Count(), StringComparer.OrdinalIgnoreCase);
        return
        [
            .. rows.SelectMany(r => r.Factions)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .Order(StringComparer.OrdinalIgnoreCase)
                .Select(f => new SymbolFactionCount(f, counts.GetValueOrDefault(f)))
        ];
    }
}

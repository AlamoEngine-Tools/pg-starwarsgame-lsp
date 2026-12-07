// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Core.Symbols;

/// <summary>
///     Which unit lists name each object (#347): the lists a kind's <c>memberOf</c> group names -
///     <c>Squadron_Units</c>, <c>Company_Units</c> - as every game object records them on its
///     symbol (<see cref="GameSymbol.MemberLists" />), the workspace parser's and the baseline's alike.
/// </summary>
/// <remarks>
///     A unit is a member by being named, not by descending from one that is: membership is keyed
///     by the name a list writes. Each id counts once, by the definition that wins it, so a mod's
///     squadron replaces the game's list rather than adding to it.
///     <para>
///         Only an object's own lists are read. A variant that writes none inherits its base's, but
///         those names are already counted by the base itself, so the walk would add nothing.
///     </para>
///     <para>
///         A symbol nobody inspected for lists - one from a baseline built before them - leaves a
///         unit no recorded list names undecided rather than no member.
///     </para>
/// </remarks>
public sealed class KindMembership
{
    private const string DerivedKey = "kindMembership";
    private static readonly IReadOnlySet<string> s_none = ImmutableHashSet<string>.Empty;

    private readonly bool _complete;
    private readonly Dictionary<string, HashSet<string>> _groups;

    private KindMembership(Dictionary<string, HashSet<string>> groups, bool complete)
    {
        _groups = groups;
        _complete = complete;
    }

    /// <summary>The membership of the index's game objects, read once per index snapshot.</summary>
    public static KindMembership Of(GameIndex index, ISchemaProvider schema)
    {
        return Of(index, schema.AllKinds);
    }

    /// <summary>The membership of the index's game objects for the lists <paramref name="kinds" /> name.</summary>
    /// <remarks>Kept per index and per set of lists: two callers asking about different lists never share one.</remarks>
    public static KindMembership Of(GameIndex index, IEnumerable<ObjectKindDefinition> kinds)
    {
        var lists = ObjectKinds.ListTagsUsedBy(kinds);
        var key = DerivedKey + ":" + string.Join(",",
            lists.Select(l => l.ToUpperInvariant()).Order(StringComparer.Ordinal));
        return index.Derived(key, i => Build(i, lists));
    }

    /// <summary>
    ///     The lists that name <paramref name="objectId" />, as the schema's kinds spell them; null when
    ///     no readable list names it and some list could not be read.
    /// </summary>
    public IReadOnlySet<string>? GroupsOf(string objectId)
    {
        return _groups.TryGetValue(objectId, out var groups) ? groups : _complete ? s_none : null;
    }

    private static KindMembership Build(GameIndex index, IReadOnlyCollection<string> lists)
    {
        var groups = new Dictionary<string, HashSet<string>>(StringComparer.OrdinalIgnoreCase);
        if (lists.Count == 0) return new KindMembership(groups, true);

        var complete = true;
        foreach (var symbol in GameObjects(index))
        {
            if (symbol.MemberLists is null)
            {
                complete = false;
                continue;
            }

            foreach (var list in lists)
            {
                foreach (var name in symbol.MemberList(list) ?? [])
                {
                    if (!groups.TryGetValue(name, out var of))
                        groups[name] = of = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    of.Add(list);
                }
            }
        }

        return new KindMembership(groups, complete);
    }

    // The winning definition of every id some layer defines as a game object, once.
    private static IEnumerable<GameSymbol> GameObjects(GameIndex index)
    {
        return index.WorkspaceDefinitions.Where(d => IsGameObject(d.Value)).Select(d => d.Key)
            .Concat(index.ShippedSymbols.Where(d => IsGameObject(d.Value)).Select(d => d.Key))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(id => index.ResolveOfType(id, GameTypeNames.GameObjectType))
            .OfType<GameSymbol>();

        static bool IsGameObject(ImmutableArray<GameSymbol> symbols)
        {
            return symbols.Any(s =>
                string.Equals(s.TypeName, GameTypeNames.GameObjectType, StringComparison.OrdinalIgnoreCase));
        }
    }
}

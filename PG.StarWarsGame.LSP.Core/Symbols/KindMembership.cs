// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Core.Symbols;

/// <summary>
///     Which unit lists name each object (#347): the lists a kind's <c>memberOf</c> group names -
///     <c>Squadron_Units</c>, <c>Company_Units</c> - read from every game object's effective tags,
///     every occurrence of a repeated one.
/// </summary>
/// <remarks>
///     A unit is a member by being named, not by descending from one that is: membership is keyed
///     by the name a list writes. Read once per index snapshot, on the first request that needs it,
///     as it resolves every game object.
///     <para>
///         The baseline holds no game object's tags, so a list the game itself writes cannot be read.
///         Where any game object's tags are not held, a unit no readable list names is undecided
///         rather than no member.
///     </para>
/// </remarks>
public sealed class KindMembership
{
    private const string DerivedKey = "kindMembership";
    private static readonly char[] s_separators = [',', ' ', '\t', '\n', '\r'];
    private static readonly IReadOnlySet<string> s_none = ImmutableHashSet<string>.Empty;

    private readonly bool _complete;
    private readonly Dictionary<string, HashSet<string>> _groups;

    private KindMembership(Dictionary<string, HashSet<string>> groups, bool complete)
    {
        _groups = groups;
        _complete = complete;
    }

    /// <summary>The membership of the index's game objects, read once per index snapshot.</summary>
    public static KindMembership Of(GameIndex index, ISchemaProvider schema, IVariantTagSource tags)
    {
        return index.Derived(DerivedKey, i => Build(i, schema, tags));
    }

    /// <summary>
    ///     The lists that name <paramref name="objectId" />, as the schema's kinds spell them; null when
    ///     no readable list names it and some list could not be read.
    /// </summary>
    public IReadOnlySet<string>? GroupsOf(string objectId)
    {
        return _groups.TryGetValue(objectId, out var groups) ? groups : _complete ? s_none : null;
    }

    private static KindMembership Build(GameIndex index, ISchemaProvider schema, IVariantTagSource tags)
    {
        var groups = new Dictionary<string, HashSet<string>>(StringComparer.OrdinalIgnoreCase);
        var lists = schema.AllKinds.SelectMany(k => k.MemberOf).ToHashSet(StringComparer.OrdinalIgnoreCase);
        if (lists.Count == 0) return new KindMembership(groups, true);

        var complete = true;
        var resolver = new EffectiveObjectResolver(index, schema, tags);
        foreach (var id in GameObjectIds(index))
        {
            var effective = resolver.Resolve(id, GameTypeNames.GameObjectType);
            // A definition only the game holds, whose tags the baseline does not carry.
            if (effective.Tags.Length == 0 && !index.WorkspaceDefinitions.ContainsKey(id)) complete = false;
            foreach (var tag in effective.Tags)
            {
                if (!lists.TryGetValue(tag.TagName, out var list)) continue;
                foreach (var name in tag.Value.Split(s_separators, StringSplitOptions.RemoveEmptyEntries))
                {
                    if (!groups.TryGetValue(name, out var of))
                        groups[name] = of = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    of.Add(list);
                }
            }
        }

        return new KindMembership(groups, complete);
    }

    // Every id some layer defines as a game object, once.
    private static IEnumerable<string> GameObjectIds(GameIndex index)
    {
        static bool IsGameObject(ImmutableArray<GameSymbol> symbols)
        {
            return symbols.Any(s =>
                string.Equals(s.TypeName, GameTypeNames.GameObjectType, StringComparison.OrdinalIgnoreCase));
        }

        return index.WorkspaceDefinitions.Where(d => IsGameObject(d.Value)).Select(d => d.Key)
            .Concat(index.ShippedSymbols.Where(d => IsGameObject(d.Value)).Select(d => d.Key))
            .Distinct(StringComparer.OrdinalIgnoreCase);
    }
}
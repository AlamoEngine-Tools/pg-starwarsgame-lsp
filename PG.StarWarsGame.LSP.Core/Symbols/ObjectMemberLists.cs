// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Xml;

namespace PG.StarWarsGame.LSP.Core.Symbols;

/// <summary>
///     The unit lists a game object writes in its own tags (#347) - the ones some kind's
///     <c>memberOf</c> names - as <see cref="GameSymbol.MemberLists" /> records them.
/// </summary>
/// <remarks>
///     <para>
///         The schema declares the lists with <c>repeatMode: add</c>, so every occurrence adds its
///         names. Only which units are named is kept, each once: membership asks nothing more, and
///         the count a list writes is the game's data, not a fact about the name. A blank value or
///         <c>TBD</c> writes nothing.
///     </para>
///     <para>
///         The reader both indexing paths share: the workspace parser reads an element's children,
///         the baseline's facts reader a shipped file's, and neither may disagree with the other.
///     </para>
/// </remarks>
public static class ObjectMemberLists
{
    /// <summary>
    ///     Per list tag <paramref name="tags" /> writes, keyed as <paramref name="listTags" /> spells it,
    ///     the names it lists; empty when it writes none.
    /// </summary>
    public static Dictionary<string, string[]> FromTags(IEnumerable<(string TagName, string Value)> tags,
        IReadOnlyCollection<string> listTags)
    {
        var lists = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);
        if (listTags.Count == 0) return lists;

        var names = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
        var seen = new Dictionary<string, HashSet<string>>(StringComparer.OrdinalIgnoreCase);
        foreach (var (tagName, value) in tags)
        {
            var list = listTags.FirstOrDefault(l => l.Equals(tagName, StringComparison.OrdinalIgnoreCase));
            if (list is null || EngineTagValue.IsWithheld(value)) continue;

            if (!names.TryGetValue(list, out var written))
            {
                names[list] = written = [];
                seen[list] = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            }

            foreach (var name in XmlUtility.SplitList(value))
                if (seen[list].Add(name))
                    written.Add(name);
        }

        foreach (var (list, written) in names)
            if (written.Count > 0)
                lists[list] = [.. written];
        return lists;
    }
}
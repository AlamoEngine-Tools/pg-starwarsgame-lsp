// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Schema;

/// <summary>
///     The values of a tag that names members of a schema-fixed enum by name: one name, or a list of
///     them. Validation and completion read the same rules from here, so the two cannot disagree on
///     which members a tag accepts or where one token ends.
/// </summary>
/// <remarks>
///     Until schema 3.0.0 the engine's behaviour modules, ability types and ability classes were
///     hardcoded sets, the only lists with value groups and the only ones checked token by token
///     (#503). They are enums now, and every such tag gets what they had. Value types with an enum
///     check of their own (<see cref="XmlValueType.DynamicEnumValue" />, the victory condition and
///     projectile category lists, ...) are not covered, so no value is judged twice.
/// </remarks>
public static class EnumTokens
{
    /// <summary>
    ///     The separators of a list: the behaviour tags take commas and white space alike, and so does
    ///     the combat modifier's parser when it cuts off its first token.
    /// </summary>
    private static readonly char[] ListSeparators = [',', ' ', '\t', '\r', '\n'];

    /// <summary>
    ///     The value types a tag checked token by token can have. A handler of these checks names them,
    ///     since a value is offered only to the handlers that name its type.
    /// </summary>
    public static IReadOnlyList<XmlValueType> ValueTypes { get; } =
    [
        XmlValueType.NameReference, XmlValueType.NameReferenceList, XmlValueType.TypeReferenceList,
        XmlValueType.CombatModType
    ];

    /// <summary>Whether the tag's value names members of a schema-fixed enum, token by token.</summary>
    public static bool Applies(XmlTagDefinition tag)
    {
        return tag is { ReferenceKind: ReferenceKind.Enum, Enum.Kind: EnumKind.SchemaFixed }
               && ValueTypes.Contains(tag.ValueType);
    }

    /// <summary>
    ///     The members the tag accepts, in the order a reader is offered them: all of them when the tag
    ///     has no value group, otherwise the members of its groups by the order of the groups, then the
    ///     members in no group, which every group accepts.
    /// </summary>
    public static IReadOnlyList<EnumValueDefinition> Accepted(XmlTagDefinition tag)
    {
        var values = tag.Enum?.Values ?? [];
        var groups = tag.ValueGroups;
        if (groups.Count == 0) return values;

        return values
            .Select(value => (value, rank: GroupRank(value, groups)))
            .Where(ranked => ranked.rank >= 0)
            .OrderBy(ranked => ranked.rank)
            .Select(ranked => ranked.value)
            .ToList();
    }

    /// <summary>
    ///     The tokens of a raw value with their offsets in it: the whole trimmed value for a single name,
    ///     every run between separators for a list, and only the first run for a
    ///     <see cref="XmlValueType.CombatModType" />.
    /// </summary>
    /// <remarks>
    ///     Measured on the shipped build: the combat modifier's parser takes the first token of the value
    ///     and never reads past it, so a second name is not judged, as the game ignores it.
    /// </remarks>
    public static IEnumerable<(int Offset, string Token)> Split(XmlTagDefinition tag, string raw)
    {
        if (tag.ValueType == XmlValueType.NameReference)
        {
            var start = 0;
            var end = raw.Length;
            while (start < end && char.IsWhiteSpace(raw[start])) start++;
            while (end > start && char.IsWhiteSpace(raw[end - 1])) end--;
            if (end > start) yield return (start, raw[start..end]);
            yield break;
        }

        if (tag.ValueType == XmlValueType.CombatModType)
        {
            foreach (var first in SplitList(raw).Take(1)) yield return first;
            yield break;
        }

        foreach (var token in SplitList(raw)) yield return token;
    }

    private static IEnumerable<(int Offset, string Token)> SplitList(string raw)
    {
        var i = 0;
        while (i < raw.Length)
        {
            while (i < raw.Length && Array.IndexOf(ListSeparators, raw[i]) >= 0) i++;
            if (i >= raw.Length) yield break;

            var tokenStart = i;
            while (i < raw.Length && Array.IndexOf(ListSeparators, raw[i]) < 0) i++;
            yield return (tokenStart, raw[tokenStart..i]);
        }
    }

    // The index of the first of the tag's groups the value is in; one past the last for a value in no
    // group, which every group accepts; -1 for a value only in other groups.
    private static int GroupRank(EnumValueDefinition value, IReadOnlyList<string> groups)
    {
        if (value.Groups.Count == 0) return groups.Count;

        for (var i = 0; i < groups.Count; i++)
            if (value.Groups.Contains(groups[i], StringComparer.OrdinalIgnoreCase))
                return i;
        return -1;
    }
}

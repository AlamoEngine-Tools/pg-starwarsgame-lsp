// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using HtmlAgilityPack;

namespace PG.StarWarsGame.LSP.Core.Xml;

/// <summary>
///     The tags of one story event that hold its values, as the game reads them.
/// </summary>
/// <remarks>
///     Measured in the game's story loader: it maps every tag of an event in document order through
///     the shared field mapper with the overlay flag off, maps nothing from a value that
///     <see cref="XmlUtility.WritesNoValue" />, and builds the event once all tags are read. A single
///     value - a type, a filter, a reward param, a branch, a dialog, a number or a flag - is replaced
///     by each later occurrence, so the last one counts. A list - an event param or
///     <c>Reward_Param_List</c> - is cleared only under the overlay flag, so each occurrence adds its
///     names. Each <c>Prereq</c> becomes an alternative of its own.
/// </remarks>
public sealed class StoryEventTags
{
    public const string EventParamPrefix = "Event_Param";
    public const string RewardParamPrefix = "Reward_Param";

    private StoryEventTags(IReadOnlyList<HtmlNode> counted)
    {
        Counted = counted;
    }

    /// <summary>The tags whose values the event holds, in document order.</summary>
    public IReadOnlyList<HtmlNode> Counted { get; }

    public static StoryEventTags Read(HtmlNode eventNode)
    {
        var written = eventNode.ChildNodes
            .Where(n => n.NodeType == HtmlNodeType.Element && !XmlUtility.WritesNoValue(n)).ToList();
        var last = new Dictionary<string, HtmlNode>(StringComparer.OrdinalIgnoreCase);
        foreach (var tag in written)
            last[tag.Name] = tag;

        return new StoryEventTags([.. written.Where(t => AddsToList(t.Name) || ReferenceEquals(last[t.Name], t))]);
    }

    /// <summary>The occurrences of a tag that count: the last of a single value, each of a list.</summary>
    public IReadOnlyList<HtmlNode> Of(string tagName)
    {
        return [.. Counted.Where(n => n.Name.Equals(tagName, StringComparison.OrdinalIgnoreCase))];
    }

    /// <summary>The occurrence of a single-value tag that counts, or null when none writes a value.</summary>
    public HtmlNode? Value(string tagName)
    {
        return Counted.LastOrDefault(n => n.Name.Equals(tagName, StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>Whether each occurrence of a tag adds to what the event holds instead of replacing it.</summary>
    private static bool AddsToList(string tagName)
    {
        return tagName.Equals("Prereq", StringComparison.OrdinalIgnoreCase) ||
               tagName.Equals("Reward_Param_List", StringComparison.OrdinalIgnoreCase) ||
               TryParamPosition(tagName, EventParamPrefix, out _);
    }

    /// <summary>
    ///     <c>Event_Param3</c> is position 2. <c>Reward_Param_List</c> fails the number on purpose: it
    ///     is a list of its own, not a numbered slot.
    /// </summary>
    public static bool TryParamPosition(string tagName, string prefix, out int position)
    {
        position = -1;
        if (!tagName.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) return false;
        if (!int.TryParse(tagName.AsSpan(prefix.Length), out var slot) || slot < 1) return false;
        position = slot - 1;
        return true;
    }
}
// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using HtmlAgilityPack;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Xml;

namespace PG.StarWarsGame.LSP.Story.Model;

/// <summary>
///     Parses a story thread file (<c>&lt;Event&gt;</c> blocks) into the from-scratch story
///     domain model. All XML reading goes through HAP/<see cref="ParsedXmlDocument" /> (repo
///     rule); source ranges are computed from HAP stream positions against the original text so
///     they are column-accurate.
/// </summary>
public static class StoryThreadParser
{
    public static StoryThread Parse(string text, string documentUri)
    {
        return Parse(ParsedXmlDocument.Parse(text), documentUri);
    }

    public static StoryThread Parse(ParsedXmlDocument document, string documentUri)
    {
        var events = new List<StoryEvent>();
        var problems = new List<StoryParseProblem>();

        foreach (var node in document.Html.DocumentNode.Descendants()
                     .Where(n => n.NodeType == HtmlNodeType.Element &&
                                 n.Name.Equals("Event", StringComparison.OrdinalIgnoreCase)))
        {
            if (XmlUtility.GetNameAttributeValue(node) is not { } name ||
                XmlUtility.FindAttributeValue(node, "Name", document.LineIndex) is not { } at)
            {
                problems.Add(new StoryParseProblem(RangeAt(document, node.StreamPosition, "<Event".Length),
                    new CatalogueText("StoryThread_EventWithoutName")));
                continue;
            }

            events.Add(ParseEvent(document, node, name,
                new StorySourceRange(at.Line, at.Column, at.Line, at.Column + at.Length)));
        }

        return new StoryThread(documentUri, events, problems);
    }

    private static StoryEvent ParseEvent(
        ParsedXmlDocument document, HtmlNode node, string name, StorySourceRange nameRange)
    {
        var tags = new List<StoryEventTag>();
        var eventParams = new List<StoryParamSlot>();
        var rewardParams = new List<StoryParamSlot>();
        var prereqGroups = new List<StoryPrereqGroup>();
        string? eventType = null, eventFilter = null, rewardType = null, branch = null, storyDialog = null;
        var perpetual = false;
        int? storyChapter = null;

        foreach (var child in node.ChildNodes.Where(c => c.NodeType == HtmlNodeType.Element))
        {
            var tagName = XmlUtility.GetOriginalTagName(child, document.Text);
            var (value, valueRange) = InnerValue(document, child);
            tags.Add(new StoryEventTag(tagName, value, valueRange));
            if (value.Length == 0 && !tagName.Equals("Prereq", StringComparison.OrdinalIgnoreCase))
                continue;

            switch (tagName.ToUpperInvariant())
            {
                case "EVENT_TYPE":
                    eventType = value;
                    break;
                case "EVENT_FILTER":
                    eventFilter = value;
                    break;
                case "REWARD_TYPE":
                    rewardType = value;
                    break;
                case "BRANCH":
                    branch = value;
                    break;
                case "PERPETUAL":
                    perpetual = value.Equals("true", StringComparison.OrdinalIgnoreCase) ||
                                value.Equals("yes", StringComparison.OrdinalIgnoreCase) ||
                                value == "1";
                    break;
                case "STORY_DIALOG":
                    storyDialog = value;
                    break;
                case "STORY_CHAPTER" when int.TryParse(value, out var chapter):
                    storyChapter = chapter;
                    break;
                case "PREREQ":
                    prereqGroups.Add(ParsePrereqGroup(document, child, valueRange));
                    break;
                default:
                    if (TryParamPosition(tagName, "Event_Param", out var eventPos))
                        eventParams.Add(new StoryParamSlot(eventPos, value, valueRange));
                    else if (TryParamPosition(tagName, "Reward_Param", out var rewardPos))
                        rewardParams.Add(new StoryParamSlot(rewardPos, value, valueRange));
                    break;
            }
        }

        return new StoryEvent
        {
            Name = name,
            NameRange = nameRange,
            Range = RangeAt(document, node.StreamPosition, node.OuterHtml.Length),
            EventType = eventType,
            EventFilter = eventFilter,
            EventParams = eventParams,
            RewardType = rewardType,
            RewardParams = rewardParams,
            PrereqGroups = prereqGroups,
            Branch = branch,
            Perpetual = perpetual,
            StoryDialog = storyDialog,
            StoryChapter = storyChapter,
            Tags = tags
        };
    }

    // "Event_Param3" → position 2. "Reward_Param_List" deliberately fails the numeric parse and
    // stays a plain tag - it is not a positional slot.
    private static bool TryParamPosition(string tagName, string prefix, out int position)
    {
        position = -1;
        if (!tagName.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) return false;
        if (!int.TryParse(tagName.AsSpan(prefix.Length), out var slot) || slot < 1) return false;
        position = slot - 1;
        return true;
    }

    // Measured: the engine reads Prereq with its list field type (code 0x1b in the XML field
    // table), the reader Affiliation shares, and vanilla writes Affiliation comma-separated and
    // Prereq whitespace-separated - seven Underworld lines even one name per line with a trailing
    // comma. So a comma is a delimiter exactly like whitespace, never part of a name.
    private static bool IsListDelimiter(char c)
    {
        return c == ',' || char.IsWhiteSpace(c);
    }

    private static StoryPrereqGroup ParsePrereqGroup(
        ParsedXmlDocument document, HtmlNode child, StorySourceRange groupRange)
    {
        var tokens = new List<StoryToken>();
        var value = child.InnerText;
        var i = 0;
        while (i < value.Length)
        {
            if (IsListDelimiter(value[i]))
            {
                i++;
                continue;
            }

            var start = i;
            while (i < value.Length && !IsListDelimiter(value[i])) i++;
            tokens.Add(new StoryToken(value[start..i], RangeOf(document, child, start, i - start)));
        }

        return new StoryPrereqGroup(tokens, groupRange);
    }

    private static (string Value, StorySourceRange Range) InnerValue(ParsedXmlDocument document, HtmlNode child)
    {
        var value = child.InnerText;
        var trimmed = value.Trim();
        if (child.InnerLength <= 0 || trimmed.Length == 0)
            return (trimmed, RangeAt(document, Math.Max(child.InnerStartIndex, 0), 0));

        return (trimmed, RangeOf(document, child, value.Length - value.TrimStart().Length, trimmed.Length));
    }

    private static StorySourceRange RangeOf(ParsedXmlDocument document, HtmlNode node, int offset, int length)
    {
        var (start, end) = XmlUtility.GetValueSourceSpan(node, offset, length);
        return RangeAt(document, start, end - start);
    }

    private static StorySourceRange RangeAt(ParsedXmlDocument document, int offset, int length)
    {
        var (startLine, startColumn) = document.LineIndex.GetPosition(offset);
        var (endLine, endColumn) = document.LineIndex.GetPosition(offset + length);
        return new StorySourceRange(startLine, startColumn, endLine, endColumn);
    }
}
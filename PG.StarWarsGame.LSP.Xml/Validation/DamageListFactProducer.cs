// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using HtmlAgilityPack;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Xml;

namespace PG.StarWarsGame.LSP.Xml.Validation;

/// <summary>
///     The damage and armour lists of <c>GameConstants.xml</c>, read as the game reads them.
/// </summary>
/// <remarks>
///     Measured in the game (FoC x64, 2024 release). Each occurrence of <c>Damage_Types</c> or
///     <c>Armor_Types</c> adds its entries to the list, split at spaces, commas, tabs and line breaks.
///     After loading, the game keeps the first 128 entries of each list and files every one under a
///     checksum of its exact name; the damage-to-armour table, the built-in damage types and the default
///     names find their rows by that checksum alone, never by position.
/// </remarks>
public sealed class DamageListFactProducer : IXmlFactProducer
{
    private const string DamageTypes = "Damage_Types";
    private const string ArmorTypes = "Armor_Types";

    private static readonly char[] Separators = [' ', '\t', '\r', '\n', ','];

    public string Name => "damageLists";

    /// <summary>Every document: which one declares the lists is only known once it is read.</summary>
    public bool AppliesTo(string documentUri)
    {
        return true;
    }

    public IReadOnlyList<XmlFact> Produce(string documentUri, ParsedXmlDocument document, GameIndex index)
    {
        // Cheap pre-check before walking the tree - almost no documents declare these elements.
        if (!document.Text.Contains(DamageTypes, StringComparison.OrdinalIgnoreCase) &&
            !document.Text.Contains(ArmorTypes, StringComparison.OrdinalIgnoreCase))
            return [];

        var facts = new List<XmlFact>();

        var damage = Elements(document, DamageTypes);
        if (damage.Count > 0)
        {
            var first = damage[0];
            facts.Add(new DamageTypeListFact(documentUri, XmlUtility.GetLine(first),
                XmlUtility.GetTagBracketColumn(first), first.Name.Length + 1, Entries(damage, document)));
        }

        var armour = Elements(document, ArmorTypes);
        if (armour.Count > 0)
        {
            var first = armour[0];
            facts.Add(new ArmorTypeListFact(documentUri, XmlUtility.GetLine(first),
                XmlUtility.GetTagBracketColumn(first), first.Name.Length + 1, Entries(armour, document)));
        }

        foreach (var tag in (string[]) [DamageTypes, ArmorTypes])
        {
            var entries = Entries(Elements(document, tag), document);
            if (entries.Count <= BuiltInDamageTypes.ListCapacity) continue;

            var ignored = entries[BuiltInDamageTypes.ListCapacity];
            facts.Add(new DamageListOverflowFact(documentUri, ignored.Line, ignored.Column, ignored.Name.Length,
                tag, entries.Count, ignored.Name));
        }

        return facts;
    }

    // HAP lower-cases element names, and the game matches tag names in any letter case.
    private static List<HtmlNode> Elements(ParsedXmlDocument document, string tag)
    {
        return document.Html.DocumentNode.Descendants()
            .Where(n => n.NodeType == HtmlNodeType.Element && n.Name.Equals(tag, StringComparison.OrdinalIgnoreCase))
            .ToList();
    }

    private static List<DamageListEntry> Entries(IEnumerable<HtmlNode> elements, ParsedXmlDocument document)
    {
        var entries = new List<DamageListEntry>();
        foreach (var element in elements)
        foreach (var node in element.ChildNodes)
        {
            if (node.NodeType != HtmlNodeType.Text) continue;
            foreach (var (token, offset) in Split(node.InnerText))
            {
                var (line, column) = document.LineIndex.GetPosition(node.StreamPosition + offset);
                entries.Add(new DamageListEntry(token, line, column));
            }
        }

        return entries;
    }

    private static IEnumerable<(string Token, int Offset)> Split(string text)
    {
        var i = 0;
        while (i < text.Length)
        {
            while (i < text.Length && Array.IndexOf(Separators, text[i]) >= 0) i++;
            if (i >= text.Length) break;
            var start = i;
            while (i < text.Length && Array.IndexOf(Separators, text[i]) < 0) i++;
            yield return (text[start..i], start);
        }
    }
}
